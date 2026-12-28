import { ITEMS } from '../data/index.ts';
import type { Character, Item, Result, Slot } from '../types.ts';
export const INV_MAX = 40;
export const newUid = () => crypto.randomUUID();
export const stackable = (id: string) => ITEMS[id].type !== 'equip';
export const makeItem = (id: string, qty = 1): Item => ({ uid: newUid(), id, qty });
/** ใส่ของลงกระเป๋า คืน false ถ้าเต็ม */
export function addItem(inv: Item[], it: Item, max = INV_MAX): boolean {
  if (stackable(it.id)) { const s = inv.find(q => q.id === it.id); if (s) { s.qty += it.qty; return true; } }
  if (inv.length >= max) return false;
  inv.push(it); return true;
}
/** หักจำนวนจากกอง คืนไอเทมที่ถูกหักออก */
export function takeItem(inv: Item[], uid: string, qty: number): Item | null {
  const i = inv.findIndex(q => q.uid === uid); if (i < 0 || !Number.isInteger(qty) || qty < 1 || inv[i].qty < qty) return null;
  if (inv[i].qty === qty) return inv.splice(i, 1)[0];
  inv[i].qty -= qty; return { ...inv[i], uid: newUid(), qty };
}
export const countItem = (inv: Item[], id: string) => inv.reduce((n, q) => n + (q.id === id ? q.qty : 0), 0);
export const sellPrice = (it: Item) => Math.max(1, Math.floor(ITEMS[it.id].price * (ITEMS[it.id].type === 'mat' ? 1 : 0.35)));
export function equip(c: Character, uid: string): Result {
  const i = c.inv.findIndex(q => q.uid === uid); if (i < 0) return { ok: false, err: 'no_item' };
  const it = c.inv[i], d = ITEMS[it.id]; if (d.type !== 'equip' || !d.slot) return { ok: false, err: 'not_equip' };
  if (c.lv < (d.lv ?? 1)) return { ok: false, err: 'low_level' };
  c.inv.splice(i, 1); const old = c.equip[d.slot]; c.equip[d.slot] = it; if (old) c.inv.splice(i, 0, old); return { ok: true };
}
export function unequip(c: Character, slot: Slot): Result {
  const it = c.equip[slot]; if (!it) return { ok: false, err: 'no_item' };
  if (c.inv.length >= INV_MAX) return { ok: false, err: 'bag_full' };
  c.inv.push(it); delete c.equip[slot]; return { ok: true };
}
