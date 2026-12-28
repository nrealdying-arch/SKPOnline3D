import { after, before, it } from "node:test";
import assert from "node:assert/strict";
import { LANDMARKS, QUESTS } from "../../src/game/data/index.ts";
import { parseClient } from "../../shared/protocol/validate.ts";
import { Client, sleep, workspace, type App } from "./helpers.ts";

const w = workspace();
let app: App;
before(async () => {
  app = await w.start();
});
after(async () => {
  await app.close();
  w.clean();
});

it("quests: the server counts progress and pays once; invented progress is ignored", async () => {
  const a = await new Client(app, "นักสำรวจ").join(), e = a.ch.quest!.list.find((q) => q.id === "lm_flag")!;
  assert.equal((await a.cmd({ c: "quest", id: "lm_flag" })).err, "quest_todo");
  assert.equal((await a.cmd({ c: "quest", id: "__proto__" })).err, "no_quest");
  assert.deepEqual(parseClient(JSON.stringify({ t: "cmd", n: 1, c: { c: "quest", id: "lm_flag", n: [9, 9], coin: 1e9 } })), { t: "cmd", n: 1, c: { c: "quest", id: "lm_flag" } });
  const p = app.gate.live.get(a.id)!;
  [p.p.x, p.p.z] = LANDMARKS.flag.at;
  await a.wait((m) => m.t === "self" && !!m.ch.quest?.list.find((q) => q.id === "lm_flag" && q.n[0] === 1), 4000);
  e.n = QUESTS.lm_flag.steps.map((s) => s.n);
  const coin = a.ch.coin, r = await Promise.all([1, 2, 3].map(() => a.cmd({ c: "quest", id: "lm_flag" })));
  assert.deepEqual(r.map((q) => q.ok).sort(), [false, false, true]);
  const paid = r.find((q) => q.ok)!.coin as number;
  assert.equal(a.ch.coin, coin + paid);
  assert.equal(p.acc.dayCoin, paid);
  assert.equal((app.db.auditTail(20, { action: "QUEST" })[0] as any).price, paid);
});

it("emotes and quick chat: only listed codes, seen nearby, rate limited", async () => {
  const a = await new Client(app, "โบกมือ").join(), b = await new Client(app, "คนดู").join();
  await sleep(250);
  assert.equal(parseClient('{"t":"emote","e":"<img>"}'), null);
  assert.equal(parseClient('{"t":"emote","e":"constructor"}'), null);
  assert.equal(parseClient('{"t":"quick","to":"zone","q":"free text"}'), null);
  a.send({ t: "emote", e: "wai" });
  assert.deepEqual(await b.wait((m) => m.t === "emote"), { t: "emote", id: a.id, e: "wai" });
  a.send({ t: "quick", to: "zone", q: "join" });
  const m: any = await b.wait((q) => q.t === "chat" && q.l.q === "join");
  assert.equal(m.l.from, "โบกมือ");
  for (let i = 0; i < 12; i++) a.send({ t: "emote", e: "hi" });
  await a.wait((q) => q.t === "chat" && q.l.m === "chat_slow");
  await sleep(100);
  assert.ok(b.msgs.filter((q) => q.t === "emote").length <= 4);
  assert.equal(a.closed, null);
});
