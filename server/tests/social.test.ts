import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanName, clean, isProfane, maskProfanity } from "../../shared/protocol/chat.ts";
import { Client, sleep, workspace, type App } from "./helpers.ts";

const ws = workspace();
let app: App;
before(async () => {
  app = await ws.start();
});
after(async () => {
  await app.close();
  ws.clean();
});
const join = (name: string) => new Client(app, name).join();
const last = (c: Client, t: string) => c.msgs.filter((m) => m.t === t).at(-1) as any;

describe("Party", () => {
  it("invite, accept, share EXP and loot, hand over the leader, leave", async () => {
    const [a, b] = [await join("ptA"), await join("ptB")];
    assert.equal((await a.ask({ t: "party", act: { a: "invite", name: "PTB" } })).ok, true);
    const inv: any = await b.wait((m) => m.t === "invite");
    assert.equal((await b.ask({ t: "party", act: { a: "accept", id: inv.id } })).ok, true);
    await sleep(30);
    assert.equal(last(a, "party").p.members.length, 2);
    const sim = app.gate.channels[0].sim, [pa, pb] = [sim.players.get(a.id)!, sim.players.get(b.id)!];
    const spot = sim.grid.nearestFree(30, 15)!;
    for (const p of [pa, pb]) { p.x = spot.x; p.z = spot.z; }
    const coins = [a.ch.coin, b.ch.coin];
    const m = [...sim.mobs.values()].find((q) => q.kind === "ink_slime")!;
    m.x = spot.x + 1; m.z = spot.z; m.state = "idle"; m.hp = 1;
    await a.cmd({ c: "target", id: m.id });
    await sleep(1500);
    assert.ok(a.ch.exp > 0 && a.ch.exp === b.ch.exp, `${a.ch.exp} ${b.ch.exp}`);
    assert.ok(b.ch.coin > coins[1] && a.ch.coin > coins[0]);
    assert.equal((await b.ask({ t: "party", act: { a: "kick", id: a.id } }) as any).err, "not_leader");
    assert.equal((await a.ask({ t: "party", act: { a: "lead", id: b.id } })).ok, true);
    assert.equal((await a.ask({ t: "party", act: { a: "leave" } })).ok, true);
    await sleep(30);
    assert.equal(last(b, "party").p, null);
    assert.equal((await b.ask({ t: "party", act: { a: "accept", id: a.id } }) as any).err, "invite_expired");
  });
});

describe("Guild", () => {
  it("create, invite, ranks, notice; everything is still there after a server restart", async () => {
    let [a, b, c] = [await join("gdA"), await join("gdB"), await join("gdC")];
    assert.equal((await a.ask({ t: "guild", act: { a: "create", name: "ชมพูฟ้า" } }) as any).err, "low_level");
    a.ch.lv = 12; a.ch.coin = 6000;
    assert.equal((await a.ask({ t: "guild", act: { a: "create", name: "ชมพูฟ้า" } })).ok, true);
    assert.equal(a.ch.coin, 1000);
    for (const q of [b, c]) {
      await a.ask({ t: "guild", act: { a: "invite", name: q.name } });
      const inv: any = await q.wait((m) => m.t === "invite");
      assert.equal((await q.ask({ t: "guild", act: { a: "accept", id: inv.id } })).ok, true);
    }
    assert.equal((await b.ask({ t: "guild", act: { a: "notice", text: "hi" } }) as any).err, "no_rank");
    await a.ask({ t: "guild", act: { a: "rank", id: b.id, rank: "officer" } });
    assert.equal((await b.ask({ t: "guild", act: { a: "notice", text: "<b>สอบ</b> วันจันทร์" } })).ok, true);
    assert.equal((await b.ask({ t: "guild", act: { a: "kick", id: a.id } }) as any).err, "no_rank");
    assert.equal((await b.ask({ t: "guild", act: { a: "kick", id: c.id } })).ok, true);
    assert.equal((await a.ask({ t: "guild", act: { a: "leave" } }) as any).err, "leader_leave");
    const secret = a.secret;
    await app.close();
    app = await ws.start();
    a = await new Client(app, "x", secret).join();
    const g = last(a, "guild").g;
    assert.deepEqual([g.name, g.notice, g.members.map((m: any) => m.rank)], ["ชมพูฟ้า", "<b>สอบ</b> วันจันทร์", ["leader", "officer"]]);
  });
});

describe("Chat", () => {
  it("cleans and masks text without hurting normal words", () => {
    assert.equal(clean("  a\u202Eb\u0000\n c\u200B ", 50), "a b c");
    assert.equal(clean("ก".repeat(500), 120).length, 120);
    for (const w of ["fuck", "FuCk", "f.u.c.k", "ควย", "เหี้ย"]) assert.ok(isProfane(w), w);
    for (const w of ["สัดส่วน", "กู้เงิน", "หีบเพลง", "Scunthorpe", "สวัสดี", "ประกู", "classic"]) assert.equal(maskProfanity(w), w);
    assert.equal(cleanName("<img src=x>"), "img srcx");
  });
  it("delivers by scope and slows down spam without closing the connection", async () => {
    const [a, b, far] = [await join("chA"), await join("chB"), await join("chF")];
    const p = app.gate.live.get(far.id)!.p; p.x = 10; p.z = -240;
    a.send({ t: "chat", to: "zone", m: "สวัสดี" });
    await sleep(60);
    assert.equal(last(b, "chat").l.m, "สวัสดี");
    assert.equal(last(far, "chat"), undefined);
    a.send({ t: "chat", to: "global", m: "ทุกคน" });
    await sleep(60);
    assert.equal(last(far, "chat").l.m, "ทุกคน");
    for (let i = 0; i < 40; i++) a.send({ t: "chat", to: "zone", m: "spam" + i });
    await sleep(80);
    assert.ok(b.msgs.filter((m) => m.t === "chat" && m.l.m.startsWith("spam")).length <= 5);
    assert.equal(last(a, "chat").l.m, "chat_muted");
    assert.equal((await a.cmd({ c: "target", id: null })).ok, true);
  });
});
