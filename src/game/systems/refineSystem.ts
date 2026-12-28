import { ITEMS, REFINE } from '../data/index.ts';
import type { Character, Item, Result } from '../types.ts';
import { countItem, spend } from './inventory.ts';
export interface RefineInfo { to: number; rate: number; coin: number; stone: number; down: number; brk: number; max: boolean }
/** ข้อมูลที่ต้องโชว์ก่อนกดยืนยัน (UI และตัวตัดสินใช้ฟังก์ชันเดียวกัน ตัวเลขจึงตรงกันเสมอ) */
export function refineInfo(it: Item, bonus: number): RefineInfo {
  const r = it.refine ?? 0, l = REFINE.levels[r]; if (!l) return { to: r, rate: 0, coin: 0, stone: 0, down: 0, brk: 0, max: true };
  const rate = Math.min(1, l.rate + (l.rate < 1 ? bonus : 0)), fail = 1 - rate; return { to: r + 1, rate, coin: Math.round(l.coin * (1 + ((it.tier ?? 1) - 1) * 0.6)), stone: l.stone, down: fail * (l.down ?? 0), brk: fail * (l.break ?? 0), max: false };
}
export const findGear = (c: Character, uid: string): { it: Item; worn: boolean } | null => { const it = c.inv.find(q => q.uid === uid); if (it) return ITEMS[it.id].type === 'equip' ? { it, worn: false } : null; const w = Object.values(c.equip).find(q => q?.uid === uid); return w ? { it: w, worn: true } : null; };
export function refine(c: Character, uid: string, protect: boolean, bonus: number, rng: () => number): Result {
  const f = findGear(c, uid); if (!f) return { ok: false, err: 'no_item' }; const i = refineInfo(f.it, bonus); if (i.max) return { ok: false, err: 'max' };
  if (f.it.lock && i.brk > 0 && !protect) return { ok: false, err: 'locked' };
  if (c.coin < i.coin) return { ok: false, err: 'no_coin' }; if (countItem(c.inv, 'refine_stone') < i.stone) return { ok: false, err: 'no_stone' };
  const risky = i.down + i.brk > 0; if (protect && risky && countItem(c.inv, 'protect_ticket') < 1) return { ok: false, err: 'no_ticket' };
  c.coin -= i.coin; spend(c.inv, { refine_stone: i.stone }); const r = rng(), from = f.it.refine ?? 0;
  let out: 'success' | 'keep' | 'down' | 'break' = r < i.rate ? 'success' : r < i.rate + i.brk ? 'break' : r < i.rate + i.brk + i.down ? 'down' : 'keep', saved = false;
  if (protect && risky && (out === 'down' || out === 'break')) { spend(c.inv, { protect_ticket: 1 }); out = 'keep'; saved = true; }   // ใบประกันถูกใช้เฉพาะเมื่อช่วยไว้ได้จริง
  if (out === 'success') f.it.refine = i.to; if (out === 'down') f.it.refine = from - 1;
  if (out === 'break') { if (f.worn) delete c.equip[ITEMS[f.it.id].slot!]; else c.inv.splice(c.inv.indexOf(f.it), 1); }
  return { ok: true, outcome: out, saved, from, to: out === 'break' ? null : f.it.refine };
}
