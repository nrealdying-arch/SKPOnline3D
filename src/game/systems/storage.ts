import { ITEMS, WORLD } from '../data/index.ts';
import type { BotConfig, Character } from '../types.ts';
import { fillBar } from './classSystem.ts';
import { makeItem, newUid } from './inventory.ts';
export const SAVE_KEY = 'skp-online-save', SAVE_V = 2;
export const defaultBot = (): BotConfig => ({ radius: 18, hpPct: 45, spPct: 20, order: [0, 1, 2], useSkill: [true, true, true] });
export function newCharacter(name: string): Character {
  const c: Character = { v: SAVE_V, id: newUid(), name, cls: 'novice', lv: 1, exp: 0, jobLv: 1, jobExp: 0, pts: 4, stats: { str: 3, agi: 3, vit: 3, dex: 3, int: 3, luk: 3 }, hp: 9999, sp: 9999, coin: 100,
    inv: [makeItem('potion_s', 10)], storage: [], equip: { weapon: makeItem('wood_ruler') }, bar: [null, null, null], x: WORLD.spawn[0], z: WORLD.spawn[1], bot: defaultBot() };
  fillBar(c); return c;
}
type Raw = Record<string, any>;
/** ตัวย้ายเวอร์ชันเซฟ: MIGRATIONS[n] แปลง v(n) -> v(n+1) */
export const MIGRATIONS: Record<number, (s: Raw) => void> = {
  // v1 (เฟส 1) -> v2: ระดับอัปเกรด "up" กลายเป็นตีบวก, เติม Tier/ออปชันให้อุปกรณ์เดิม, เพิ่มคลังเก็บของ
  1: s => { const fix = (i: Raw) => { if (i && ITEMS[i.id]?.type === 'equip') { i.tier ??= 1; i.refine ??= i.up ?? 0; i.opts ??= []; } if (i) delete i.up; return i; }; s.inv = s.inv.filter((i: Raw) => ITEMS[i?.id]).map(fix); for (const k in s.equip) fix(s.equip[k]); s.storage ??= []; },
};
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
