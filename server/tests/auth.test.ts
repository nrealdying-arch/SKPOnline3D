import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkCharName, checkEmail, checkPassword } from "../../shared/protocol/account.ts";
import { newCharacter } from "../../src/game/systems/character.ts";
import { hash, hashPassword, verifyPassword } from "../src/auth.ts";
import { Db } from "../src/db.ts";
import { Client, LOOK, gear, sleep, workspace, type App } from "./helpers.ts";

const w = workspace();
let app: App;
before(async () => {
  app = await w.start({ graceMs: 80, loginFails: 3, loginLockMs: 2500 });
});
after(async () => {
  await app.close();
  w.clean();
});
const PASS = "ชมพูฟ้า-skp-2026";
let n = 0;
const person = () => new Client(app, "u" + ++n);
const signUp = async (email: string, extra = {}) => {
  const c = person(), r = await c.api("/api/auth/register", { email, password: PASS, ...extra });
  if (r.ok) c.user = r.token;
  return Object.assign(c, { reply: r });
};
const make = (c: Client, name: string, cls = "novice") => c.api("/api/characters", { name, cls, look: LOOK });
const list = async (c: Client) => (await c.api("/api/characters", undefined, "GET")).rows as any[];

describe("Rules shared with the page", () => {
  it("email, password and character name", () => {
    for (const e of ["a@b.co", " Nong.Ploy+game@School.ac.th "]) assert.ok(checkEmail(e), e);
    for (const e of ["", "a", "a@b", "a b@c.com", "a@@b.com", "a@b..com", ".a@b.com", "a@-b.com", "<x>@b.com", 5, "x".repeat(65) + "@b.com"]) assert.equal(checkEmail(e), null, String(e));
    assert.equal(checkPassword("short7!", "a@b.co"), "pass_length");
    assert.equal(checkPassword("x".repeat(129), "a@b.co"), "pass_length");
    for (const p of ["password", "11111111", "aaaaaaaab", "someone@x.com"]) assert.equal(checkPassword(p, "someone@x.com"), "pass_common", p);
    assert.equal(checkPassword(PASS, "a@b.co"), null);
    for (const q of ["กข", "Mint_4.5", "น้องพลอย ม.6", "a".repeat(20)]) assert.deepEqual(checkCharName(q), { name: q });
    for (const q of ["ก", "a".repeat(21), "<b>x</b>", "a\u200bb", "a  b", "__", "fuck", "Admin", "GM Somchai", "แอดมิน", null]) assert.ok("err" in checkCharName(q), String(q));
  });
  it("passwords are salted scrypt", async () => {
    const [a, b] = await Promise.all([hashPassword(PASS), hashPassword(PASS)]);
    assert.notEqual(a, b);
    assert.match(a, /^scrypt\$15\$8\$3\$/);
    assert.equal(await verifyPassword(PASS, a), true);
    assert.equal(await verifyPassword(PASS + "x", a), false);
  });
});

describe("Email accounts", () => {
  it("register, log in, log out; nothing readable is stored", async () => {
    const a = await signUp("First@School.ac.th");
    assert.equal(a.reply.email, "first@school.ac.th");
    const b = person(), r = await b.api("/api/auth/login", { email: "FIRST@school.ac.th", password: PASS });
    assert.equal(r.ok, true);
    const dump = JSON.stringify([app.db.sql.prepare("SELECT * FROM users").all(), app.db.sql.prepare("SELECT * FROM sessions").all(), app.db.auditTail(500)]);
    for (const secret of [PASS, a.user, r.token]) assert.equal(dump.includes(secret), false);
    assert.equal((await a.api("/api/auth/logout")).ok, true);
    assert.equal((await a.api("/api/characters", undefined, "GET")).http, 401);
    b.user = r.token;
    assert.equal((await b.api("/api/characters", undefined, "GET")).http, 200);
  });
  it("a taken email is refused, also when two people sign up at the same moment", async () => {
    const r = await Promise.all(["TWIN@x.com", "twin@x.com", "twin@X.com"].map((e) => signUp(e)));
    assert.deepEqual(r.map((q) => q.reply.ok).sort(), [false, false, true]);
    assert.deepEqual([...new Set(r.filter((q) => !q.reply.ok).map((q) => q.reply.err + q.reply.http))], ["email_taken409"]);
  });
  it("wrong password and unknown email look the same; repeated misses lock, then open again", async () => {
    await signUp("lock@x.com");
    const c = person(), go = (email: string, password: string) => c.api("/api/auth/login", { email, password });
    const bad = await go("lock@x.com", "wrong-password"), none = await go("nobody@x.com", "wrong-password");
    assert.deepEqual([bad.http, bad.err], [401, "bad_login"]);
    assert.deepEqual([none.http, none.err], [bad.http, bad.err]);
    await go("lock@x.com", "wrong-password");
    await go("lock@x.com", "wrong-password");
    const locked = await go("lock@x.com", PASS);
    assert.deepEqual([locked.http, locked.err, locked.wait > 0], [429, "login_locked", true]);
    await sleep(2550);
    assert.equal((await go("lock@x.com", PASS)).ok, true);
  });
  it("an expired token stops working and is removed", async () => {
    const a = await signUp("old@x.com");
    app.db.sql.prepare("UPDATE sessions SET exp=? WHERE hash=?").run(Date.now() - 1, hash(a.user));
    assert.equal((await list(a).catch(() => null)) ?? null, null);
    assert.equal((await a.api("/api/characters", undefined, "GET")).err, "auth");
    assert.equal(app.db.session(hash(a.user)), undefined);
  });
});

