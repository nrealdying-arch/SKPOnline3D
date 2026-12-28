import type { Character } from '../types.ts';
import { migrate } from './character.ts';
export { MIGRATIONS, SAVE_V, defaultBot, migrate, newCharacter } from './character.ts';
export const SAVE_KEY = 'skp-online-save';
export function loadSave(): Character | null {
  const txt = localStorage.getItem(SAVE_KEY); if (!txt) return null;
  try { const c = migrate(JSON.parse(txt)); if (c) return c; } catch { /* ไฟล์เซฟเสีย */ }
  localStorage.setItem(SAVE_KEY + '-broken', txt); return null;   // เก็บสำเนาไว้ ไม่ทิ้งข้อมูลผู้เล่น
}
export function writeSave(c: Character) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(c)); return true; } catch { return false; } }
export function clearSave() { localStorage.removeItem(SAVE_KEY); }
