import { CLASSES, ITEMS, REFINE } from '../data/index.ts';
import type { Character, Item, Opt, OptKey, Result, Slot } from '../types.ts';
export const INV_MAX = 60, STORE_MAX = 150, TIER_MUL = [1, 1.25, 1.55, 1.9, 2.3], STACK_MAX = 9999;
export const newUid = () => crypto.randomUUID();
export const stackable = (id: string) => ITEMS[id].type !== 'equip';
type Rng = () => number;
/** ช่วงค่าของ Random Option ที่ Tier 1 (คูณตาม Tier) */
export const OPT_RANGE: Record<OptKey, [number, number]> = { str: [1, 4], agi: [1, 4], vit: [1, 4], dex: [1, 4], int: [1, 4], luk: [1, 4], atk: [2, 8], matk: [2, 8], def: [2, 6], hp: [20, 70], crit: [0.5, 2], flee: [0.5, 1.6], dropRate: [1, 4] };
const optMax = (k: OptKey, tier: number) => OPT_RANGE[k][1] * TIER_MUL[tier - 1], optMin = (k: OptKey, tier: number) => OPT_RANGE[k][0] * TIER_MUL[tier - 1];
export function rollOpt(tier: number, rng: Rng, not: OptKey[] = []): Opt {
  const ks = (Object.keys(OPT_RANGE) as OptKey[]).filter(k => !not.includes(k)), k = ks[Math.floor(rng() * ks.length)], v = optMin(k, tier) + rng() ** 1.4 * (optMax(k, tier) - optMin(k, tier));
  return { k, v: k === 'crit' || k === 'flee' || k === 'dropRate' ? Math.round(v * 10) / 10 : Math.max(1, Math.round(v)) };
}
export function rollOpts(tier: number, rng: Rng, n = optCount(rng)): Opt[] { const o: Opt[] = []; for (let i = 0; i < n; i++) o.push(rollOpt(tier, rng, o.map(q => q.k))); return o; }
const optCount = (rng: Rng) => { const r = rng(); return r < 0.34 ? 0 : r < 0.68 ? 1 : r < 0.92 ? 2 : 3; };
/** คุณภาพ 0–1 จากจำนวนและความสูงของออปชัน */
export function quality(it: Item): number { if (!it.opts?.length) return 0; const t = it.tier ?? 1; return it.opts.reduce((n, o) => n + 0.4 + 0.6 * Math.min(1, (o.v - optMin(o.k, t)) / Math.max(1e-6, optMax(o.k, t) - optMin(o.k, t))), 0) / 3; }
export type Rarity = 'common' | 'fine' | 'rare' | 'epic' | 'legend';
export const rarity = (it: Item): Rarity => { const q = quality(it); return q <= 0 ? 'common' : q < 0.3 ? 'fine' : q < 0.55 ? 'rare' : q < 0.78 ? 'epic' : 'legend'; };
export const reqLv = (it: Item) => Math.min(48, (ITEMS[it.id].lv ?? 1) + ((it.tier ?? 1) - 1) * 7);
export const makeItem = (id: string, qty = 1): Item => stackable(id) ? { uid: newUid(), id, qty } : { uid: newUid(), id, qty: 1, tier: 1, refine: 0, opts: [] };
export const makeGear = (id: string, tier: number, rng: Rng, opts?: Opt[]): Item => ({ uid: newUid(), id, qty: 1, tier, refine: 0, opts: opts ?? rollOpts(tier, rng) });
export const GEAR_IDS = Object.keys(ITEMS).filter(k => ITEMS[k].type === 'equip');
/** สุ่มอุปกรณ์จากมอนเลเวล lv: Tier หลักตามโซน มีโอกาสเล็กน้อยได้สูงกว่า */
export function rollGear(lv: number, rng: Rng): Item {
  const base = Math.min(4, 1 + Math.floor(lv / 12)), r = rng(), tier = Math.max(1, Math.min(5, r < 0.07 ? base + 1 : r < 0.6 ? base : base - 1)), ids = GEAR_IDS.filter(k => (ITEMS[k].lv ?? 1) <= lv + 3 && (tier < 3 || (ITEMS[k].lv ?? 1) >= 4));
  return makeGear(ids[Math.floor(rng() * ids.length)], tier, rng);
}
/** ใส่ของลงกระเป๋า คืน false ถ้าเต็ม */
export function addItem(inv: Item[], it: Item, max = INV_MAX): boolean {
  if (stackable(it.id)) { const s = inv.find(q => q.id === it.id); if (s) { if (s.qty + it.qty > STACK_MAX) return false; s.qty += it.qty; return true; } }
  if (inv.length >= max) return false;
  inv.push(it); return true;
}
/** หักจำนวนจากกอง คืนไอเทมที่ถูกหักออก (ของที่ล็อกไว้หักไม่ได้) */
export function takeItem(inv: Item[], uid: string, qty: number): Item | null {
  const i = inv.findIndex(q => q.uid === uid); if (i < 0 || !Number.isInteger(qty) || qty < 1 || inv[i].qty < qty || inv[i].lock) return null;
  if (inv[i].qty === qty) return inv.splice(i, 1)[0];
  inv[i].qty -= qty; return { ...inv[i], uid: newUid(), qty };
}
export const countItem = (inv: Item[], id: string) => inv.reduce((n, q) => n + (q.id === id && !q.lock ? q.qty : 0), 0);
export function spend(inv: Item[], mats: Record<string, number>): boolean {
  for (const [id, n] of Object.entries(mats)) if (countItem(inv, id) < n) return false;
  for (const [id, need] of Object.entries(mats)) { let n = need; for (const s of inv.filter(q => q.id === id && !q.lock)) { const k = Math.min(n, s.qty); if (k > 0) takeItem(inv, s.uid, k); n -= k; } } return true;
}
/** ย้ายของข้ามกล่องแบบครบหรือไม่ย้ายเลย */
export function moveItem(from: Item[], to: Item[], uid: string, qty: number, max: number): Result {
  const src = from.find(q => q.uid === uid); if (!src || !Number.isInteger(qty) || qty < 1 || src.qty < qty) return { ok: false, err: 'no_item' };
  const st = stackable(src.id) ? to.find(q => q.id === src.id) : undefined; if (st ? st.qty + qty > STACK_MAX : to.length >= max) return { ok: false, err: 'bag_full' };
  const lock = src.lock; src.lock = false; const it = takeItem(from, uid, qty)!; if (src.qty > 0 && it !== src) src.lock = lock; else it.lock = lock; if (!it.lock) delete it.lock; addItem(to, it, max); return { ok: true };
}
const VALUE_TIER = [1, 2.6, 7, 18, 45];
/** มูลค่าอ้างอิงต่อชิ้น ใช้กับราคาขายร้าน ราคาแนะนำ และ Price Guard */
export const fairValue = (it: Item): number => { const d = ITEMS[it.id]; if (d.type !== 'equip') return d.price; return Math.round(d.price * 0.6 * VALUE_TIER[(it.tier ?? 1) - 1] * (1 + quality(it) * 1.6) + refineValue(it)); };
/** มูลค่าส่วนตีบวก = 80% ของต้นทุนเฉลี่ย จึงตีบวกเพื่อปั๊มเงินไม่ได้ */
function refineValue(it: Item) { let n = 0; for (let i = 0; i < (it.refine ?? 0); i++) { const l = REFINE.levels[i]; n += (l.coin * (1 + ((it.tier ?? 1) - 1) * 0.6) + l.stone * ITEMS.refine_stone.price) / l.rate; } return n * 0.8; }
export const sellPrice = (it: Item) => Math.max(1, Math.floor(ITEMS[it.id].type === 'mat' ? ITEMS[it.id].price * 0.5 : ITEMS[it.id].type === 'use' ? ITEMS[it.id].price * 0.3 : fairValue({ ...it, refine: 0 }) * 0.2));
export const canWear = (c: Character, it: Item): string | null => { const d = ITEMS[it.id]; return d.type !== 'equip' || !d.slot ? 'not_equip' : c.lv < reqLv(it) ? 'low_level' : d.cls && !d.cls.includes(c.cls) ? 'wrong_class' : null; };
export function equip(c: Character, uid: string): Result {
  const i = c.inv.findIndex(q => q.uid === uid); if (i < 0) return { ok: false, err: 'no_item' };
  const it = c.inv[i], err = canWear(c, it), slot = ITEMS[it.id].slot!; if (err) return { ok: false, err };
  c.inv.splice(i, 1); const old = c.equip[slot]; c.equip[slot] = it; if (old) c.inv.splice(i, 0, old); return { ok: true };
}
export function unequip(c: Character, slot: Slot): Result {
  const it = c.equip[slot]; if (!it) return { ok: false, err: 'no_item' };
  if (c.inv.length >= INV_MAX) return { ok: false, err: 'bag_full' };
  c.inv.push(it); delete c.equip[slot]; return { ok: true };
}
export const isClass = (k: string) => Object.hasOwn(CLASSES, k);