describe("Characters", () => {
  it("four slots, unique names, chosen class and look; the server ignores stats sent by the client", async () => {
    const a = await signUp("slots@x.com"), b = await signUp("slots2@x.com");
    const r = await a.api("/api/characters", { name: "ดาวเหนือ", cls: "sci_math", look: { top: 3, hair: 2, hat: 1, pin: 4 }, coin: 1e9, lv: 50, inv: [gear()] });
    assert.equal(r.ok, true);
    const ch = app.acc.get(r.id)!.ch;
    assert.deepEqual([ch.name, ch.cls, ch.coin, ch.lv, ch.look, ch.bar[0]], ["ดาวเหนือ", "sci_math", 100, 1, { top: 3, hair: 2, hat: 1, pin: 4 }, "sci_vector"]);
    assert.equal((await make(b, "ดาวเหนือ")).err, "name_taken");
    assert.equal((await make(b, "ก")).err, "name_length");
    for (const bad of [{ cls: "merchant" }, { cls: "status" }, { look: { ...LOOK, hair: 99 } }, { look: null }]) assert.equal((await a.api("/api/characters", { name: "ทดลอง", cls: "novice", look: LOOK, ...bad })).ok, false);
    for (const q of ["s2", "s3", "s4"]) assert.equal((await make(a, q)).ok, true);
    assert.equal((await make(a, "s5")).err, "slots_full");
    assert.equal((await list(a)).length, 4);
  });
  it("nobody can play or delete a character of someone else", async () => {
    const a = await signUp("own1@x.com"), b = await signUp("own2@x.com"), id = (await make(a, "ของฉัน")).id;
    for (const op of ["play", "delete"]) assert.equal((await b.api(`/api/characters/${id}/${op}`, { name: "ของฉัน" })).http, 404);
    assert.equal((await new Client(app, "x").api(`/api/characters/${id}/play`)).http, 401);
  });
  it("switching character closes the first one; party, guild, chat and market follow the character, not the account", async () => {
    const a = await signUp("switch@x.com"), one = (await make(a, "ตัวหนึ่ง")).id, two = (await make(a, "ตัวสอง")).id;
    await a.play(one);
    const first = a.token;
    await a.connect();
    Object.assign(a.ch, { lv: 10, coin: 9000 });
    assert.equal((await a.ask({ t: "guild", act: { a: "create", name: "กิลด์หนึ่ง" } })).ok, true);
    const g = gear();
    a.ch.inv.push(g);
    const l = await a.sell(g.uid, 300);
    assert.equal(app.market.ledger.getListing(l.id)!.sellerId, one);
    assert.equal((await a.api(`/api/characters/${one}/delete`, { name: "ตัวหนึ่ง" })).err, "in_game");
    await a.play(two);
    await sleep(200);
    assert.equal(a.closed!.why, "other_session");
    await a.connect();
    assert.deepEqual([a.id, app.gate.guilds.state(two), a.ch.coin, app.gate.live.size], [two, null, 100, 1]);
    const old = a.token;
    a.token = first;
    assert.equal((await a.sell(g.uid, 5)).status, 401);
    a.token = old;
    assert.equal((await a.http("POST", "/api/market/claim")).err, "nothing");
    a.send({ t: "chat", to: "global", m: "สวัสดี" });
    const m: any = await a.wait((q) => q.t === "chat" && q.l.m === "สวัสดี");
    assert.deepEqual([m.l.id, m.l.from], [two, "ตัวสอง"]);
    assert.equal((await a.api(`/api/characters/${one}/delete`, { name: "ตัวหนึ่ง" })).err, "has_listings");
    a.ws.close();
  });
  it("deleting needs the exact name, frees the name and the slot, and keeps the row", async () => {
    const a = await signUp("del@x.com"), id = (await make(a, "ลาก่อน")).id;
    await a.play(id);
    assert.equal((await a.api(`/api/characters/${id}/delete`, { name: "ผิด" })).ok, false);
    assert.equal((await a.api(`/api/characters/${id}/delete`, { name: "ลาก่อน" })).ok, true);
    assert.equal(app.acc.session(a.token), null);
    assert.equal((await a.api(`/api/characters/${id}/play`)).http, 404);
    assert.equal((await make(a, "ลาก่อน")).ok, true);
    assert.equal((app.db.sql.prepare("SELECT count(*) AS n FROM accounts WHERE id=? AND deleted>0").get(id) as any).n, 1);
  });
});

