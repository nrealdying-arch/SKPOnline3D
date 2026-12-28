import { API_URL } from '../network/auth.ts';
import type { NetSession } from '../network/netSession.ts';
import type { Result } from '../types.ts';
import { FEE, type Listing, type MarketPage, type MarketQuery, type MarketplaceService } from './marketCore.ts';
/** ตลาดบนเซิร์ฟเวอร์: คำสั่งที่ขยับเงินส่งซ้ำด้วย key เดิมเมื่อเน็ตหลุด จึงไม่ถูกหักเงินซ้ำ */
export class NetworkMarketplace implements MarketplaceService {
  readonly online = true; private s: NetSession;
  constructor(s: NetSession) { this.s = s; }
  feeRate() { return FEE * (1 - this.s.me.d.feeCut); }
  private async call<T>(method: string, path: string, body?: unknown, key?: string): Promise<T> { const r = await fetch(API_URL + path, { method, headers: { authorization: 'Bearer ' + this.s.auth.token, ...(key ? { 'idempotency-key': key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(8000) }); return await r.json() as T; }
  private async op(path: string, key: string, body?: unknown): Promise<Result> {
    for (let i = 0; ; i++) try { const changed = new Promise<void>(ok => { const old = this.s.onSelf; const done = () => { clearTimeout(t); if (this.s.onSelf === hook) this.s.onSelf = old; ok(); }, hook = () => { old(); done(); }, t = setTimeout(done, 400); this.s.onSelf = hook; }); const r = await this.call<Result>('POST', path, body, key); if (r.ok) await changed; return r; } catch { if (i >= 3) return { ok: false, err: 'unsure' }; await new Promise(r => setTimeout(r, 700 * (i + 1))); }
  }
  async search(q: MarketQuery) { const p = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v)); const r = await this.call<MarketPage & { ok: boolean }>('GET', '/api/market?' + p); if (!r.ok) throw new Error('market'); return r; }
  async mine() { const r = await this.call<{ ok: boolean; rows: Listing[] }>('GET', '/api/market/mine'); if (!r.ok) throw new Error('market'); return r.rows; }
  sell(uid: string, qty: number, price: number, key: string) { return this.op('/api/market/listings', key, { uid, qty, price }); }
  buy(id: string, key: string) { return this.op(`/api/market/listings/${id}/buy`, key); }
  cancel(id: string, key: string) { return this.op(`/api/market/listings/${id}/cancel`, key); }
  claim(key: string) { return this.op('/api/market/claim', key); }
}
