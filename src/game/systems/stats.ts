import { ITEMS } from '../data/index.ts';
import { SLOTS, STAT_KEYS, type Character, type Derived, type StatKey } from '../types.ts';
export const MAX_LV = 50;
export const expNeed = (lv: number) => Math.floor(38 * Math.pow(lv, 1.72));
export const jobNeed = (lv: number) => Math.floor(26 * Math.pow(lv, 1.62));
export const UP_ATK = 4;
/** ค่าสถานะรวม = ที่อัปเอง + อุปกรณ์ */
export function totalStats(c: Character): Record<StatKey, number> {
  const s = { ...c.stats };
  for (const sl of SLOTS) { const it = c.equip[sl]; if (it) for (const k of STAT_KEYS) s[k] += ITEMS[it.id][k] ?? 0; }
  return s;
}
export function derive(c: Character): Derived {
  const s = totalStats(c); let atk = 0, matk = 0, def = 0, hp = 0;
  for (const sl of SLOTS) { const it = c.equip[sl]; if (!it) continue; const d = ITEMS[it.id]; atk += (d.atk ?? 0) + (d.atk ? (it.up ?? 0) * UP_ATK : 0); matk += (d.matk ?? 0) + (d.matk ? (it.up ?? 0) * UP_ATK : 0); def += d.def ?? 0; hp += d.hp ?? 0; }
  return {
    maxHp: Math.round(110 + c.lv * 16 + s.vit * 11 + hp), maxSp: Math.round(40 + c.lv * 4 + s.int * 5),
    atk: 7 + c.lv * 1.8 + s.str * 2.1 + s.dex * 0.6 + atk, matk: 7 + c.lv * 1.8 + s.int * 2.3 + s.dex * 0.4 + matk,
    def: c.lv * 0.6 + s.vit * 0.9 + def, crit: Math.min(0.6, 0.04 + s.luk * 0.005 + s.dex * 0.001), critDmg: 1.6,
    flee: Math.min(0.45, 0.02 + s.agi * 0.0045), aspd: Math.min(2.6, 1.05 + s.agi * 0.014 + s.dex * 0.004), speed: Math.min(8, 6 + s.agi * 0.012), range: 2.3,
  };
}
/** แจกแต้มอัตโนมัติแบบสมดุลสายโจมตี */
export function autoStats(c: Character): Partial<Record<StatKey, number>> {
  const w: [StatKey, number][] = [['str', 4], ['agi', 2], ['vit', 3], ['dex', 1], ['luk', 1]]; const add: Partial<Record<StatKey, number>> = {};
  for (let i = 0; i < c.pts; i++) { let best = w[0][0], b = Infinity; for (const [k, q] of w) { const v = (c.stats[k] + (add[k] ?? 0)) / q; if (v < b) { b = v; best = k; } } add[best] = (add[best] ?? 0) + 1; }
  return add;
}
