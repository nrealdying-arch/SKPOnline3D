import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { IdempotencyKeyReuseError, MarketplaceLedger } from "../src/marketplace/ledgerStore.js";

function ledgerWithListings(...ids: string[]) {
  const ledger = new MarketplaceLedger(50, 1000);
  for (const id of ids) {
    ledger.grantItem("seller", `item_${id}`);
    ledger.createListing({ id, sellerId: "seller", itemInstanceId: `item_${id}`, price: 300, status: "ACTIVE" });
  }
  return ledger;
}

describe("Marketplace edge cases", () => {
  it("does not hand one buyer's receipt to another buyer who sends the same key", async () => {
    const ledger = ledgerWithListings("a");
    ledger.setBalance("b1", 300);
    ledger.setBalance("b2", 300);
    const first = await ledger.purchaseListing({ buyerId: "b1", listingId: "a", idempotencyKey: "k" });
    const second = await ledger.purchaseListing({ buyerId: "b2", listingId: "a", idempotencyKey: "k" });
    assert.equal(first.status, "COMMITTED");
    assert.deepEqual([second.status, second.buyerId, second.replayed], ["CONFLICT", "b2", false]);
  });

  it("rejects a key that is reused for another listing, also when sent together", async () => {
    const ledger = ledgerWithListings("a", "b");
    ledger.setBalance("b1", 1000);
    const results = await Promise.allSettled(
      ["a", "b"].map((listingId) => ledger.purchaseListing({ buyerId: "b1", listingId, idempotencyKey: "k" })),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const failed = results.find((r) => r.status === "rejected");
    assert.ok(failed?.reason instanceof IdempotencyKeyReuseError);
    assert.equal(ledger.getBalance("b1"), 700);
  });

  it("cannot overspend by buying two listings at once", async () => {
    const ledger = ledgerWithListings("a", "b");
    ledger.setBalance("b1", 400);
    const receipts = await Promise.all(
      ["a", "b"].map((listingId) => ledger.purchaseListing({ buyerId: "b1", listingId, idempotencyKey: listingId })),
    );
    assert.deepEqual(receipts.map((r) => r.status).sort(), ["COMMITTED", "INSUFFICIENT_FUNDS"]);
    assert.equal(ledger.getBalance("b1"), 100);
    assert.equal(ledger.totalSystemCurrency(), 400);
  });

  it("refuses the seller's own purchase and prices that are not positive whole numbers", async () => {
    const ledger = ledgerWithListings("a");
    ledger.setBalance("seller", 300);
    const own = await ledger.purchaseListing({ buyerId: "seller", listingId: "a", idempotencyKey: "k" });
    assert.equal(own.status, "CONFLICT");
    for (const price of [-5, 0, 1.5, NaN]) {
      assert.throws(
        () => ledger.createListing({ id: "x", sellerId: "seller", itemInstanceId: "i", price, status: "ACTIVE" }),
        RangeError,
      );
    }
  });
});
