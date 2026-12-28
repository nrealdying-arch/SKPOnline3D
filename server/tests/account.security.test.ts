import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { makeMailer, type Mail } from "../src/mailer.ts";
import { hash } from "../src/auth.ts";
import { readConfig } from "../src/config.ts";
import { Client, LOOK, gear, sleep, workspace, type App } from "./helpers.ts";

const w = workspace(), ADMIN = "admin-for-tests";
let app: App;
const box: Mail[] = [];
const cfg = { graceMs: 80, adminToken: ADMIN, mailGapMs: 0, mailPerHour: 50, publicUrl: "https://game.example/play/" };
before(async () => {
  app = await w.start(cfg, { send: async (m) => void box.push(m) });
});
after(async () => {
  await app.close();
  w.clean();
});
const FIRST = "ชมพูฟ้า-skp-2026", NEXT = "ฟ้าชมพู-skp-2027";
let n = 0;
const person = () => new Client(app, "s" + ++n);
const signUp = async (email: string) => {
  const c = person(), r = await c.api("/api/auth/register", { email, password: FIRST });
  c.user = r.token;
  return c;
};
const login = (email: string, password: string) => person().api("/api/auth/login", { email, password });
const me = (c: Client) => c.api("/api/characters", undefined, "GET");
const tokenOf = (m: Mail) => m.text.match(/#(?:verify|reset)=([\w-]+)/)![1];
const admin = async (path: string, body?: unknown, token = ADMIN) => {
  const c = person();
  c.user = token;
  return c.api(path, body, body ? "POST" : "GET");
};
const playing = async (c: Client, name: string) => {
  await c.play((await c.api("/api/characters", { name, cls: "novice", look: LOOK })).id);
  return c.connect();
};

describe("Email verification", () => {
  it("sends a link on sign-up; it works once and a new link replaces the old one", async () => {
    const a = await signUp("verify@x.com");
    assert.deepEqual([(await me(a)).verified, (await me(a)).mail], [false, true]);
    const first = box.at(-1)!;
    assert.equal(first.to, "verify@x.com");
    assert.ok(first.text.includes("https://game.example/play/#verify="));
    assert.equal((await a.api("/api/auth/verify/send")).ok, true);
    const second = tokenOf(box.at(-1)!);
    assert.equal((await person().api("/api/auth/verify", { token: tokenOf(first) })).err, "bad_link");
    assert.equal((await person().api("/api/auth/reset", { token: second, password: NEXT })).err, "bad_link");
    assert.equal((await person().api("/api/auth/verify", { token: second })).email, "verify@x.com");
    assert.equal((await person().api("/api/auth/verify", { token: second })).err, "bad_link");
    assert.equal((await me(a)).verified, true);
    assert.equal((await a.api("/api/auth/verify/send")).err, "verified");
  });
  it("needs a session to resend, and an expired link is refused", async () => {
    assert.equal((await person().api("/api/auth/verify/send")).http, 401);
    const a = await signUp("late@x.com"), t = tokenOf(box.at(-1)!);
    app.db.sql.prepare("UPDATE mail_tokens SET exp=? WHERE hash=?").run(Date.now() - 1, hash(t));
    assert.equal((await person().api("/api/auth/verify", { token: t })).err, "bad_link");
    assert.equal((await me(a)).verified, false);
  });
});

describe("Password reset", () => {
  it("answers the same for a known and an unknown email", async () => {
    await signUp("known@x.com");
    const had = box.length, a = await person().api("/api/auth/forgot", { email: "known@x.com" }), b = await person().api("/api/auth/forgot", { email: "nobody@x.com" });
    assert.deepEqual(a, b);
    assert.equal(box.length, had + 1);
  });
  it("sets the new password once, signs every device out and closes the game", async () => {
    const a = await playing(await signUp("reset@x.com"), "รีเซ็ต");
    await person().api("/api/auth/forgot", { email: "reset@x.com" });
    const t = tokenOf(box.at(-1)!);
    assert.equal((await person().api("/api/auth/reset", { token: t, password: "123" })).err, "pass_length");
    const r = await Promise.all([1, 2, 3].map(() => person().api("/api/auth/reset", { token: t, password: NEXT })));
    assert.deepEqual(r.map((q) => q.ok).sort(), [false, false, true]);
    assert.equal((await me(a)).http, 401);
    await sleep(60);
    assert.ok(a.closed);
    assert.equal((await a.http("GET", "/api/market")).status, 401);
    assert.equal((await login("reset@x.com", FIRST)).err, "bad_login");
    assert.equal((await login("reset@x.com", NEXT)).ok, true);
  });
  it("keeps no readable token or password", () => {
    const dump = JSON.stringify([app.db.sql.prepare("SELECT * FROM mail_tokens").all(), app.db.sql.prepare("SELECT * FROM users").all(), app.db.auditTail(500)]);
    for (const m of box) assert.equal(dump.includes(tokenOf(m)), false);
    for (const p of [FIRST, NEXT]) assert.equal(dump.includes(p), false);
  });
});

describe("Sign out everywhere", () => {
  it("ends every session of this account only", async () => {
    const a = await playing(await signUp("all@x.com"), "ทุกเครื่อง"), other = await signUp("other@x.com"), phone = person();
    phone.user = (await phone.api("/api/auth/login", { email: "all@x.com", password: FIRST })).token;
    assert.equal((await phone.api("/api/auth/logout-all")).ok, true);
    for (const c of [a, phone]) assert.equal((await me(c)).http, 401);
    await sleep(60);
    assert.ok(a.closed);
    assert.equal((await me(other)).http, 200);
    assert.equal((await phone.api("/api/auth/logout-all")).http, 401);
  });
});

describe("Moderation and audit", () => {
  it("only the admin token can suspend; it closes the game, blocks login with a reason, and can be lifted", async () => {
    const a = await playing(await signUp("bad@x.com"), "ตัวป่วน");
    assert.equal((await admin("/admin/suspend", { character: "ตัวป่วน", reason: "x" }, a.user)).http, 404);
    assert.equal((await admin("/admin/suspend", { character: "ตัวป่วน" })).err, "bad_input");
    assert.equal((await admin("/admin/suspend", { character: "ไม่มีตัวนี้", reason: "x" })).http, 404);
    const r = await admin("/admin/suspend", { character: "ตัวป่วน", hours: 24, reason: "ด่าผู้เล่น" });
    assert.equal(r.ok, true);
    await sleep(60);
    assert.equal(a.closed!.why, "suspended");
    assert.equal((await me(a)).http, 401);
    assert.equal((await a.http("GET", "/api/market")).status, 401);
    const no = await login("bad@x.com", FIRST);
    assert.deepEqual([no.http, no.err, no.wait > 86000], [403, "suspended", true]);
    assert.equal((await login("bad@x.com", "wrong-one-here")).err, "bad_login");
    assert.equal((await admin("/admin/unsuspend", { user: r.user })).ok, true);
    assert.equal((await login("bad@x.com", FIRST)).ok, true);
    assert.deepEqual(app.db.auditTail(50).map((q: any) => q.action).filter((q) => /SUSPEND/.test(q)), ["UNSUSPEND", "SUSPEND"]);
  });
  it("a suspended guest cannot escape by registering or linking", async () => {
    const g = await new Client(app, "แขกป่วน").join();
    await admin("/admin/suspend", { character: "แขกป่วน", reason: "x" });
    assert.equal((await g.api("/api/auth/login", { provider: "device", credential: g.secret })).err, "suspended");
    assert.equal((await person().api("/api/auth/register", { email: "esc@x.com", password: FIRST, device: g.secret })).err, "suspended");
    const a = await signUp("esc2@x.com");
    assert.equal((await a.api("/api/auth/link", { device: g.secret })).err, "suspended");
    assert.equal((await me(a)).rows.length, 0);
  });
  it("records coin and item movements, searchable by item", async () => {
    const a = await playing(await signUp("sell@x.com"), "คนขาย"), b = await playing(await signUp("buy@x.com"), "คนซื้อ"), g = gear();
    a.ch.inv.push(g);
    b.ch.coin = 5000;
    const l = await a.sell(g.uid, 400);
    assert.equal((await b.buy(l.id)).state, "COMMITTED");
    assert.equal((await a.http("POST", "/api/market/claim")).status, 200);
    const rows = (await admin("/admin/audit?item=" + g.uid)).rows as any[];
    assert.deepEqual(rows.map((q) => [q.action, q.actor]), [["CLAIM", a.id], ["BUY", b.id], ["SELL", a.id]]);
    assert.equal(rows[1].detail, "seller=" + a.id);
    const p = app.gate.live.get(b.id)!, shop = app.gate.channels[0].sim.grid.nearestFree(-17, 68)!;
    p.p.x = shop.x;
    p.p.z = shop.z;
    const had = b.ch.coin;
    assert.equal((await b.cmd({ c: "buy", id: "potion_s", qty: 2 })).ok, true);
    const [npc] = (await admin(`/admin/audit?actor=${b.id}&action=NPC_BUY`)).rows as any[];
    assert.equal(npc.price, b.ch.coin - had);
  });
  it("the market switch reaches players at once and survives a restart", async () => {
    const a = await playing(await signUp("mode@x.com"), "ดูตลาด");
    assert.equal((await admin("/admin/market", { mode: "readonly" })).ok, true);
    await a.wait((m) => m.t === "market" && m.mode === "readonly");
    const g = gear();
    a.ch.inv.push(g);
    assert.equal((await a.sell(g.uid, 50)).err, "maintenance");
    assert.equal((await a.http("GET", "/api/market")).status, 200);
    await app.close();
    app = await w.start(cfg, { send: async (m) => void box.push(m) });
    assert.equal(app.market.mode, "readonly");
    await admin("/admin/market", { mode: "open" });
  });
});

describe("Mail settings", () => {
  it("without a provider the game works and the mail routes say so", async () => {
    const w2 = workspace(), off = await w2.start();
    const c = new Client(off, "x"), r = await c.api("/api/auth/register", { email: "a@x.com", password: FIRST });
    c.user = r.token;
    assert.deepEqual([r.ok, (await me(c)).mail], [true, false]);
    assert.equal((await c.api("/api/auth/forgot", { email: "a@x.com" })).err, "mail_off");
    assert.equal((await c.api("/api/auth/verify/send")).http, 503);
    await off.close();
    w2.clean();
  });
  it("limits mails per address without telling, and per network openly", async () => {
    const w2 = workspace(), sent: Mail[] = [], s = await w2.start({ mailPerHour: 2, mailGapMs: 0 }, { send: async (m) => void sent.push(m) }), c = new Client(s, "x");
    await c.api("/api/auth/register", { email: "a@x.com", password: FIRST });
    const r: any[] = [];
    for (let i = 0; i < 9; i++) r.push(await c.api("/api/auth/forgot", { email: "a@x.com" }));
    assert.equal(sent.filter((m) => m.text.includes("#reset=")).length, 2);
    assert.deepEqual([r[7].ok, r[8].err], [true, "rate_limited"]);
    await s.close();
    w2.clean();
  });
  it("refuses to start half configured", () => {
    assert.throws(() => makeMailer({ ...readConfig(), mailProvider: "resend" }), /MAIL_API_KEY/);
  });
});
