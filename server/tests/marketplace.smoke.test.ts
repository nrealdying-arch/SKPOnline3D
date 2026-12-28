import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MarketplaceLedger, RateLimitError } from "../src/marketplace/ledgerStore.js";

describe("SKPOnline3D Marketplace Smoke Tests (SKP_COIN)", () => {
  it("prevents Double-Buy race condition and preserves SKP_COIN & item conservation", async () => {
    const ledger = new MarketplaceLedger(50, 1000);
    const itemId = "item_inst_tier5_bow_001";
    const price = 500;

    ledger.setBalance("seller_1", 0);
    ledger.grantItem("seller_1", itemId);

    const buyers = ["buyer_1", "buyer_2", "buyer_3", "buyer_4", "buyer_5"];
    for (const b of buyers) ledger.setBalance(b, 1000);

    ledger.createListing({
      id: "listing_1",
      sellerId: "seller_1",
      itemInstanceId: itemId,
      price,
      status: "ACTIVE",
    });

    const totalBefore = ledger.totalSystemCurrency();

    const results = await Promise.allSettled(
      buyers.map((buyerId, idx) =>
        ledger.purchaseListing({
          buyerId,
          listingId: "listing_1",
          idempotencyKey: `idem_double_buy_${idx}`,
        }),
      ),
    );

    const receipts = results.map((r) => {
      assert.equal(r.status, "fulfilled");
      return r.value;
    });

    const committed = receipts.filter((r) => r.status === "COMMITTED");
    const conflicts = receipts.filter((r) => r.status === "CONFLICT");

    assert.equal(committed.length, 1, "Exactly one buyer should win the listing");
    assert.equal(conflicts.length, buyers.length - 1, "Other concurrent buyers must get CONFLICT");

    const winner = committed[0].buyerId;
    assert.equal(ledger.hasItem(winner, itemId), true, "Winner must receive the item");
    assert.equal(ledger.hasItem("seller_1", itemId), false, "Seller must no longer hold the item");
    for (const b of buyers) {
      if (b !== winner) assert.equal(ledger.hasItem(b, itemId), false, "No item duplication");
      assert.ok(ledger.getBalance(b) >= 0, "Balance must never go negative");
    }

    assert.equal(ledger.totalSystemCurrency(), totalBefore, "Total SKP_COIN in ledger must stay conserved");
  });

  it("replays Idempotency-Key safely without double-charging", async () => {
    const ledger = new MarketplaceLedger(50, 1000);
    const itemId = "item_inst_dagger_009";
    ledger.setBalance("seller_1", 0);
    ledger.setBalance("buyer_1", 1000);
    ledger.grantItem("seller_1", itemId);

    ledger.createListing({
      id: "listing_idem",
      sellerId: "seller_1",
      itemInstanceId: itemId,
      price: 300,
      status: "ACTIVE",
    });

    const key = "idem_retry_after_disconnect_abc";
    const first = await ledger.purchaseListing({
      buyerId: "buyer_1",
      listingId: "listing_idem",
      idempotencyKey: key,
    });
    const second = await ledger.purchaseListing({
      buyerId: "buyer_1",
      listingId: "listing_idem",
      idempotencyKey: key,
    });

    assert.equal(first.status, "COMMITTED");
    assert.equal(first.replayed, false);
    assert.equal(second.status, "COMMITTED");
    assert.equal(second.replayed, true);
    assert.equal(ledger.getBalance("buyer_1"), 700, "Must charge SKP_COIN only once");
    assert.equal(ledger.getBalance("seller_1"), 300);
  });

  it("enforces Rate-Limit window from env thresholds", async () => {
    const maxReq = Number(process.env.RATE_LIMIT_MAX_REQ ?? "20");
    const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? "1000");
    const ledger = new MarketplaceLedger(maxReq, windowMs);
    const t0 = 1_700_000_000_000;

    ledger.setBalance("spammer_1", 100_000);
    ledger.setBalance("seller_1", 0);

    for (let i = 0; i < maxReq; i++) {
      ledger.createListing({
        id: `listing_rl_${i}`,
        sellerId: "seller_1",
        itemInstanceId: `item_rl_${i}`,
        price: 1,
        status: "ACTIVE",
      });
      ledger.grantItem("seller_1", `item_rl_${i}`);

      const res = await ledger.purchaseListing({
        buyerId: "spammer_1",
        listingId: `listing_rl_${i}`,
        idempotencyKey: `idem_rl_${i}`,
        nowMs: t0 + 10,
      });
      assert.equal(res.status, "COMMITTED");
    }

    ledger.createListing({
      id: "listing_rl_overflow",
      sellerId: "seller_1",
      itemInstanceId: "item_rl_overflow",
      price: 1,
      status: "ACTIVE",
    });

    await assert.rejects(
      () =>
        ledger.purchaseListing({
          buyerId: "spammer_1",
          listingId: "listing_rl_overflow",
          idempotencyKey: "idem_rl_overflow",
          nowMs: t0 + 20,
        }),
      (err: unknown) => err instanceof RateLimitError && err.code === "RATE_LIMITED",
    );
  });
});