describe("Moving a guest into an account", () => {
  const rich = async (name: string) => {
    const g = await new Client(app, name).join();
    g.ch.coin = 7777;
    g.ch.inv.push(gear("uniform", 3));
    return g;
  };
  const state = (id: string) => JSON.stringify([app.acc.get(id)!.ch.coin, app.acc.get(id)!.ch.inv, app.acc.get(id)!.ch.equip]);
  it("registering on a guest device keeps the same character; the device secret stops opening it", async () => {
    const g = await rich("แขกหนึ่ง"), was = state(g.id), total = app.market.ledger.totalSystemCurrency();
    const a = await signUp("guest1@x.com", { device: g.secret });
    assert.deepEqual((await list(a)).map((c) => c.id), [g.id]);
    assert.equal(state(g.id), was);
    assert.equal(app.market.ledger.totalSystemCurrency(), total);
    await sleep(100);
    assert.ok(g.closed);
    const again = await g.api("/api/auth/login", { provider: "device", credential: g.secret });
    g.user = again.token;
    assert.deepEqual(await list(g), []);
  });
  it("linking to an existing account moves once: no copy, no loss, repeat does nothing", async () => {
    const a = await signUp("guest2@x.com"), own = (await make(a, "ตัวเดิม")).id, g = await rich("แขกสอง"), was = state(g.id), total = app.market.ledger.totalSystemCurrency();
    const seen = await person().api("/api/auth/login", { email: "guest2@x.com", password: PASS, device: g.secret });
    assert.equal(seen.guest, 1);
    const r = await Promise.all([1, 2, 3].map(() => a.api("/api/auth/link", { device: g.secret })));
    assert.deepEqual(r.map((q) => q.moved ?? q.err).sort(), [1, "no_guest", "no_guest"]);
    assert.deepEqual((await list(a)).map((c) => c.id).sort(), [own, g.id].sort());
    assert.equal(state(g.id), was);
    assert.equal(app.market.ledger.totalSystemCurrency(), total);
    assert.equal((await g.api("/api/characters", undefined, "GET")).http, 401);
    assert.equal((await g.sell(g.ch.inv.at(-1)!.uid, 10)).status, 401);
  });
  it("too few free slots: nothing moves", async () => {
    const a = await signUp("guest3@x.com");
    for (const q of ["f1", "f2", "f3", "f4"]) await make(a, q);
    const g = await rich("แขกสาม");
    assert.equal((await a.api("/api/auth/link", { device: g.secret })).err, "slots_full");
    assert.deepEqual((await list(g)).map((c) => c.id), [g.id]);
    assert.equal((await g.api("/api/auth/link", { device: g.secret })).err, "no_guest");
    g.ws.close();
  });
});

it("a database from before email accounts opens, and the old guest keeps the character", () => {
  const dir = mkdtempSync(join(tmpdir(), "skp-old-")), path = join(dir, "old.sqlite"), old = new DatabaseSync(path), ch = newCharacter("รุ่นพี่");
  ch.coin = 4321;
  old.exec(`CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, ch TEXT NOT NULL, channel INTEGER NOT NULL DEFAULT 1, day TEXT NOT NULL DEFAULT '', day_coin INTEGER NOT NULL DEFAULT 0, coin INTEGER NOT NULL DEFAULT 0 CHECK(coin >= 0), created INTEGER NOT NULL, seen INTEGER NOT NULL) STRICT;
    CREATE TABLE identities(provider TEXT NOT NULL, subject TEXT NOT NULL, account TEXT NOT NULL REFERENCES accounts(id), PRIMARY KEY(provider, subject)) STRICT;`);
  old.prepare("INSERT INTO accounts(id,name,ch,coin,created,seen) VALUES(?,?,?,?,1,1)").run(ch.id, ch.name, JSON.stringify(ch), ch.coin);
  old.prepare("INSERT INTO identities VALUES('device','abc',?)").run(ch.id);
  old.close();
  for (let i = 0; i < 2; i++) {
    const db = new Db(path), user = db.findLogin("device", "abc")!;
    assert.deepEqual(db.characters(user), [ch.id]);
    assert.equal(JSON.parse(db.account(ch.id)!.ch).coin, 4321);
    assert.equal(db.totalCoin(), 4321);
    db.close();
  }
  rmSync(dir, { recursive: true, force: true });
});
