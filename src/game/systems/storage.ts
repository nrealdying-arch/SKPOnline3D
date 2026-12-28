import { local, type SafeStore } from '../core/store.ts';
import type { Character } from '../types.ts';
import { migrate } from './character.ts';
export { MIGRATIONS, SAVE_V, defaultBot, migrate, newCharacter } from './character.ts';
/** ห้องทดสอบ (เปิดด้วย ?test): เล่นออฟไลน์ด้วยเซฟแยกชุด ตัวละครจริงไม่ถูกแตะ */
export const TEST = typeof location !== 'undefined' && new URLSearchParams(location.search).has('test');
const P = TEST ? 'skp-online-test-' : 'skp-online-';
export const SAVE_KEY = P + 'save', MARKET_KEY = P + 'market', TX_KEY = P + 'tx', TAB_KEY = P + 'tab';
type Kv = Pick<SafeStore, 'getItem' | 'setItem' | 'removeItem'>;
/** ตลาดกับตัวละครอยู่คนละช่อง: เขียนทั้งคู่ลงบันทึกเดียวก่อน ถ้าหน้าเว็บถูกปิดกลางคัน รอบหน้าทำต่อจนครบ ของจึงไม่เบิ้ลและไม่หาย */
export function commitTrade(c: Character, market: string, kv: Kv = local): boolean {
  const save = JSON.stringify(c), ok = kv.setItem(TX_KEY, JSON.stringify({ save, market })) !== false; kv.setItem(MARKET_KEY, market); kv.setItem(SAVE_KEY, save); kv.removeItem(TX_KEY); return ok;
}
export function recoverTrade(kv: Kv = local) { const t = kv.getItem(TX_KEY); if (!t) return; try { const { save, market } = JSON.parse(t); if (typeof save === 'string' && typeof market === 'string') { kv.setItem(MARKET_KEY, market); kv.setItem(SAVE_KEY, save); } } catch { /* เขียนไม่จบ = ยังไม่เริ่มแก้ของจริง */ } kv.removeItem(TX_KEY); }
/** เล่นออฟไลน์ได้ทีละแท็บ: แท็บล่าสุดเป็นเจ้าของเซฟ แท็บเก่าหยุดบันทึก ไม่อย่างนั้นของที่ขายไปแล้วจะกลับมา */
const tab = Math.random().toString(36).slice(2);
export const claimTab = (kv: Kv = local) => { kv.setItem(TAB_KEY, tab); };
export const ownsTab = (kv: Kv = local) => { const t = kv.getItem(TAB_KEY); return !t || t === tab; };
export function loadSave(kv: Kv = local): Character | null {
  recoverTrade(kv); const txt = kv.getItem(SAVE_KEY); if (!txt) return null;
  try { const raw = JSON.parse(txt), lost: string[] = [], c = migrate(raw, lost); if (c) { if (lost.length) { console.warn('save repaired', lost); kv.setItem(SAVE_KEY + '-backup', txt); } return c; } } catch { /* ไฟล์เซฟเสีย */ }
  kv.setItem(SAVE_KEY + '-broken', txt); return null;   // เก็บสำเนาไว้ ไม่ทิ้งข้อมูลผู้เล่น
}
export function writeSave(c: Character) { return ownsTab() && local.setItem(SAVE_KEY, JSON.stringify(c)); }
export function clearSave() { local.removeItem(SAVE_KEY); local.removeItem(TX_KEY); }
