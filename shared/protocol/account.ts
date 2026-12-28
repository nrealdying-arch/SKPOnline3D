import { LOOKS, STARTERS } from '../../src/game/data/index.ts';
import type { CharLook } from '../../src/game/types.ts';
import { clean, isProfane } from './chat.ts';
/** กติกาบัญชีและการสร้างตัวละคร: หน้าเว็บใช้บอกผู้เล่นก่อนส่ง เซิร์ฟเวอร์ใช้ตัดสิน */
export const SLOTS_MAX = 4, CHAR_NAME_MIN = 2, CHAR_NAME_MAX = 20, PASS_MIN = 8, PASS_MAX = 128;
export interface CharSummary { id: string; name: string; cls: string; lv: number; jobLv: number; coin: number; look?: CharLook }
export function checkEmail(v: unknown): string | null { if (typeof v !== 'string') return null; const e = v.trim().normalize('NFC').toLowerCase(); return e.length <= 254 && /^[^\s@"(),:;<>[\\\]]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(e) && !/^\.|\.\.|\.@/.test(e) ? e : null; }
const COMMON = ['password', 'passw0rd', '12345678', '123456789', '1234567890', '11111111', '00000000', 'qwertyui', 'qwerty123', 'iloveyou', 'abcd1234', 'abc12345', '87654321', 'skponline', 'skponline3d'];
/** คืนรหัสข้อผิดพลาด หรือ null ถ้าใช้ได้ */
export function checkPassword(v: unknown, email: string): string | null { if (typeof v !== 'string' || [...v].length < PASS_MIN || v.length > PASS_MAX) return 'pass_length'; const p = v.toLowerCase(); return COMMON.includes(p) || new Set(p).size < 4 || p === email || p === email.split('@')[0] ? 'pass_common' : null; }
const RESERVED = /^(admin|administrator|gm|system|moderator|mod|npc|แอดมิน|ผู้ดูแล|ระบบ|ทีมงาน)([\s\d_.\-]|$)/i;
/** ชื่อตัวละคร: คืนชื่อที่ใช้ได้ หรือรหัสข้อผิดพลาด (ไม่แก้ชื่อให้เอง ผู้เล่นจะได้ชื่อตรงกับที่เห็น) */
export function checkCharName(v: unknown): { name: string } | { err: string } {
  if (typeof v !== 'string') return { err: 'bad_name' }; const raw = v.normalize('NFC').trim(), name = clean(raw, 60), n = [...name].length; if (n < CHAR_NAME_MIN || n > CHAR_NAME_MAX) return { err: 'name_length' };
  if (name !== raw || /[^\p{L}\p{M}\p{N} _.\-]/u.test(name) || !/[\p{L}\p{N}]/u.test(name) || /^\p{M}/u.test(name)) return { err: 'name_chars' }; return isProfane(name) || RESERVED.test(name) ? { err: 'bad_name' } : { name };
}
export const checkStarter = (v: unknown): v is string => typeof v === 'string' && STARTERS.includes(v);
export function checkLook(v: unknown): CharLook | null { if (!v || typeof v !== 'object') return null; const o = {} as CharLook; for (const k of Object.keys(LOOKS) as (keyof CharLook)[]) { const n = (v as Record<string, unknown>)[k]; if (!Number.isInteger(n) || (n as number) < 0 || (n as number) >= LOOKS[k].length) return null; o[k] = n as number; } return o; }
