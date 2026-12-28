import { MONSTERS } from '../data/index.ts';
import type { Character, Derived, Item, MonsterDef } from '../types.ts';
import { makeItem, rollGear } from './inventory.ts';
import { MAX_LV, expNeed, jobNeed } from './stats.ts';
export type Rng = () => number;
export interface Hit { n: number; crit: boolean; miss: boolean }
const mitig = (def: number) => 100 / (100 + def * 2.2);
export function playerHit(d: Derived, m: MonsterDef, mult: number, stat: 'atk' | 'matk', rng: Rng, defPct = 0): Hit {
  const crit = rng() < d.crit, n = d[stat] * mult * (0.9 + rng() * 0.2) * mitig(m.def * (1 + defPct)) * (crit ? d.critDmg : 1);
  return { n: Math.max(1, Math.round(n)), crit, miss: false };
}
export function monsterHit(m: MonsterDef, d: Derived, rng: Rng, atkPct = 0): Hit {
  if (rng() < d.flee) return { n: 0, crit: false, miss: true };
  return { n: Math.max(1, Math.round(m.atk * (1 + atkPct) * (0.88 + rng() * 0.24) * mitig(d.def) * (1 - d.guard))), crit: false, miss: false };
}
/** ตัวคูณ EXP ตามผลต่างเลเวล กันฟาร์มมอนเลเวลต่ำ/ลากมอนเลเวลสูงเกินไป */
export const levelFactor = (lv: number, mob: number) => { const d = lv - mob; return d > 12 ? 0.1 : d > 6 ? 0.5 : d < -10 ? 0.5 : 1; };
export function rollLoot(kind: string, rng: Rng, dropMul = 1, coinMul = 1): { coin: number; items: Item[] } {
  const m = MONSTERS[kind], coin = Math.round((m.coin[0] + rng() * (m.coin[1] - m.coin[0])) * coinMul);
  const items = m.drops.filter(([, p]) => rng() < p * dropMul).map(([id]) => makeItem(id));
  let g = m.gear * dropMul; while (g > 0) { if (rng() < g) items.push(rollGear(m.lv, rng)); g -= 1; }
  return { coin, items };
}
/** เพิ่ม EXP คืนจำนวนเลเวลที่ขึ้น */
export function addExp(c: Character, n: number): number {
  let up = 0; c.exp += n; c.jobExp += n * 0.8;
  while (c.lv < MAX_LV && c.exp >= expNeed(c.lv)) { c.exp -= expNeed(c.lv); c.lv++; c.pts += 4; up++; }
  if (c.lv >= MAX_LV) c.exp = Math.min(c.exp, expNeed(MAX_LV) - 1);
  while (c.jobLv < MAX_LV && c.jobExp >= jobNeed(c.jobLv)) { c.jobExp -= jobNeed(c.jobLv); c.jobLv++; }
  if (c.jobLv >= MAX_LV) c.jobExp = 0;
  return up;
}
