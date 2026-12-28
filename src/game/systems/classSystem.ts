import { CLASSES, ITEMS, SKILLS } from '../data/index.ts';
import type { Character, Result } from '../types.ts';
import { INV_MAX } from './inventory.ts';
export const JOB_REQ = 10;
export const actives = (cls: string) => Object.keys(SKILLS).filter(k => SKILLS[k].cls === cls && SKILLS[k].kind !== 'passive');
export const unlocked = (c: Character, id: string) => SKILLS[id]?.cls === c.cls && c.jobLv >= SKILLS[id].job;
/** เติมสกิลที่ปลดแล้วลงช่องว่างของแถบสกิล (บอทใช้แถบเดียวกัน) */
export function fillBar(c: Character) {
  c.bar = [0, 1, 2].map(i => { const k = c.bar[i]; return k && unlocked(c, k) ? k : null; });
  for (const k of actives(c.cls)) if (unlocked(c, k) && !c.bar.includes(k)) { const i = c.bar.indexOf(null); if (i >= 0) c.bar[i] = k; }
}
export function changeJob(c: Character, cls: string, test: boolean): Result {
  if (!Object.hasOwn(CLASSES, cls) || cls === c.cls) return { ok: false, err: 'bad_input' };
  if (!test && (c.cls !== 'novice' || cls === 'novice')) return { ok: false, err: 'job_done' }; if (!test && c.jobLv < JOB_REQ) return { ok: false, err: 'job_level' };
  const w = c.equip.weapon, need = w && ITEMS[w.id].cls; if (need && !need.includes(cls)) { if (c.inv.length >= INV_MAX) return { ok: false, err: 'bag_full' }; c.inv.push(w); delete c.equip.weapon; }
  c.cls = cls; if (!test) { c.jobLv = 1; c.jobExp = 0; } c.bar = [null, null, null]; fillBar(c); return { ok: true };
}
export function setBar(c: Character, slot: number, id: string | null): Result {
  if (![0, 1, 2].includes(slot) || (id !== null && (!unlocked(c, id) || SKILLS[id].kind === 'passive'))) return { ok: false, err: 'bad_input' };
  const j = id ? c.bar.indexOf(id) : -1; if (j >= 0) c.bar[j] = c.bar[slot]; c.bar[slot] = id; return { ok: true };
}
