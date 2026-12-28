import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { MarketQuery, SortKey } from '../../src/game/services/marketCore.ts';
import type { Result } from '../../src/game/types.ts';
import { hash, type Accounts } from './accounts.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import type { MarketService } from './marketplace/marketService.ts';
const STATUS: Record<string, number> = { already_sold: 409, equipped: 409, locked: 409, pending: 409, held: 409, own_listing: 409, bag_full: 409, no_coin: 402, maintenance: 503, not_found: 404, auth: 401, rate_limited: 429, key_reused: 422, busy: 503 };
class HttpError extends Error { err: string; constructor(err: string) { super(err); this.err = err; } }
async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let n = 0; const a: Buffer[] = []; for await (const c of req) { n += (c as Buffer).length; if (n > 4096) throw new HttpError('bad_input'); a.push(c as Buffer); }
  try { const v = JSON.parse(Buffer.concat(a).toString() || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch { /* ด้านล่าง */ } throw new HttpError('bad_input');
}
export interface HttpDeps { cfg: Config; acc: Accounts; db: Db; market: MarketService; ipOf: (r: IncomingMessage) => string; originOk: (o?: string) => boolean; status: () => object }
export function createHandler(d: HttpDeps) {
  const logins = new Map<string, { n: number; at: number }>();
  const route = async (req: IncomingMessage, url: URL): Promise<Result | object> => {
    const p = url.pathname, m = req.method, ip = d.ipOf(req);
    if (m === 'GET' && p === '/healthz') return { ok: true }; if (m === 'GET' && p === '/api/status') return { ok: true, ...d.status() };
    if (m === 'POST' && p === '/api/auth/login') {
      const now = Date.now(), q = logins.get(ip); if (logins.size > 5000) for (const [k, v] of logins) if (now - v.at > 60_000) logins.delete(k); if (!q || now - q.at > 60_000) logins.set(ip, { n: 1, at: now }); else if (++q.n > d.cfg.loginsPerMin) throw new HttpError('rate_limited');
      const b = await body(req); if (typeof b.provider !== 'string' || typeof b.credential !== 'string' || (b.name !== undefined && typeof b.name !== 'string')) throw new HttpError('bad_input'); const r = await d.acc.login(b.provider, b.credential, String(b.name ?? '').slice(0, 60)); return r.ok ? { ok: true, token: r.token, name: r.account.ch.name, created: r.created } : r;
    }
    if (p.startsWith('/admin/')) {
      const t = String(req.headers.authorization ?? '').replace(/^Bearer /, ''); if (!d.cfg.adminToken || !timingSafeEqual(Buffer.from(hash(t)), Buffer.from(hash(d.cfg.adminToken)))) throw new HttpError('not_found');
      if (m === 'POST' && p === '/admin/market') { const b = await body(req); if (b.mode !== 'open' && b.mode !== 'readonly' && b.mode !== 'closed') throw new HttpError('bad_input'); d.market.mode = b.mode; d.db.audit({ at: Date.now(), actor: 'admin', action: 'MARKET_MODE', ip, detail: b.mode }); return { ok: true, mode: b.mode }; }
      if (m === 'GET' && p === '/admin/audit') return { ok: true, rows: d.db.auditTail(Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100))) }; throw new HttpError('not_found');
    }
    if (!p.startsWith('/api/market')) throw new HttpError('not_found');
    const s = d.acc.session(String(req.headers.authorization ?? '').replace(/^Bearer /, '')); if (!s) throw new HttpError('auth'); const a = { id: s.account, ip, session: s.key };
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
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); } let out: { ok?: boolean; err?: string; code?: string };
    try { if (origin && !d.originOk(origin)) throw new HttpError('auth'); out = await route(req, new URL(req.url ?? '/', 'http://x')) as typeof out; }
    catch (e) { const code = (e as { code?: string }).code; const err = e instanceof HttpError ? e.err : code === 'RATE_LIMITED' ? 'rate_limited' : code === 'IDEMPOTENCY_KEY_REUSED' ? 'key_reused' : code === 'LOCK_TIMEOUT' ? 'busy' : 'server'; if (err === 'server') console.error(e); out = { ok: false, err }; }
    if (out.ok === false) { res.statusCode = out.err === 'server' ? 500 : STATUS[out.err!] ?? 400; out.code = out.err!.toUpperCase(); } res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(out));
  };
}
