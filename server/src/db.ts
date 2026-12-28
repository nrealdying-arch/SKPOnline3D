import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PurchaseReceipt } from '../../shared/marketplace.ts';
import type { Rank } from '../../shared/protocol/messages.ts';
import type { Listing } from '../../src/game/services/marketCore.ts';
import type { Character } from '../../src/game/types.ts';
export interface AuditRow { at: number; actor: string; action: string; itemUid?: string; itemId?: string; listing?: string; price?: number; fee?: number; ip?: string; session?: string; flag?: string; detail?: string }
export interface GuildRow { id: string; name: string; notice: string; exp: number }
export interface MemberRow { account: string; guild: string; rank: Rank; name: string; lv: number }
const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, ch TEXT NOT NULL, channel INTEGER NOT NULL DEFAULT 1, day TEXT NOT NULL DEFAULT '', day_coin INTEGER NOT NULL DEFAULT 0, coin INTEGER NOT NULL DEFAULT 0 CHECK(coin >= 0), created INTEGER NOT NULL, seen INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS identities(provider TEXT NOT NULL, subject TEXT NOT NULL, account TEXT NOT NULL REFERENCES accounts(id), PRIMARY KEY(provider, subject)) STRICT;
CREATE TABLE IF NOT EXISTS listings(id TEXT PRIMARY KEY, seller TEXT NOT NULL REFERENCES accounts(id), status TEXT NOT NULL, item_uid TEXT NOT NULL, price INTEGER NOT NULL CHECK(price > 0), data TEXT NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS listings_open ON listings(status);
CREATE UNIQUE INDEX IF NOT EXISTS listings_item ON listings(item_uid) WHERE status = 'ACTIVE';
CREATE TABLE IF NOT EXISTS receipts(buyer TEXT NOT NULL, key TEXT NOT NULL, listing TEXT NOT NULL, paid INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(buyer, key)) STRICT;
CREATE TABLE IF NOT EXISTS idem(account TEXT NOT NULL, key TEXT NOT NULL, op TEXT NOT NULL, result TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(account, key)) STRICT;
CREATE TABLE IF NOT EXISTS audit(n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, item_uid TEXT, item_id TEXT, listing TEXT, price INTEGER, fee INTEGER, ip TEXT, session TEXT, flag TEXT, detail TEXT) STRICT;
CREATE TABLE IF NOT EXISTS guilds(id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, notice TEXT NOT NULL DEFAULT '', exp INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE IF NOT EXISTS guild_members(account TEXT PRIMARY KEY REFERENCES accounts(id), guild TEXT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE, rank TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE, pass TEXT, created INTEGER NOT NULL, CHECK((email IS NULL) = (pass IS NULL))) STRICT;
CREATE TABLE IF NOT EXISTS logins(provider TEXT NOT NULL, subject TEXT NOT NULL, user TEXT NOT NULL REFERENCES users(id), PRIMARY KEY(provider, subject)) STRICT;
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), exp INTEGER NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS sessions_exp ON sessions(exp);
`;
/** ตาราง accounts หนึ่งแถว = หนึ่งตัวละคร (id = character_id ที่ปาร์ตี้ กิลด์ แชท และตลาดอ้างถึง) ส่วน users = เจ้าของ
 *  v1: บัญชี Guest เดิมที่มีตัวละครเดียวได้ user ของตัวเอง เครื่องเดิมจึงล็อกอินได้เหมือนเดิม */
const UPGRADE = [`
ALTER TABLE accounts ADD COLUMN owner TEXT REFERENCES users(id);
ALTER TABLE accounts ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
INSERT INTO users(id, created) SELECT 'u_' || id, created FROM accounts;
UPDATE accounts SET owner = 'u_' || id;
INSERT INTO logins(provider, subject, user) SELECT provider, subject, 'u_' || account FROM identities;
CREATE INDEX accounts_owner ON accounts(owner);
`, `
ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN reason TEXT NOT NULL DEFAULT '';
CREATE TABLE mail_tokens(hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL, email TEXT NOT NULL, exp INTEGER NOT NULL) STRICT;
CREATE INDEX mail_tokens_user ON mail_tokens(user, kind);
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE INDEX audit_actor ON audit(actor, n);
CREATE INDEX audit_item ON audit(item_uid, n) WHERE item_uid IS NOT NULL;
`];
export interface AccountRow { id: string; name: string; ch: string; channel: number; day: string; day_coin: number }
/** SQLite ในตัว Node: คำสั่งทำงานแบบ synchronous จึงรวมหลายตารางเป็น transaction เดียวได้ตรงไปตรงมา */
export class Db {
  readonly sql: DatabaseSync; private depth = 0; private st = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.sql = new DatabaseSync(path); this.sql.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;'); this.sql.exec(SCHEMA);
    this.tx(() => { const v = Number((this.sql.prepare('PRAGMA user_version').get() as { user_version: number }).user_version); for (let i = v; i < UPGRADE.length; i++) this.sql.exec(UPGRADE[i]); this.sql.exec('PRAGMA user_version=' + Math.max(v, UPGRADE.length)); });
  }
  private q(s: string) { let p = this.st.get(s); if (!p) this.st.set(s, p = this.sql.prepare(s)); return p; }
  tx<T>(f: () => T): T {
    if (this.depth) return f(); this.sql.exec('BEGIN IMMEDIATE'); this.depth++;
    try { const r = f(); this.sql.exec('COMMIT'); return r; } catch (e) { this.sql.exec('ROLLBACK'); throw e; } finally { this.depth--; }
  }
  close() { this.sql.close(); }
  // ---------- บัญชี ----------
  createUser(id: string, email: string | null, pass: string | null, device: string | null) { this.tx(() => { this.q('INSERT INTO users(id,email,pass,created) VALUES(?,?,?,?)').run(id, email, pass, Date.now()); if (device) this.q("INSERT INTO logins VALUES('device',?,?)").run(device, id); }); }
  /** Guest กลายเป็นบัญชีอีเมล รหัสของเครื่องใช้เข้าไม่ได้อีก */
  upgradeUser(id: string, email: string, pass: string) { this.tx(() => { this.q('UPDATE users SET email=?, pass=? WHERE id=?').run(email, pass, id); this.dropLogins(id); this.dropUserSessions(id); }); }
  userByEmail(email: string) { return this.q('SELECT id,pass,verified FROM users WHERE email=?').get(email) as { id: string; pass: string; verified: number } | undefined; }
  user(id: string) { return this.q('SELECT id,email,verified,suspended,reason FROM users WHERE id=?').get(id) as { id: string; email: string | null; verified: number; suspended: number; reason: string } | undefined; }
  setVerified(id: string) { this.q('UPDATE users SET verified=? WHERE id=? AND verified=0').run(Date.now(), id); }
  setPass(id: string, pass: string) { this.q('UPDATE users SET pass=? WHERE id=?').run(pass, id); }
  /** until = เวลาสิ้นสุดการระงับ (0 = ไม่ระงับ) */
  setSuspended(id: string, until: number, reason: string) { this.q('UPDATE users SET suspended=?, reason=? WHERE id=?').run(until, reason, id); }
  /** ลิงก์ในอีเมล: เก็บเฉพาะ hash ขอใหม่แล้วลิงก์เก่าใช้ไม่ได้ และใช้ได้ครั้งเดียว */
  addMailToken(hash: string, user: string, kind: string, email: string, exp: number) { this.tx(() => { this.dropMailTokens(user, kind); this.q('INSERT INTO mail_tokens VALUES(?,?,?,?,?)').run(hash, user, kind, email, exp); }); }
  mailToken(hash: string, kind: string) { return this.q('SELECT user,email FROM mail_tokens WHERE hash=? AND kind=? AND exp>?').get(hash, kind, Date.now()) as { user: string; email: string } | undefined; }
  dropMailTokens(user: string, kind: string) { this.q('DELETE FROM mail_tokens WHERE user=? AND kind=?').run(user, kind); }
  setting(key: string) { return (this.q('SELECT value FROM settings WHERE key=?').get(key) as { value: string } | undefined)?.value; }
  setSetting(key: string, value: string) { this.q('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value); }
  findLogin(provider: string, subject: string) { return (this.q('SELECT user FROM logins WHERE provider=? AND subject=?').get(provider, subject) as { user: string } | undefined)?.user; }
  dropLogins(user: string) { this.q('DELETE FROM logins WHERE user=?').run(user); }
  addSession(hash: string, user: string, exp: number) { this.q('DELETE FROM sessions WHERE exp<?').run(Date.now()); this.q('INSERT INTO sessions VALUES(?,?,?)').run(hash, user, exp); }
  session(hash: string) { return this.q('SELECT s.user, s.exp, u.email, u.verified, u.suspended FROM sessions s JOIN users u ON u.id=s.user WHERE s.hash=?').get(hash) as { user: string; exp: number; email: string | null; verified: number; suspended: number } | undefined; }
  dropSession(hash: string) { this.q('DELETE FROM sessions WHERE hash=?').run(hash); }
  dropUserSessions(user: string) { this.q('DELETE FROM sessions WHERE user=?').run(user); }
  // ---------- ตัวละคร ----------
  characters(user: string) { return (this.q('SELECT id FROM accounts WHERE owner=? AND deleted=0 ORDER BY created, rowid').all(user) as { id: string }[]).map(r => r.id); }
  owner(id: string) { return (this.q('SELECT owner FROM accounts WHERE id=? AND deleted=0').get(id) as { owner: string } | undefined)?.owner; }
  moveCharacters(from: string, to: string) { this.q('UPDATE accounts SET owner=? WHERE owner=? AND deleted=0').run(to, from); }
  /** ลบแบบเก็บแถวไว้ (ผู้ดูแลกู้ได้ และประวัติตลาดยังอ้างถึงได้) แล้วคืนชื่อให้คนอื่นใช้ */
  deleteCharacter(id: string) { this.q("UPDATE accounts SET deleted=?, name='~'||id WHERE id=?").run(Date.now(), id); }
  nameTaken(name: string) { return !!this.q('SELECT 1 FROM accounts WHERE name=?').get(name); }
  idByName(name: string) { return (this.q('SELECT id FROM accounts WHERE name=?').get(name) as { id: string } | undefined)?.id; }
  createCharacter(ch: Character, owner: string) { const now = Date.now(); this.q('INSERT INTO accounts(id,name,ch,coin,created,seen,owner) VALUES(?,?,?,?,?,?,?)').run(ch.id, ch.name, JSON.stringify(ch), ch.coin, now, now, owner); }
  account(id: string) { return this.q('SELECT id,name,ch,channel,day,day_coin FROM accounts WHERE id=? AND deleted=0').get(id) as AccountRow | undefined; }
  saveAccount(ch: Character, channel: number, day: string, dayCoin: number) { this.q('UPDATE accounts SET ch=?, coin=?, channel=?, day=?, day_coin=?, seen=? WHERE id=?').run(JSON.stringify(ch), ch.coin, channel, day, Math.floor(dayCoin), Date.now(), ch.id); }
  totalCoin() { return Number((this.q('SELECT COALESCE(SUM(coin),0) AS n FROM accounts').get() as { n: number }).n); }
  // ---------- ตลาด ----------
  saveListing(l: Listing) { this.q('INSERT INTO listings(id,seller,status,item_uid,price,data) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status, data=excluded.data').run(l.id, l.sellerId, l.status, l.item.uid, l.price, JSON.stringify(l)); }
  openListings() { return (this.q("SELECT data FROM listings WHERE status IN ('ACTIVE','SOLD')").all() as { data: string }[]).map(r => JSON.parse(r.data) as Listing); }
  saveReceipt(r: PurchaseReceipt) { this.q('INSERT INTO receipts VALUES(?,?,?,?,?)').run(r.buyerId, r.idempotencyKey, r.listingId, r.paidAmount, Date.now()); }
  recentReceipts(ms: number): PurchaseReceipt[] { return (this.q('SELECT * FROM receipts WHERE at>?').all(Date.now() - ms) as { buyer: string; key: string; listing: string; paid: number }[]).map(r => ({ idempotencyKey: r.key, listingId: r.listing, buyerId: r.buyer, status: 'COMMITTED', replayed: false, paidAmount: r.paid })); }
  idem(account: string, key: string) { return this.q('SELECT op,result FROM idem WHERE account=? AND key=?').get(account, key) as { op: string; result: string } | undefined; }
  saveIdem(account: string, key: string, op: string, result: string) { this.q('INSERT INTO idem VALUES(?,?,?,?,?)').run(account, key, op, result, Date.now()); }
  audit(a: AuditRow) { this.q('INSERT INTO audit(at,actor,action,item_uid,item_id,listing,price,fee,ip,session,flag,detail) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(a.at, a.actor, a.action, a.itemUid ?? null, a.itemId ?? null, a.listing ?? null, a.price ?? null, a.fee ?? null, a.ip ?? null, a.session ?? null, a.flag ?? null, a.detail ?? null); }
  auditTail(limit: number, f: { actor?: string; action?: string; item?: string } = {}) { return this.q('SELECT * FROM audit WHERE (?1 IS NULL OR actor=?1) AND (?2 IS NULL OR action=?2) AND (?3 IS NULL OR item_uid=?3) ORDER BY n DESC LIMIT ?4').all(f.actor || null, f.action || null, f.item || null, limit); }
  prune() { const now = Date.now(); this.q('DELETE FROM sessions WHERE exp<?').run(now); this.q('DELETE FROM mail_tokens WHERE exp<?').run(now); this.q('DELETE FROM idem WHERE at<?').run(now - 7 * 864e5); this.q('DELETE FROM receipts WHERE at<?').run(now - 30 * 864e5); this.q('DELETE FROM audit WHERE at<?').run(now - 180 * 864e5); }
  // ---------- กิลด์ ----------
  guilds() { return this.q('SELECT id,name,notice,exp FROM guilds').all() as unknown as GuildRow[]; }
  members() { return this.q("SELECT m.account,m.guild,m.rank,a.name,json_extract(a.ch,'$.lv') AS lv FROM guild_members m JOIN accounts a ON a.id=m.account").all() as unknown as MemberRow[]; }
  createGuild(g: GuildRow) { this.q('INSERT INTO guilds(id,name) VALUES(?,?)').run(g.id, g.name); }
  saveGuild(g: GuildRow) { this.q('UPDATE guilds SET notice=?, exp=? WHERE id=?').run(g.notice, Math.floor(g.exp), g.id); }
  deleteGuild(id: string) { this.q('DELETE FROM guilds WHERE id=?').run(id); }
  setMember(account: string, guild: string, rank: Rank) { this.q('INSERT INTO guild_members VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET guild=excluded.guild, rank=excluded.rank').run(account, guild, rank); }
  removeMember(account: string) { this.q('DELETE FROM guild_members WHERE account=?').run(account); }
}
