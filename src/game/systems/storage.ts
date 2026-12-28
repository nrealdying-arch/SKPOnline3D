import { SKILLS, WORLD } from '../data/index.ts';
import type { BotConfig, Character } from '../types.ts';
import { makeItem, newUid } from './inventory.ts';
export const SAVE_KEY = 'skp-online-save', SAVE_V = 1;
export const defaultBot = (): BotConfig => ({ radius: 18, hpPct: 45, spPct: 20, order: [0, 1, 2], useSkill: [true, true, true] });
export function newCharacter(name: string): Character {
  return { v: SAVE_V, id: newUid(), name, cls: 'novice', lv: 1, exp: 0, jobLv: 1, jobExp: 0, pts: 4, stats: { str: 3, agi: 3, vit: 3, dex: 3, int: 3, luk: 3 }, hp: 9999, sp: 9999, coin: 100,
    inv: [makeItem('potion_s', 10)], equip: { weapon: makeItem('wood_ruler') }, bar: Object.keys(SKILLS).filter(k => SKILLS[k].cls === 'novice').slice(0, 3), x: WORLD.spawn[0], z: WORLD.spawn[1], bot: defaultBot() };
}
type Raw = Record<string, any>;
/** ตัวย้ายเวอร์ชันเซฟ: MIGRATIONS[n] แปลง v(n) -> v(n+1) */
export const MIGRATIONS: Record<number, (s: Raw) => void> = {};
export function migrate(raw: unknown): Character | null {
  if (!raw || typeof raw !== 'object') return null; const s = structuredClone(raw) as Raw;
  if (typeof s.v !== 'number' || s.v > SAVE_V || typeof s.name !== 'string' || !Array.isArray(s.inv)) return null;
  while (s.v < SAVE_V) { const f = MIGRATIONS[s.v]; if (!f) return null; f(s); s.v++; }
  return s as Character;
}
export function loadSave(): Character | null {
  const txt = localStorage.getItem(SAVE_KEY); if (!txt) return null;
  try { const c = migrate(JSON.parse(txt)); if (c) return c; } catch { /* ไฟล์เซฟเสีย */ }
  localStorage.setItem(SAVE_KEY + '-broken', txt); return null;   // เก็บสำเนาไว้ ไม่ทิ้งข้อมูลผู้เล่น
}
export function writeSave(c: Character) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(c)); return true; } catch { return false; } }
export function clearSave() { localStorage.removeItem(SAVE_KEY); }
