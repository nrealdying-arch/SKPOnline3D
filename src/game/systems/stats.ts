import { CLASSES, ITEMS, REFINE, SKILLS } from '../data/index.ts';
import { SLOTS, STAT_KEYS, type Character, type Derived, type Item, type Mods, type StatKey } from '../types.ts';
import { TIER_MUL } from './inventory.ts';
export const MAX_LV = 50;
/** โบนัสตีบวก/หลอมรวมทุกแหล่งต้องไม่เกินนี้ (เท่ากับสายคหกรรมที่ใช้บัฟเต็ม) */
export const REFINE_CAP = 0.08;
export const expNeed = (lv: number) => Math.floor(38 * Math.pow(lv, 1.72) * (lv > 15 ? 1 + (lv - 15) * 0.04 : 1));
export const jobNeed = (lv: number) => Math.floor(26 * Math.pow(lv, 1.62));
export interface GearStat { atk: number; matk: number; def: number; hp: number; crit: number; flee: number; dropRate: number; s: Record<StatKey, number> }
/** ค่าจริงของอุปกรณ์หนึ่งชิ้น = ฐาน × Tier + ผลตีบวก + Random Option */
export function gearStat(it: Item): GearStat {
  const d = ITEMS[it.id], m = TIER_MUL[(it.tier ?? 1) - 1], r = it.refine ?? 0, up = (v = 0) => v ? v * m * (1 + r * REFINE.stat.mul) + r * REFINE.stat.flat : 0;
  const g: GearStat = { atk: up(d.atk), matk: up(d.matk), def: up(d.def), hp: (d.hp ?? 0) * m * (1 + r * 0.05), crit: 0, flee: 0, dropRate: 0, s: { str: 0, agi: 0, vit: 0, dex: 0, int: 0, luk: 0 } };
  for (const k of STAT_KEYS) g.s[k] = Math.round((d[k] ?? 0) * m);
  for (const o of it.opts ?? []) if (o.k in g.s) g.s[o.k as StatKey] += o.v; else if (o.k === 'crit' || o.k === 'flee' || o.k === 'dropRate') g[o.k] += o.v / 100; else g[o.k as 'atk' | 'matk' | 'def' | 'hp'] += o.v;
  return g;
}
/** พาสซีฟที่ปลดแล้วของสายปัจจุบัน */
export const passives = (c: Character) => Object.keys(SKILLS).filter(k => SKILLS[k].kind === 'passive' && SKILLS[k].cls === c.cls && c.jobLv >= SKILLS[k].job);
export function derive(c: Character, buffs: Mods[] = []): Derived {
  const s = { ...c.stats }; let atk = 0, matk = 0, def = 0, hp = 0, crit = 0, flee = 0, drop = 0;
  for (const sl of SLOTS) { const it = c.equip[sl]; if (!it) continue; const g = gearStat(it); atk += g.atk; matk += g.matk; def += g.def; hp += g.hp; crit += g.crit; flee += g.flee; drop += g.dropRate; for (const k of STAT_KEYS) s[k] += g.s[k]; }
  const cls = CLASSES[c.cls], m: Required<Mods> = { atkPct: 0, matkPct: 0, defPct: 0, hpPct: 0, spPct: 0, aspdPct: 0, speedPct: 0, crit: 0, flee: 0, range: 0, dropRate: 0, coinRate: 0, refine: 0, feeCut: 0, spRegen: 0, guard: 0, healPct: 0, triage: 0, ward: 0, streak: 0, intAtk: 0 };
  for (const q of [cls.mods, ...passives(c).map(k => SKILLS[k].mods!), ...buffs]) for (const k in q) m[k as keyof Mods] += q[k as keyof Mods]!;
  return {
    maxHp: Math.round((110 + c.lv * 16 + s.vit * 11 + hp) * (1 + m.hpPct)), maxSp: Math.round((40 + c.lv * 4 + s.int * 5) * (1 + m.spPct)),
    atk: (7 + c.lv * 1.8 + s.str * 2.1 + s.dex * (cls.range > 5 ? 1.5 : 0.6) + s.int * m.intAtk + atk) * (1 + m.atkPct), matk: (7 + c.lv * 1.8 + s.int * 2.3 + s.dex * 0.4 + matk) * (1 + m.matkPct),
    def: (c.lv * 0.6 + s.vit * 0.9 + def) * (1 + m.defPct), crit: Math.min(0.7, 0.04 + s.luk * 0.005 + s.dex * 0.001 + crit + m.crit), critDmg: 1.6,
    flee: Math.min(0.5, 0.02 + s.agi * 0.0045 + flee + m.flee), aspd: Math.min(3, (1.05 + s.agi * 0.014 + s.dex * 0.004) * (1 + m.aspdPct)), speed: Math.min(8.5, (6 + s.agi * 0.012) * (1 + m.speedPct)),
    range: cls.range + m.range, basic: cls.basic, dropRate: Math.min(2.5, 1 + s.luk * 0.002 + drop + m.dropRate), coinRate: Math.min(2, 1 + m.coinRate), refine: Math.min(REFINE_CAP, m.refine), feeCut: Math.min(0.7, m.feeCut), spRegen: m.spRegen,
    guard: Math.min(0.4, m.guard), healPct: m.healPct, triage: m.triage, ward: m.ward > 0, streak: m.streak,
  };
}
/** แจกแต้มอัตโนมัติตามน้ำหนักของสายอาชีพ */
export function autoStats(c: Character): Partial<Record<StatKey, number>> {
  const w = Object.entries(CLASSES[c.cls].auto) as [StatKey, number][], add: Partial<Record<StatKey, number>> = {};
  for (let i = 0; i < c.pts; i++) { let best = w[0][0], b = Infinity; for (const [k, q] of w) { const v = (c.stats[k] + (add[k] ?? 0)) / q; if (v < b) { b = v; best = k; } } add[best] = (add[best] ?? 0) + 1; }
  return add;
}
