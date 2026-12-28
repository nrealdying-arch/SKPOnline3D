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
`;
export interface AccountRow { id: string; name: string; ch: string; channel: number; day: string; day_coin: number }
/** SQLite ในตัว Node: คำสั่งทำงานแบบ synchronous จึงรวมหลายตารางเป็น transaction เดียวได้ตรงไปตรงมา */
export class Db {
  readonly sql: DatabaseSync; private depth = 0; private st = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.sql = new DatabaseSync(path); this.sql.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;'); this.sql.exec(SCHEMA);
  }
  private q(s: string) { let p = this.st.get(s); if (!p) this.st.set(s, p = this.sql.prepare(s)); return p; }
  tx<T>(f: () => T): T {
    if (this.depth) return f(); this.sql.exec('BEGIN IMMEDIATE'); this.depth++;
    try { const r = f(); this.sql.exec('COMMIT'); return r; } catch (e) { this.sql.exec('ROLLBACK'); throw e; } finally { this.depth--; }
  }
  close() { this.sql.close(); }
  // ---------- บัญชี ----------
  findIdentity(provider: string, subject: string) { return (this.q('SELECT account FROM identities WHERE provider=? AND subject=?').get(provider, subject) as { account: string } | undefined)?.account; }
  nameTaken(name: string) { return !!this.q('SELECT 1 FROM accounts WHERE name=?').get(name); }
  idByName(name: string) { return (this.q('SELECT id FROM accounts WHERE name=?').get(name) as { id: string } | undefined)?.id; }
  createAccount(ch: Character, provider: string, subject: string) { const now = Date.now(); this.tx(() => { this.q('INSERT INTO accounts(id,name,ch,coin,created,seen) VALUES(?,?,?,?,?,?)').run(ch.id, ch.name, JSON.stringify(ch), ch.coin, now, now); this.q('INSERT INTO identities VALUES(?,?,?)').run(provider, subject, ch.id); }); }
  account(id: string) { return this.q('SELECT id,name,ch,channel,day,day_coin FROM accounts WHERE id=?').get(id) as AccountRow | undefined; }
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
  auditTail(limit: number) { return this.q('SELECT * FROM audit ORDER BY n DESC LIMIT ?').all(limit); }
  prune() { const now = Date.now(); this.q('DELETE FROM idem WHERE at<?').run(now - 7 * 864e5); this.q('DELETE FROM receipts WHERE at<?').run(now - 30 * 864e5); this.q('DELETE FROM audit WHERE at<?').run(now - 180 * 864e5); }
  // ---------- กิลด์ ----------
  guilds() { return this.q('SELECT id,name,notice,exp FROM guilds').all() as unknown as GuildRow[]; }
  members() { return this.q("SELECT m.account,m.guild,m.rank,a.name,json_extract(a.ch,'$.lv') AS lv FROM guild_members m JOIN accounts a ON a.id=m.account").all() as unknown as MemberRow[]; }
  createGuild(g: GuildRow) { this.q('INSERT INTO guilds(id,name) VALUES(?,?)').run(g.id, g.name); }
  saveGuild(g: GuildRow) { this.q('UPDATE guilds SET notice=?, exp=? WHERE id=?').run(g.notice, Math.floor(g.exp), g.id); }
  deleteGuild(id: string) { this.q('DELETE FROM guilds WHERE id=?').run(id); }
  setMember(account: string, guild: string, rank: Rank) { this.q('INSERT INTO guild_members VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET guild=excluded.guild, rank=excluded.rank').run(account, guild, rank); }
  removeMember(account: string) { this.q('DELETE FROM guild_members WHERE account=?').run(account); }
}
