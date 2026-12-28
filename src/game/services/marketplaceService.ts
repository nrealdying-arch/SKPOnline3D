import { ITEMS } from '../data/index.ts';
import { INV_MAX, addItem, fairValue, makeGear, makeItem, newUid, stackable, takeItem } from '../systems/inventory.ts';
import { gearStat } from '../systems/stats.ts';
import { STAT_KEYS, type Character, type Item, type Result, type StatKey } from '../types.ts';
export type ListingStatus = 'ACTIVE' | 'SOLD' | 'CANCELLED';
export interface Listing { id: string; sellerId: string; sellerName: string; item: Item; price: number; at: number; status: ListingStatus; fee?: number; flag?: string }
export type SortKey = 'new' | 'price' | '-price' | 'power' | StatKey;
export interface MarketQuery { text?: string; type?: string; cls?: string; tier?: number; sort?: SortKey; page?: number }
export interface MarketPage { rows: Listing[]; total: number; page: number; pages: number }
export const PAGE = 20, FEE = 0.05, MAX_LISTINGS = 20, MAX_PRICE = 50_000_000;
/** สัญญาเดียวที่ UI รู้จัก: เฟส 2 = LocalMarketplace, เฟส 3 = ตัวที่คุยกับเซิร์ฟเวอร์
 *  ทุกคำสั่งที่ขยับเงิน/ของรับ key (Idempotency-Key): ส่งซ้ำด้วย key เดิมต้องได้ผลเดิม ไม่ทำซ้ำ */
export interface MarketplaceService {
  readonly online: boolean;
  search(q: MarketQuery): Promise<MarketPage>;
  mine(): Promise<Listing[]>;
  feeRate(): number;
  sell(uid: string, qty: number, price: number, key: string): Promise<Result>;
  buy(id: string, key: string): Promise<Result>;
  cancel(id: string, key: string): Promise<Result>;
  /** รับเงินจากรายการที่ขายได้แล้ว */
  claim(key: string): Promise<Result>;
}
export const feeOf = (price: number, rate: number) => Math.ceil(price * rate);
const power = (it: Item) => { if (ITEMS[it.id].type !== 'equip') return 0; const g = gearStat(it); return g.atk + g.matk * 0.8 + g.def * 1.5 + g.hp * 0.12; };
/** ค้นหา/กรอง/เรียง — ใช้ร่วมกันทั้งแบบออฟไลน์และเซิร์ฟเวอร์ */
export function queryListings(all: Iterable<Listing>, q: MarketQuery): MarketPage {
  const s = (q.text ?? '').trim().toLowerCase(), rows: Listing[] = [];
  for (const l of all) { if (l.status !== 'ACTIVE') continue; const d = ITEMS[l.item.id]; if (q.type && q.type !== 'all' && (d.slot ?? d.type) !== q.type) continue; if (q.cls && q.cls !== 'all' && d.type === 'equip' && d.cls && !d.cls.includes(q.cls)) continue; if (q.cls && q.cls !== 'all' && d.type !== 'equip') continue; if (q.tier && (l.item.tier ?? 0) !== q.tier) continue; if (s && !d.name.th.toLowerCase().includes(s) && !d.name.en.toLowerCase().includes(s)) continue; rows.push(l); }
  const k = q.sort ?? 'new', unit = (l: Listing) => l.price / l.item.qty, by: (a: Listing, b: Listing) => number = k === 'price' ? (a, b) => unit(a) - unit(b) : k === '-price' ? (a, b) => unit(b) - unit(a) : k === 'power' ? (a, b) => power(b.item) - power(a.item) : (STAT_KEYS as string[]).includes(k) ? (a, b) => st(b, k as StatKey) - st(a, k as StatKey) : (a, b) => b.at - a.at;
  rows.sort((a, b) => by(a, b) || (a.id < b.id ? -1 : 1)); const pages = Math.max(1, Math.ceil(rows.length / PAGE)), page = Math.min(pages - 1, Math.max(0, Math.floor(q.page ?? 0))); return { rows: rows.slice(page * PAGE, (page + 1) * PAGE), total: rows.length, page, pages };
}
const st = (l: Listing, k: StatKey) => ITEMS[l.item.id].type === 'equip' ? gearStat(l.item).s[k] : 0;

/** NPC ใช้เงินซื้อของผู้เล่นได้จำกัดต่อชั่วโมง กันเงินเฟ้อจากตลาดจำลอง */
const BUDGET_HR = 30_000, BUDGET_MAX = 300_000;
interface Store { v: 1; listings: Listing[]; tick: number; budget: number; done: Record<string, Result> }
const KEY = 'skp-online-market', NAMES = ['พี่มอส ม.6', 'น้องพลอย', 'กัปตันบอล', 'เด็กแล็บ', 'MintSKP', 'ครัวป้านก', 'Beam_4/5', 'ห้องดนตรี', 'NongTech', 'เจ๊สหกรณ์'];
export const clearMarket = () => localStorage.removeItem(KEY);
/** ตลาดจำลองในเครื่อง: NPC ตั้งขายของ และทยอยมาซื้อของผู้เล่นเมื่อราคาสมเหตุสมผล */
export class LocalMarketplace implements MarketplaceService {
  readonly online = false; private s: Store; private ch: Character; private fee: () => number; private save: () => void; private rng: () => number; private now: () => number; private kv: Pick<Storage, 'getItem' | 'setItem'>;
  constructor(ch: Character, fee: () => number, save: () => void, o: { rng?: () => number; now?: () => number; kv?: Pick<Storage, 'getItem' | 'setItem'> } = {}) {
    this.ch = ch; this.fee = fee; this.save = save; this.rng = o.rng ?? Math.random; this.now = o.now ?? Date.now; this.kv = o.kv ?? localStorage;
    let s: Store | null = null; try { s = JSON.parse(this.kv.getItem(KEY) ?? 'null'); } catch { /* เริ่มใหม่ */ }
    this.s = s && s.v === 1 && Array.isArray(s.listings) ? s : { v: 1, listings: [], tick: this.now(), budget: BUDGET_HR, done: {} };
    this.s.listings = this.s.listings.filter(l => ITEMS[l.item?.id]); this.life();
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
  private persist() { this.kv.setItem(KEY, JSON.stringify(this.s)); }
  /** ทำงานครั้งเดียวต่อ key แล้วบันทึกตลาดกับตัวละครต่อเนื่องกันทันที */
  private once(key: string, f: () => Result): Result { const old = this.s.done[key]; if (old) return old; const r = f(); if (r.ok) { this.s.done[key] = r; const ks = Object.keys(this.s.done); if (ks.length > 200) delete this.s.done[ks[0]]; this.persist(); this.save(); } return r; }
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
