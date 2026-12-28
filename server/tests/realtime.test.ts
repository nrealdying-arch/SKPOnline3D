import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Client, gear, sleep, workspace, type App } from "./helpers.ts";
import { WORLD } from "../../src/game/data/index.ts";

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
const ent = (c: Client) => app.gate.live.get(c.id)!.p;
const inChannels = (id: string) => app.gate.channels.filter((c) => c.live.has(id) || c.sim.players.has(id)).length;
const put = (c: Client, x: number, z: number) => {
  const p = ent(c), q = app.gate.channels[0].sim.grid.nearestFree(x, z)!;
  p.x = p.ch.x = q.x;
  p.z = p.ch.z = q.z;
};

describe("Movement", () => {
  it("follows honest input, and cannot be sped up or teleported", async () => {
    const a = await join("walker"), b = await join("speeder");
    put(a, 30, 10); put(b, 30, 10);
    const s = ent(a).d.speed, from = [ent(a).x, ent(b).x];
    for (let i = 0; i < 20; i++) {
      a.move(100, 0, 50);
      b.move(100, 0, 100, 2); // claims 4 times the real time
      await sleep(50);
    }
    await sleep(120);
    const da = ent(a).x - from[0], db = ent(b).x - from[1];
    assert.ok(da > s * 0.85 && da < s * 1.25, `honest ${da} at speed ${s}`);
    assert.ok(db <= s * (1.25 * 1.03 + 0.45), `speeder moved ${db}`);
    b.send({ t: "mv", s: b.seq + 1, m: [[5000, 0, 50]] });
    b.send({ t: "mv", s: b.seq + 1, x: 0, z: 0 });
    await sleep(80);
    assert.ok(ent(b).x - from[1] <= db + 0.01);
    a.ws.terminate(); b.ws.terminate();
  });
  it("a two second lag spike is not punished", async () => {
    const a = await join("laggy");
    put(a, 30, 10);
    await sleep(1200);
    for (let i = 0; i < 24; i++) a.move(-100, 0, 50); // 1.2 s of input at once
    await sleep(150);
    assert.equal(app.gate.live.get(a.id)!.strikes.n, 0);
    assert.equal(a.closed, null);
    a.ws.terminate();
  });
  it("a sustained speed hack collects strikes and is removed", async () => {
    const b = await join("hacker");
    for (let i = 0; i < 60 && !b.closed; i++) {
      for (let k = 0; k < 3; k++) b.ws.readyState === 1 && b.move(100, 0, 100, 60);
      await sleep(40);
    }
    assert.equal(b.closed?.why, "cheat");
    await b.connect().then(() => assert.fail("should stay out"), () => {});
  });
});

describe("Combat is decided by the server", () => {
  it("the five new classes: only at Job 10 beside the teacher, cooldown and stun decided here, coins untouched", async () => {
    for (const [i, [cls, slot1, slot2]] of ([["gifted", "gif_focus", "gif_overclock"], ["sci_math", "sci_vector", "sci_matrix"], ["health_sci", "hea_pulse", "hea_antidote"], ["ind_tech", "ind_slam", "ind_shield"], ["m_ep", "mep_dual", "mep_call"]] as const).entries()) {
      const a = await join("cls" + i), p = ent(a), sim = app.gate.channels[0].sim, coin = p.ch.coin;
      assert.equal((await a.cmd({ c: "job", cls })).ok, false);
      const npc = WORLD.npcs.find((q) => q.id === "class")!;
      put(a, npc.x, npc.z + 1);
      assert.equal((await a.cmd({ c: "job", cls })).ok, false);
      assert.equal((await a.cmd({ c: "job", cls, test: true })).ok, false);
      p.ch.jobLv = 10;
      assert.equal((await a.cmd({ c: "job", cls })).ok, true);
      assert.deepEqual([p.ch.cls, p.ch.coin, p.ch.bar[0]], [cls, coin, slot1]);
      p.ch.jobLv = 5;
      assert.equal((await a.cmd({ c: "bar", slot: 1, skill: slot2 })).ok, true);
      const m = [...sim.mobs.values()].find((q) => q.kind === "eraser_golem" && q.state === "idle")!;
      put(a, m.x + 1.5, m.z);
      m.hp = m.maxHp = 1e9;
      await a.cmd({ c: "target", id: m.id });
      for (const slot of [0, 1]) {
        p.ch.sp = p.d.maxSp;
        assert.equal((await a.cmd({ c: "skill", slot })).ok, true, cls + slot);
        assert.equal((await a.cmd({ c: "skill", slot })).err, "cooldown");
      }
      if (cls === "gifted") assert.ok(m.stun > sim.now);
      assert.equal(p.ch.coin, coin);
    }
  });
  it("skill spam gives no more casts than the cooldown allows, and damage comes from the server", async () => {
    const a = await join("spammer"), p = ent(a), sim = app.gate.channels[0].sim;
    const m = [...sim.mobs.values()].find((q) => q.kind === "eraser_golem" && q.state !== "dead")!;
    put(a, m.x + 1.5, m.z);
    p.ch.sp = 500; p.ch.hp = 9e9; m.hp = m.maxHp = 1e9;
    await a.cmd({ c: "target", id: m.id });
    let ok = 0;
    const t0 = sim.now;
    for (let i = 0; i < 60; i++) { p.ch.sp = 500; p.ch.hp = p.d.maxHp; if ((await a.cmd({ c: "skill", slot: 0, dmg: 999999 })).ok) ok++; await sleep(15); }
    const t = sim.now - t0, dealt = 1e9 - m.hp;
    assert.ok(ok >= 1 && ok <= Math.floor(t / 3) + 1, `${ok} casts in ${t}s`);
    assert.ok(dealt > 0 && dealt < p.d.atk * 2.2 * (ok * 1.9 + t * p.d.aspd + 1) * 1.7, String(dealt));
    m.hp = 0; m.maxHp = m.def.hp; sim.mobs.delete(m.id);
    assert.equal((await a.cmd({ c: "job", cls: "tech", test: true })).ok, false, "the test button is off online");
    a.ws.terminate();
  });
});

