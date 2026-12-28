import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MarketplaceLedger, MemoryAccounts } from "../src/marketplace/ledgerStore.ts";
import { Client, gear, key, sleep, workspace } from "./helpers.ts";

describe("Database", () => {
  it("listings, unpaid sales and receipts survive a restart; an offline seller is paid on return", async (t) => {
    const w = workspace();
    let app = await w.start({ graceMs: 100 });
    t.after(async () => {
      await app.close();
      w.clean();
    });
    const s = await new Client(app, "offS").join(), b = await new Client(app, "offB").join(), [g1, g2] = [gear(), gear()];
    s.ch.inv.push(g1, g2);
    b.ch.coin = 1000;
    const [l1, l2] = [await s.sell(g1.uid, 200), await s.sell(g2.uid, 250)];
    s.ws.terminate();
    await sleep(250);
    const k = key();
    assert.equal((await b.buy(l1.id, k)).status, 200);
    // No clean shutdown: what is in the file now must already be complete.
    const disk = JSON.parse(app.db.account(b.id)!.ch);
    assert.deepEqual([disk.coin, disk.inv.some((i: any) => i.uid === g1.uid)], [800, true]);
    await app.close();
    app = await w.start();
    const b2 = await new Client(app, "x", b.secret).join(), s2 = await new Client(app, "x", s.secret).join();
    const again = await b2.buy(l1.id, k);
    assert.deepEqual([again.status, again.replayed, b2.ch.coin], [200, true, 800]);
    assert.equal((await s2.http("POST", "/api/market/claim")).coin, 190);
    assert.equal((await b2.buy(l2.id)).status, 200);
  });

  it("a failing database write rolls the trade back completely", async () => {
    const accounts = new MemoryAccounts();
    let broken = true;
    const ledger = new MarketplaceLedger(50, 1000, { accounts, feeOf: () => 10, commit: () => { if (broken) throw new Error("disk full"); } });
    ledger.setBalance("b", 500);
    ledger.setBalance("s", 0);
    ledger.grantItem("s", "i");
    ledger.createListing({ id: "l", sellerId: "s", itemInstanceId: "i", price: 300, status: "ACTIVE" });
    const buy = () => ledger.purchaseListing({ buyerId: "b", listingId: "l", idempotencyKey: "k" });
    await assert.rejects(buy, /disk full/);
    assert.deepEqual([ledger.getBalance("b"), ledger.getBalance("s"), ledger.hasItem("s", "i"), ledger.getListing("l")!.status], [500, 0, true, "ACTIVE"]);
    broken = false;
    assert.equal((await buy()).status, "COMMITTED");
    assert.deepEqual([ledger.getBalance("b"), ledger.getBalance("s"), ledger.feesTaken()], [200, 290, 10]);
  });
});
