import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { fairValue } from "../../src/game/systems/inventory.ts";
import { Client, gear, key, sleep, workspace, type App } from "./helpers.ts";

const ws = workspace();
let app: App;
before(async () => {
  app = await ws.start({ adminToken: "test-admin-only" });
});
after(async () => {
  await app.close();
  ws.clean();
});
const join = async (name: string, coin = 0) => {
  const c = await new Client(app, name).join();
  c.ch.coin = coin;
  return c;
};
const give = (c: Client, tier = 1, id = "steel_pen") => {
  const g = gear(id, tier);
  c.ch.inv.push(g);
  return g;
};
const uidCount = (uid: string) => {
  let n = 0;
  for (const l of app.gate.live.values()) {
    const c = l.acc.ch;
    n += [...c.inv, ...c.storage, ...Object.values(c.equip)].filter((i) => i?.uid === uid).length;
  }
  return n + app.market.ledger.allListings().filter((l) => l.itemInstanceId === uid && l.status === "ACTIVE").length;
};

describe("Marketplace over HTTP", () => {
  it("20 buyers at once: one wins, the others get 409 ALREADY_SOLD, coins and item are conserved", async () => {
    const seller = await join("raceSeller");
    const buyers = await Promise.all(Array.from({ length: 20 }, (_, i) => join("race" + i, 1000)));
    const g = give(seller);
    const l = await seller.sell(g.uid, 200);
    assert.equal(l.status, 200);
    const total = app.market.ledger.totalSystemCurrency() + app.market.ledger.feesTaken();
    const r = await Promise.all(buyers.map((b) => b.buy(l.id)));
    assert.equal(r.filter((q) => q.status === 200).length, 1);
    assert.equal(r.filter((q) => q.status === 409 && q.code === "ALREADY_SOLD").length, 19);
    assert.equal(uidCount(g.uid), 1);
    assert.deepEqual(buyers.map((b) => b.ch.coin).sort((a, b) => a - b), [800, ...Array(19).fill(1000)]);
    assert.equal(app.market.ledger.totalSystemCurrency() + app.market.ledger.feesTaken(), total);
    const paid = await seller.http("POST", "/api/market/claim");
    assert.equal(paid.coin, 190);
    assert.equal(seller.ch.coin, 190);
    assert.equal((await seller.http("POST", "/api/market/claim")).ok, false);
    assert.equal(app.market.ledger.totalSystemCurrency() + app.market.ledger.feesTaken(), total);
  });

  it("the same Idempotency-Key replays buy, sell, cancel and claim without doing them twice", async () => {
    const s = await join("idemS"), b = await join("idemB", 1000);
    const g = give(s), k = key();
    const [a1, a2] = [await s.sell(g.uid, 200, 1, k), await s.sell(g.uid, 200, 1, k)];
    assert.equal(a1.id, a2.id);
    assert.equal(a2.replayed, true);
    assert.equal((await s.http("GET", "/api/market/mine")).rows.length, 1);
    const kb = key(), many = await Promise.all([1, 2, 3, 4].map(() => b.buy(a1.id, kb)));
    assert.ok(many.every((r) => r.status === 200 && r.paid === 200));
    assert.equal(many.filter((r) => !r.replayed).length, 1);
    assert.equal(b.ch.coin, 800);
    const kc = key();
    const c1 = await s.http("POST", "/api/market/claim", undefined, kc), c2 = await s.http("POST", "/api/market/claim", undefined, kc);
    assert.deepEqual([c1.coin, c2.coin, s.ch.coin], [190, 190, 190]);
    assert.equal((await s.sell(g.uid, 999, 1, k)).code, "KEY_REUSED");
  });

  it("rejects equipped, locked, already listed and foreign items, and bad numbers", async () => {
    const s = await join("lockS", 500), o = await join("lockO");
    assert.equal((await s.sell(s.ch.equip.weapon!.uid, 50)).code, "EQUIPPED");
    const g = give(s, 2);
    await s.cmd({ c: "lock", uid: g.uid });
    assert.equal((await s.sell(g.uid, 50)).code, "LOCKED");
    await s.cmd({ c: "lock", uid: g.uid });
    assert.equal((await s.sell(g.uid, 500)).status, 200);
    assert.equal((await s.sell(g.uid, 500)).code, "PENDING");
    const f = give(o);
    assert.equal((await s.sell(f.uid, 50)).code, "NO_ITEM");
    for (const p of [0, -1, 1.5, 1e15]) assert.equal((await o.sell(f.uid, p)).ok, false);
    for (const q of [0, -1, 2, 1.5]) assert.equal((await o.sell(f.uid, 10, q)).ok, false);
    s.ch.x = 9; s.ch.z = 73;
    const p = app.gate.live.get(s.id)!.p; p.x = 9; p.z = 73;
    const [a, b] = [give(s, 2), give(s, 2)];
    assert.equal((await s.cmd({ c: "fuse", recipe: "tierup", uids: [g.uid, a.uid, b.uid] })).ok, false, "listed item cannot be fused");
    assert.equal((await s.cmd({ c: "fuse", recipe: "tierup", uids: [s.ch.equip.weapon!.uid, a.uid, b.uid] }) as any).err, "equipped");
  });

  it("cancel against buy: exactly one of them wins, every time", async () => {
    const s = await join("cvbS"), b = await join("cvbB", 100_000);
    for (let i = 0; i < 9; i++) {
      const g = give(s), l = await s.sell(g.uid, 200);
      const ops = [() => s.http("POST", `/api/market/listings/${l.id}/cancel`), () => b.buy(l.id)];
      if (i % 2) ops.reverse();
      const r = await Promise.all(ops.map((f) => f()));
      assert.equal(r.filter((q) => q.status === 200).length, 1);
      assert.equal(r.filter((q) => q.status === 409).length, 1);
      assert.equal(uidCount(g.uid), 1);
    }
  });

  it("Merchant pays a lower fee and the ledger still balances", async () => {
    const s = await join("merch"), b = await join("merchB", 1000);
    Object.assign(s.ch, { cls: "merchant", jobLv: 10 });
    const total = app.market.ledger.totalSystemCurrency() + app.market.ledger.feesTaken();
    const l = await s.sell(give(s).uid, 1000);
    await b.buy(l.id);
    const { coin } = await s.http("POST", "/api/market/claim");
    assert.ok(coin > 950 && coin < 1000, String(coin));
    assert.equal(app.market.ledger.totalSystemCurrency() + app.market.ledger.feesTaken(), total);
  });

  it("price guard holds a Tier 5 item sold for 1 coin, blocks listing spam, and writes the audit log", async () => {
    const s = await join("guardS"), b = await join("guardB", 1e6), g = give(s, 5);
    assert.ok(fairValue(g) > 5000);
    const l = await s.sell(g.uid, 1);
    assert.equal(l.held, true);
    assert.equal((await b.buy(l.id)).code, "HELD");
    const spam = [];
    for (let i = 0; i < 12; i++) spam.push(await s.sell(give(s).uid, 200));
    assert.ok(spam.some((r) => r.status === 429));
    const rows = app.db.auditTail(100) as any[];
    const row = rows.find((r) => r.listing === l.id);
    assert.deepEqual([row.actor, row.action, row.item_uid, row.price, row.flag], [s.id, "SELL", g.uid, 1, "PRICE_LOW"]);
    assert.ok(row.ip && row.session);
    assert.ok(rows.some((r) => r.flag === "LISTING_SPAM"));
  });

  it("a request that is cut off can be asked again: the receipt says COMMITTED or FAILED", async () => {
    const s = await join("cutS"), b = await join("cutB", 1000), l = await s.sell(give(s).uid, 200), k = key();
    const ctl = new AbortController();
    const p = fetch(`http://${b.url}/api/market/listings/${l.id}/buy`, { method: "POST", signal: ctl.signal, headers: { authorization: `Bearer ${b.token}`, "idempotency-key": k } }).catch(() => null);
    setTimeout(() => ctl.abort(), 1);
    b.ws.terminate();
    await p;
    await sleep(50);
    await b.connect();
    const st = (await b.http("GET", `/api/market/receipts/${k}`)).state;
    assert.ok(["COMMITTED", "FAILED"].includes(st));
    const again = await b.buy(l.id, k);
    assert.equal(again.status, 200);
    assert.equal(b.ch.coin, 800);
    assert.equal(b.welcome.ch.coin, st === "COMMITTED" ? 800 : 1000);
  });

  it("maintenance switch stops trading but not the game; without the admin token it does not exist", async () => {
    const s = await join("maint"), g = give(s);
    const admin = (token: string, mode: string) => fetch(`http://${s.url}/admin/market`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ mode }) });
    assert.equal((await admin("wrong", "closed")).status, 404);
    assert.equal((await admin("test-admin-only", "readonly")).status, 200);
    assert.equal((await s.sell(g.uid, 200)).code, "MAINTENANCE");
    assert.equal((await s.http("GET", "/api/market")).ok, true);
    assert.equal((await s.cmd({ c: "stats", add: { str: 1 } })).ok, true);
    await admin("test-admin-only", "open");
    assert.equal((await s.sell(g.uid, 200)).status, 200);
  });
});
