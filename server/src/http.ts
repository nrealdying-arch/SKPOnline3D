import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SLOTS_MAX } from '../../shared/protocol/account.ts';
import { clean } from '../../shared/protocol/chat.ts';
import type { MarketQuery, SortKey } from '../../src/game/services/marketCore.ts';
import type { Result } from '../../src/game/types.ts';
import type { Accounts } from './accounts.ts';
import { AuthError, FOREVER, hash, type Users } from './auth.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import type { MarketService } from './marketplace/marketService.ts';
const STATUS: Record<string, number> = { already_sold: 409, equipped: 409, locked: 409, pending: 409, held: 409, own_listing: 409, bag_full: 409, no_coin: 402, maintenance: 503, not_found: 404, auth: 401, bad_login: 401, login_locked: 429, email_taken: 409, name_taken: 409, slots_full: 409, in_game: 409, has_listings: 409, leader_leave: 409, no_guest: 404, suspended: 403, mail_off: 503, mail_wait: 429, rate_limited: 429, key_reused: 422, busy: 503 };
class HttpError extends Error { err: string; constructor(err: string) { super(err); this.err = err; } }
async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let n = 0; const a: Buffer[] = []; for await (const c of req) { n += (c as Buffer).length; if (n > 4096) throw new HttpError('bad_input'); a.push(c as Buffer); }
  try { const v = JSON.parse(Buffer.concat(a).toString() || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* ด้านล่าง */ } throw new HttpError('bad_input');
}
export interface HttpDeps { cfg: Config; acc: Accounts; users: Users; db: Db; /** เหตุที่ยังลบตัวละครไม่ได้ */ removable: (id: string) => string | null; removed: (id: string) => void; market: MarketService; ipOf: (r: IncomingMessage) => string; originOk: (o?: string) => boolean; status: () => object }
export function createHandler(d: HttpDeps) {
  const logins = new Map<string, { n: number; at: number }>();
  const route = async (req: IncomingMessage, url: URL): Promise<Result | object> => {
    const p = url.pathname, m = req.method, ip = d.ipOf(req);
    if (m === 'GET' && p === '/healthz') return { ok: true }; if (m === 'GET' && p === '/api/status') return { ok: true, ...d.status() };
    const bearer = String(req.headers.authorization ?? '').replace(/^Bearer /, '');
    if (m === 'POST' && (p === '/api/auth/login' || p === '/api/auth/register' || p === '/api/auth/link' || p === '/api/auth/forgot' || p === '/api/auth/reset' || p === '/api/auth/verify' || p === '/api/auth/verify/send')) {
      const now = Date.now(), q = logins.get(ip); if (logins.size > 5000) for (const [k, v] of logins) if (now - v.at > 60_000) logins.delete(k); if (!q || now - q.at > 60_000) logins.set(ip, { n: 1, at: now }); else if (++q.n > d.cfg.loginsPerMin) throw new HttpError('rate_limited');
      const b = await body(req), keep = b.keep === true;
      if (p === '/api/auth/forgot') { d.users.forgot(b.email, ip); return { ok: true }; } if (p === '/api/auth/verify') return { ok: true, email: d.users.verify(b.token, ip) };
      if (p === '/api/auth/reset') { const r = await d.users.reset(b.token, b.password, ip); d.acc.revoke(r.id); return { ok: true, email: r.email }; }
      if (p === '/api/auth/verify/send') { const u = d.users.session(bearer); if (!u) throw new HttpError('auth'); d.users.sendVerify(u, ip); return { ok: true }; }
      if (p === '/api/auth/link') { const u = d.users.session(bearer); if (!u) throw new HttpError('auth'); const r = d.users.link(u, b.device, SLOTS_MAX, ip); d.acc.revoke(r.from); return { ok: true, moved: r.moved }; }
      if (p === '/api/auth/register') { const r = await d.users.register(b.email, b.password, b.device, keep, ip); d.acc.revoke(r.id); return { ok: true, token: r.token, email: r.email }; }
      if (b.provider === 'device') return { ok: true, ...await d.users.guest(b.credential, ip) }; const r = await d.users.login(b.email, b.password, b.device, keep, ip); return { ok: true, token: r.token, email: r.email, guest: r.guest };
    }
    if (p === '/api/auth/logout' && m === 'POST') { const u = d.users.session(bearer); if (u) { d.users.logout(bearer); d.acc.revoke(u.id); } return { ok: true }; }
    if (p === '/api/auth/logout-all' && m === 'POST') { const u = d.users.session(bearer); if (!u) throw new HttpError('auth'); d.users.logoutAll(u.id, ip); d.acc.revoke(u.id); return { ok: true }; }
    if (p === '/api/characters' || p.startsWith('/api/characters/')) {
      const u = d.users.session(bearer); if (!u) throw new HttpError('auth'); if (p === '/api/characters' && m === 'GET') return { ok: true, email: u.email, verified: u.verified, mail: !!d.users.mailer, slots: SLOTS_MAX, rows: d.acc.list(u.id) }; if (m !== 'POST') throw new HttpError('not_found');
      const b = await body(req), log = (action: string, id: string) => d.db.audit({ at: Date.now(), actor: id, action, ip, detail: u.id }); if (p === '/api/characters') { const r = d.acc.create(u.id, b); if (r.ok) log('CHAR_CREATE', String(r.id)); return r; }
      const op = p.match(/^\/api\/characters\/([\w-]{1,40})\/(play|delete)$/); if (!op || !d.acc.owns(u.id, op[1])) throw new HttpError('not_found'); const id = op[1];   // ตัวละครของคนอื่นตอบเหมือนไม่มีอยู่
      if (op[2] === 'play') return { ok: true, token: d.acc.play(u.id, id) };
      if (b.name !== d.acc.get(id)!.ch.name) throw new HttpError('bad_input'); const why = d.removable(id); if (why) throw new HttpError(why); d.db.tx(() => { d.removed(id); d.db.deleteCharacter(id); }); d.acc.revoke(u.id, id); d.acc.forget(id); log('CHAR_DELETE', id); return { ok: true };
    }
    if (p.startsWith('/admin/')) {
      const t = bearer; if (!d.cfg.adminToken || !timingSafeEqual(Buffer.from(hash(t)), Buffer.from(hash(d.cfg.adminToken)))) throw new HttpError('not_found');
      if (m === 'POST' && p === '/admin/market') { const b = await body(req); if (b.mode !== 'open' && b.mode !== 'readonly' && b.mode !== 'closed') throw new HttpError('bad_input'); d.market.setMode(b.mode); d.db.audit({ at: Date.now(), actor: 'admin', action: 'MARKET_MODE', ip, detail: b.mode }); return { ok: true, mode: b.mode }; }
      if (m === 'POST' && (p === '/admin/suspend' || p === '/admin/unsuspend')) {   // ระบุด้วยชื่อตัวละครหรือรหัสผู้ใช้ มีผลกับทุกตัวละครของเจ้าของ
        const b = await body(req), ch = typeof b.character === 'string' ? d.db.idByName(b.character.trim()) : undefined, id = typeof b.user === 'string' ? b.user : ch && d.db.owner(ch), u = id ? d.db.user(id) : undefined; if (!u) throw new HttpError('not_found'); const on = p === '/admin/suspend', hours = b.hours === undefined ? 0 : Number(b.hours), reason = clean(String(b.reason ?? ''), 200);
        if (on && (!Number.isFinite(hours) || hours < 0 || hours > 24 * 3650 || !reason)) throw new HttpError('bad_input'); const until = !on ? 0 : hours ? Date.now() + hours * 3600e3 : FOREVER; d.db.tx(() => { d.db.setSuspended(u.id, until, on ? reason : ''); if (on) d.db.dropUserSessions(u.id); d.db.audit({ at: Date.now(), actor: 'admin', action: on ? 'SUSPEND' : 'UNSUSPEND', ip, detail: `${u.id} ${on ? (hours ? hours + 'h' : 'permanent') + ' ' + reason : ''}`.trim() }); }); if (on) d.acc.revoke(u.id, undefined, 'suspended'); return { ok: true, user: u.id, until };
      }
      if (m === 'GET' && p === '/admin/audit') { const g = url.searchParams; return { ok: true, rows: d.db.auditTail(Math.min(500, Math.max(1, Number(g.get('limit')) || 100)), { actor: g.get('actor') ?? '', action: g.get('action') ?? '', item: g.get('item') ?? '' }) }; } throw new HttpError('not_found');
    }
    if (!p.startsWith('/api/market')) throw new HttpError('not_found');
    const s = d.acc.session(bearer); if (!s) throw new HttpError('auth'); d.acc.touch(s); const a = { id: s.account, ip, session: s.key };
    if (m === 'GET') {
      const g = url.searchParams, one = p.match(/^\/api\/market\/receipts\/([\w-]{8,100})$/);
      if (one) { const r = d.market.ledger.getReceipt(a.id, one[1]); return { ok: true, status: r?.status === 'COMMITTED' ? 'COMMITTED' : 'FAILED', listing: r?.listingId }; }
      if (p === '/api/market') { const q: MarketQuery = { text: (g.get('text') ?? '').slice(0, 40), type: g.get('type') ?? undefined, cls: g.get('cls') ?? undefined, tier: Number(g.get('tier')) || undefined, sort: (g.get('sort') ?? 'new') as SortKey, page: Number(g.get('page')) || 0 }; return { ok: true, ...d.market.search(q), mode: d.market.mode }; }
      if (p === '/api/market/mine') return { ok: true, rows: d.market.mine(a.id), fee: d.market.feeRate(a.id) }; throw new HttpError('not_found');
    }
    if (m !== 'POST') throw new HttpError('not_found'); const key = String(req.headers['idempotency-key'] ?? ''); if (!/^[\w-]{8,100}$/.test(key)) throw new HttpError('bad_input');
    if (p === '/api/market/listings') { const b = await body(req); if (typeof b.uid !== 'string' || !Number.isInteger(b.qty) || typeof b.price !== 'number') throw new HttpError('bad_input'); return d.market.sell(a, b.uid, b.qty as number, b.price, key); }
    if (p === '/api/market/claim') return d.market.claim(a, key); const op = p.match(/^\/api\/market\/listings\/([\w-]{1,64})\/(buy|cancel)$/); if (!op) throw new HttpError('not_found'); return op[2] === 'buy' ? d.market.buy(a, op[1], key) : d.market.cancel(a, op[1], key);
  };
  return async (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin; res.setHeader('Vary', 'Origin'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); if (origin && d.originOk(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type,idempotency-key'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST'); res.setHeader('Access-Control-Max-Age', '600'); }
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); } let out: { ok?: boolean; err?: string; code?: string; wait?: number };
    try { if (origin && !d.originOk(origin)) throw new HttpError('auth'); out = await route(req, new URL(req.url ?? '/', 'http://x')) as typeof out; }
    catch (e) { const code = (e as { code?: string }).code; const err = e instanceof HttpError || e instanceof AuthError ? e.err : code === 'RATE_LIMITED' ? 'rate_limited' : code === 'IDEMPOTENCY_KEY_REUSED' ? 'key_reused' : code === 'LOCK_TIMEOUT' ? 'busy' : 'server'; if (err === 'server') console.error(e); out = { ok: false, err, ...(e instanceof AuthError && e.wait ? { wait: e.wait } : {}) }; }
    if (out.ok === false) { res.statusCode = out.err === 'server' ? 500 : STATUS[out.err!] ?? 400; out.code = out.err!.toUpperCase(); } res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(out));
  };
}