describe("Bad packets", () => {
  it("invalid messages from one client do not disturb the others, and a flood is cut", async () => {
    const good = await join("goodguy"), bad = await join("badguy");
    for (const m of ["", "{", "null", "[]", '{"t":"cmd"}', '{"t":"cmd","n":1,"c":{"c":"stats","add":{"__proto__":5,"hp":9}}}', '{"t":"chat","to":"zone","m":5}']) bad.send(m);
    await sleep(60);
    assert.equal((await good.cmd({ c: "bot", cfg: { radius: 9999, hpPct: 0, spPct: 0, order: [0, 1, 2], useSkill: [true, true, true] } }).catch(() => "timeout")), "timeout");
    assert.equal((await good.cmd({ c: "target", id: null })).ok, true);
    for (let i = 0; i < 3000 && bad.ws.readyState === 1; i++) bad.send({ t: "ping", c: 1 });
    await sleep(300);
    assert.equal(bad.closed?.why, "cheat");
    assert.equal((await good.cmd({ c: "target", id: null })).ok, true);
    const big = await join("biggy");
    big.send("x".repeat(20_000));
    await sleep(100);
    assert.ok(big.closed);
    good.ws.terminate();
  });
});

describe("Sessions, reconnect and channels", () => {
  it("a second login takes over: the old tab is closed and its token cannot trade", async () => {
    const a = await join("twotabs"), g = gear();
    a.ch.inv.push(g);
    const b = await new Client(app, "x", a.secret).join();
    assert.equal(b.id, a.id);
    await sleep(60);
    assert.equal(a.closed?.why, "other_session");
    assert.equal((await a.sell(g.uid, 100)).status, 401);
    assert.equal(inChannels(a.id), 1);
    assert.equal((await b.sell(g.uid, 200)).status, 200);
    b.ws.terminate();
  });
  it("reconnect within the grace time keeps the same character in the world; after it the character is saved", async () => {
    const a = await join("rejoin");
    put(a, 20, 20);
    a.ch.coin = 321;
    a.ws.terminate();
    await sleep(100);
    assert.equal(inChannels(a.id), 1);
    await a.connect();
    assert.ok(Math.hypot(a.welcome.ch.x - 20, a.welcome.ch.z - 20) < 3);
    a.ws.terminate();
    await sleep(900);
    assert.equal(inChannels(a.id), 0);
    assert.equal(JSON.parse(app.db.account(a.id)!.ch).coin, 321);
    await a.connect();
    assert.equal(a.welcome.ch.coin, 321);
    a.ws.terminate();
  });
  it("a cut during a channel move never leaves two characters or loses items", async () => {
    for (let i = 0; i < 6; i++) {
      const a = await join("mover" + i), g = gear();
      a.ch.inv.push(g);
      a.send({ t: "ch", n: 1, to: 2 });
      a.send({ t: "ch", n: 2, to: 3 });
      if (i % 2) await sleep(i * 2);
      a.ws.terminate();
      await sleep(40);
      assert.equal(inChannels(a.id), 1);
      await a.connect();
      assert.equal(inChannels(a.id), 1);
      assert.equal(a.welcome.ch.inv.filter((q) => q.uid === g.uid).length, 1);
      a.ws.terminate();
    }
  });
  it("players see each other only in the same channel and nearby", async () => {
    const a = await join("seeA"), b = await join("seeB"), c = await join("seeC");
    put(c, 10, -240);
    await sleep(250);
    assert.ok(a.others.has(b.id));
    assert.ok(!a.others.has(c.id));
    assert.equal((await b.ask({ t: "ch", to: 2 })).ok, true);
    await sleep(250);
    assert.ok(!a.others.has(b.id));
    for (const q of [a, b, c]) q.ws.terminate();
  });
});
