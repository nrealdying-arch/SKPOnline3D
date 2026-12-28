import { ITEMS } from '../data/index.ts';
import { local } from '../core/store.ts';
import { MARKET_KEY as KEY, commitTrade, ownsTab } from '../systems/storage.ts';
import { INV_MAX, addItem, fairValue, makeGear, makeItem, newUid, stackable, takeItem } from '../systems/inventory.ts';
import type { Character, Item, Result } from '../types.ts';
import { FEE, MAX_LISTINGS, MAX_PRICE, feeOf, queryListings, type Listing, type MarketQuery, type MarketplaceService } from './marketCore.ts';
export * from './marketCore.ts';
/** NPC ใช้เงินซื้อของผู้เล่นได้จำกัดต่อชั่วโมง กันเงินเฟ้อจากตลาดจำลอง */
const BUDGET_HR = 30_000, BUDGET_MAX = 300_000;
type Kv = { getItem(k: string): string | null; setItem(k: string, v: string): unknown; removeItem?(k: string): void };
interface Store { v: 1; listings: Listing[]; tick: number; budget: number; done: Record<string, Result> }
const NAMES = ['พี่มอส ม.6', 'น้องพลอย', 'กัปตันบอล', 'เด็กแล็บ', 'MintSKP', 'ครัวป้านก', 'Beam_4/5', 'ห้องดนตรี', 'NongTech', 'เจ๊สหกรณ์'];
export const clearMarket = () => local.removeItem(KEY);
/** ตลาดจำลองในเครื่อง: NPC ตั้งขายของ และทยอยมาซื้อของผู้เล่นเมื่อราคาสมเหตุสมผล */
export class LocalMarketplace implements MarketplaceService {
  readonly online = false; private s: Store; private ch: Character; private fee: () => number; private save: () => void; private rng: () => number; private now: () => number; private kv: Kv;
  constructor(ch: Character, fee: () => number, save: () => void, o: { rng?: () => number; now?: () => number; kv?: Kv } = {}) {
    this.ch = ch; this.fee = fee; this.save = save; this.rng = o.rng ?? Math.random; this.now = o.now ?? Date.now; this.kv = o.kv ?? local;
    let s: Store | null = null; try { s = JSON.parse(this.kv.getItem(KEY) ?? 'null'); } catch { /* เริ่มใหม่ */ }
    this.s = s && s.v === 1 && Array.isArray(s.listings) ? s : { v: 1, listings: [], tick: this.now(), budget: BUDGET_HR, done: {} };
    const mine = new Set([...ch.inv, ...ch.storage, ...Object.values(ch.equip)].map(i => i?.uid)); this.s.listings = this.s.listings.filter(l => ITEMS[l.item?.id] && !(l.sellerId === ch.id && l.status === 'ACTIVE' && mine.has(l.item.uid))); this.life();   // ของที่อยู่กับตัวแล้วต้องไม่อยู่ในตลาดซ้ำ
  }
  feeRate() { return FEE * (1 - this.fee()); }
  /** ของจากผู้เล่นคนอื่น (NPC) + โอกาสที่ของเราจะขายออกตามเวลาที่ผ่านไป */
  private life() {
    const now = this.now(), min = Math.min(240, Math.max(0, (now - this.s.tick) / 60000)); this.s.tick = now; this.s.budget = Math.min(BUDGET_MAX, this.s.budget + min / 60 * BUDGET_HR); const L = this.s.listings;
    for (const l of L) if (l.status === 'ACTIVE' && l.sellerId === this.ch.id) { const r = l.price / Math.max(1, fairValue(l.item) * l.item.qty), p = r <= 0.95 ? 0.4 : r <= 1 ? 0.08 : 0; if (l.price <= this.s.budget && this.rng() < 1 - (1 - p) ** min) { this.s.budget -= l.price; this.sold(l); } }
    this.s.listings = L.filter(l => l.sellerId === this.ch.id ? l.status !== 'CANCELLED' : l.status === 'ACTIVE' && now - l.at < 3 * 3600e3);
    while (this.s.listings.filter(l => l.sellerId !== this.ch.id).length < 60) this.s.listings.push(this.npc(now - this.rng() * 2 * 3600e3)); this.persist();
  }
  private npc(at: number): Listing {
    const r = this.rng(), ids = Object.keys(ITEMS), pick = (t: string) => { const q = ids.filter(k => ITEMS[k].type === t && k !== 'protect_ticket'); return q[Math.floor(this.rng() * q.length)]; }; let item: Item;
    if (r < 0.75) { const t = this.rng(); item = makeGear(pick('equip'), t < 0.4 ? 1 : t < 0.7 ? 2 : t < 0.88 ? 3 : t < 0.97 ? 4 : 5, this.rng); item.refine = Math.floor(this.rng() ** 3 * 7); } else item = r < 0.78 ? makeItem('protect_ticket') : makeItem(pick(r < 0.93 ? 'mat' : 'use'), 5 + Math.floor(this.rng() * 30));
    return { id: newUid(), sellerId: 'npc' + Math.floor(this.rng() * NAMES.length), sellerName: NAMES[Math.floor(this.rng() * NAMES.length)], item, price: Math.max(1, Math.round(fairValue(item) * item.qty * (1.02 + this.rng() * 0.8))), at, status: 'ACTIVE' };
  }
  private sold(l: Listing) { l.status = 'SOLD'; l.fee = feeOf(l.price, this.feeRate()); }
  private persist() { if (this.kv === local && !ownsTab()) return; this.kv.setItem(KEY, JSON.stringify(this.s)); }
  /** ทำงานครั้งเดียวต่อ key แล้วบันทึกตลาดกับตัวละครต่อเนื่องกันทันที */
  private once(key: string, f: () => Result): Result { const old = this.s.done[key]; if (old) return old; if (this.kv === local && !ownsTab()) return { ok: false, err: 'other_tab' }; const r = f(); if (r.ok) { this.s.done[key] = r; const ks = Object.keys(this.s.done); if (ks.length > 200) delete this.s.done[ks[0]]; if (this.kv === local) commitTrade(this.ch, JSON.stringify(this.s)); else this.persist(); this.save(); } return r; }
  async search(q: MarketQuery) { this.life(); return queryListings(this.s.listings.filter(l => l.sellerId !== this.ch.id), q); }
  async mine() { this.life(); return this.s.listings.filter(l => l.sellerId === this.ch.id).sort((a, b) => b.at - a.at); }
  async sell(uid: string, qty: number, price: number, key: string) {
    return this.once(key, () => {
      if (!Number.isInteger(price) || price < 1 || price > MAX_PRICE) return { ok: false, err: 'bad_price' }; if (this.s.listings.filter(l => l.sellerId === this.ch.id).length >= MAX_LISTINGS) return { ok: false, err: 'too_many' };
      if (Object.values(this.ch.equip).some(e => e?.uid === uid)) return { ok: false, err: 'equipped' }; if (this.ch.inv.find(i => i.uid === uid)?.lock) return { ok: false, err: 'locked' };
      const item = takeItem(this.ch.inv, uid, qty); if (!item) return { ok: false, err: 'no_item' }; const l: Listing = { id: newUid(), sellerId: this.ch.id, sellerName: this.ch.name, item, price, at: this.now(), status: 'ACTIVE' }; this.s.listings.push(l); return { ok: true, id: l.id };
    });
  }
  private room(it: Item) { return this.ch.inv.length < INV_MAX || (stackable(it.id) && this.ch.inv.some(q => q.id === it.id)); }
  async buy(id: string, key: string) {
    return this.once(key, () => { const l = this.s.listings.find(q => q.id === id); if (!l || l.status !== 'ACTIVE') return { ok: false, err: 'already_sold' }; if (l.sellerId === this.ch.id) return { ok: false, err: 'own_listing' }; if (this.ch.coin < l.price) return { ok: false, err: 'no_coin' }; if (!this.room(l.item) || !addItem(this.ch.inv, { ...l.item })) return { ok: false, err: 'bag_full' }; this.ch.coin -= l.price; l.status = 'SOLD'; return { ok: true }; });
  }
  async cancel(id: string, key: string) {
    return this.once(key, () => { const l = this.s.listings.find(q => q.id === id && q.sellerId === this.ch.id); if (!l || l.status !== 'ACTIVE') return { ok: false, err: 'already_sold' }; if (!this.room(l.item) || !addItem(this.ch.inv, l.item)) return { ok: false, err: 'bag_full' }; l.status = 'CANCELLED'; return { ok: true }; });
  }
  async claim(key: string) {
    return this.once(key, () => { const L = this.s.listings.filter(l => l.sellerId === this.ch.id && l.status === 'SOLD'); if (!L.length) return { ok: false, err: 'nothing' }; const net = L.reduce((n, l) => n + l.price - (l.fee ?? 0), 0); this.ch.coin += net; this.s.listings = this.s.listings.filter(l => !L.includes(l)); return { ok: true, coin: net }; });
  }
}
