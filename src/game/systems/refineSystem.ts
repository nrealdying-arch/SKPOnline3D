import { ITEMS, REFINE } from '../data/index.ts';
import type { Character, Item, Result } from '../types.ts';
import { countItem, spend } from './inventory.ts';
export interface RefineInfo { to: number; rate: number; coin: number; stone: number; down: number; brk: number; max: boolean; pity: Pity }
/** ระบบการันตี: พลาดติดกันครบ max ครั้ง ครั้งถัดไปสำเร็จแน่นอน สำเร็จเมื่อไรเริ่มนับใหม่ */
export interface Pity { key: string; n: number; max: number; sure: boolean }
/** ~3 เท่าของจำนวนครั้งเฉลี่ย: ช่วยเฉพาะคนดวงร้ายสุดราว 5% อัตราเฉลี่ยจึงแทบไม่ขยับ โบนัสสายอาชีพไม่ลดเกณฑ์นี้ */
export const pityMax = (rate: number) => rate >= 1 ? 0 : Math.max(3, Math.ceil(3 / rate));
export const pityOf = (c: Character | null, key: string, rate: number): Pity => { const max = pityMax(rate), n = c?.pity?.[key] ?? 0; return { key, n, max, sure: max > 0 && n >= max }; };
export function countPity(c: Character, p: Pity, won: boolean) { if (!p.max) return; c.pity ??= {}; if (won) delete c.pity[p.key]; else c.pity[p.key] = p.n + 1; }
/** ข้อมูลที่ต้องโชว์ก่อนกดยืนยัน (UI และตัวตัดสินใช้ฟังก์ชันเดียวกัน ตัวเลขจึงตรงกันเสมอ) */
export function refineInfo(it: Item, bonus: number, c: Character | null = null): RefineInfo {
  const r = it.refine ?? 0, l = REFINE.levels[r]; if (!l) return { to: r, rate: 0, coin: 0, stone: 0, down: 0, brk: 0, max: true, pity: pityOf(null, '', 1) }; const pity = pityOf(c, `r${it.tier ?? 1}-${r + 1}`, l.rate);
  const rate = pity.sure ? 1 : Math.min(1, l.rate + (l.rate < 1 ? bonus : 0)), fail = 1 - rate; return { to: r + 1, rate, coin: Math.round(l.coin * (1 + ((it.tier ?? 1) - 1) * 0.6)), stone: l.stone, down: fail * (l.down ?? 0), brk: fail * (l.break ?? 0), max: false, pity };
}
export const findGear = (c: Character, uid: string): { it: Item; worn: boolean } | null => { const it = c.inv.find(q => q.uid === uid); if (it) return ITEMS[it.id].type === 'equip' ? { it, worn: false } : null; const w = Object.values(c.equip).find(q => q?.uid === uid); return w ? { it: w, worn: true } : null; };
export function refine(c: Character, uid: string, protect: boolean, bonus: number, rng: () => number): Result {
  const f = findGear(c, uid); if (!f) return { ok: false, err: 'no_item' }; const i = refineInfo(f.it, bonus, c); if (i.max) return { ok: false, err: 'max' };
  if (f.it.lock && i.brk > 0 && !protect) return { ok: false, err: 'locked' };
  if (c.coin < i.coin) return { ok: false, err: 'no_coin' }; if (countItem(c.inv, 'refine_stone') < i.stone) return { ok: false, err: 'no_stone' };
  const risky = i.down + i.brk > 0; if (protect && risky && countItem(c.inv, 'protect_ticket') < 1) return { ok: false, err: 'no_ticket' };
  c.coin -= i.coin; spend(c.inv, { refine_stone: i.stone }); const r = rng(), from = f.it.refine ?? 0;
  let out: 'success' | 'keep' | 'down' | 'break' = r < i.rate ? 'success' : r < i.rate + i.brk ? 'break' : r < i.rate + i.brk + i.down ? 'down' : 'keep', saved = false;
  if (protect && risky && (out === 'down' || out === 'break')) { spend(c.inv, { protect_ticket: 1 }); out = 'keep'; saved = true; }   // ใบประกันถูกใช้เฉพาะเมื่อช่วยไว้ได้จริง
  countPity(c, i.pity, out === 'success'); if (out === 'success') f.it.refine = i.to; if (out === 'down') f.it.refine = from - 1;
  if (out === 'break') { if (f.worn) delete c.equip[ITEMS[f.it.id].slot!]; else c.inv.splice(c.inv.indexOf(f.it), 1); }
  return { ok: true, outcome: out, saved, from, to: out === 'break' ? null : f.it.refine, sure: i.pity.sure };
}
