import { ITEMS } from '../data/index.ts';
import { gearStat } from '../systems/stats.ts';
import { STAT_KEYS, type Item, type Result, type StatKey } from '../types.ts';
export type ListingStatus = 'ACTIVE' | 'SOLD' | 'CANCELLED';
export interface Listing { id: string; sellerId: string; sellerName: string; item: Item; price: number; at: number; status: ListingStatus; fee?: number; flag?: string; holdUntil?: number }
export type SortKey = 'new' | 'price' | '-price' | 'power' | StatKey;
export interface MarketQuery { text?: string; type?: string; cls?: string; tier?: number; sort?: SortKey; page?: number }
export interface MarketPage { rows: Listing[]; total: number; page: number; pages: number; /** เซิร์ฟเวอร์ปิดปรับปรุงตลาดได้โดยเกมไม่หยุด */ mode?: 'open' | 'readonly' | 'closed' }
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

