import { CLASSES, ITEMS, LOOKS, QUESTS, REFINE, SKILLS, WORLD } from '../data/index.ts';
import { SLOTS, STAT_KEYS, type BotConfig, type CharLook, type Character, type Item, type Slot } from '../types.ts';
import { fillBar } from './classSystem.ts';
import { OPT_RANGE, makeItem, newUid, stackable } from './inventory.ts';
export const SAVE_V = 2;
export const defaultBot = (): BotConfig => ({ radius: 18, hpPct: 45, spPct: 20, order: [0, 1, 2], useSkill: [true, true, true] });
export function newCharacter(name: string, cls = 'novice', look?: CharLook): Character {
  const c: Character = { v: SAVE_V, id: newUid(), name, cls, ...(look ? { look } : {}), lv: 1, exp: 0, jobLv: 1, jobExp: 0, pts: 4, stats: { str: 3, agi: 3, vit: 3, dex: 3, int: 3, luk: 3 }, hp: 9999, sp: 9999, coin: 100,
    inv: [makeItem('potion_s', 10)], storage: [], equip: { weapon: makeItem('wood_ruler') }, bar: [null, null, null], x: WORLD.spawn[0], z: WORLD.spawn[1], bot: defaultBot() };
  fillBar(c); return c;
}
type Raw = Record<string, any>;
/** ตัวย้ายเวอร์ชันเซฟ: MIGRATIONS[n] แปลง v(n) -> v(n+1) */
export const MIGRATIONS: Record<number, (s: Raw) => void> = {
  // v1 (เฟส 1) -> v2: ระดับอัปเกรด "up" กลายเป็นตีบวก, เติม Tier/ออปชันให้อุปกรณ์เดิม, เพิ่มคลังเก็บของ
  1: s => { const fix = (i: Raw) => { if (i && ITEMS[i.id]?.type === 'equip') { i.tier ??= 1; i.refine ??= i.up ?? 0; i.opts ??= []; } if (i) delete i.up; return i; }; s.inv = s.inv.filter((i: Raw) => ITEMS[i?.id]).map(fix); for (const k in s.equip) fix(s.equip[k]); s.storage ??= []; },
};
const num = (v: unknown, d: number, lo: number, hi = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
/** ทำให้ไอเทมหนึ่งชิ้นถูกรูปแบบ คืน null ถ้าไม่รู้จัก */
function fixItem(i: Raw): Item | null {
  if (!i || typeof i !== 'object' || typeof i.id !== 'string' || !Object.hasOwn(ITEMS, i.id)) return null; const qty = Math.floor(num(i.qty, 1, 0)); if (qty < 1) return null; const o: Item = { uid: typeof i.uid === 'string' && i.uid ? i.uid : newUid(), id: i.id, qty: stackable(i.id) ? qty : 1 }; if (i.lock === true) o.lock = true;
  if (!stackable(i.id)) { o.tier = Math.floor(num(i.tier, 1, 1, 5)); o.refine = Math.floor(num(i.refine, 0, 0, REFINE.levels.length)); o.opts = (Array.isArray(i.opts) ? i.opts : []).filter((q: Raw) => q && Object.hasOwn(OPT_RANGE, q.k) && Number.isFinite(q.v)).slice(0, 3); } return o;
}
/** ตรวจเซฟทุกครั้งที่โหลด: ช่องที่ขาดเติมค่าเริ่มต้น uid ซ้ำเหลือชิ้นเดียว (ของที่สวมอยู่มาก่อน) ของที่อยู่ผิดช่องกลับเข้ากระเป๋า */
function repair(s: Raw, lost: string[]): Character {
  const d = newCharacter(s.name), seen = new Set<string>(), keep = (i: Raw, at: string) => { const o = fixItem(i); if (!o || seen.has(o.uid)) { lost.push(`${at}: ${i?.id} ${o ? 'duplicate' : 'invalid'}`); return null; } seen.add(o.uid); return o; };
  const equip: Character['equip'] = {}, back: Item[] = []; for (const [k, i] of Object.entries((s.equip ?? {}) as Raw)) { if (!i) continue; const o = keep(i, 'equip.' + k); if (!o) continue; if (SLOTS.includes(k as Slot) && ITEMS[o.id].slot === k) equip[k as Slot] = o; else back.push(o); }
  const list = (a: unknown, at: string) => (Array.isArray(a) ? a : []).map(i => keep(i, at)).filter(i => !!i), inv = [...list(s.inv, 'inv'), ...back], storage = list(s.storage, 'storage');
  const cls = typeof s.cls === 'string' && Object.hasOwn(CLASSES, s.cls) ? s.cls : 'novice', int = (k: string, def: number, lo: number, hi?: number) => Math.floor(num(s[k], def, lo, hi)), b = s.bot ?? {};
  const c = { ...s, id: typeof s.id === 'string' && s.id ? s.id : d.id, cls, lv: int('lv', 1, 1, 999), exp: int('exp', 0, 0), jobLv: int('jobLv', 1, 1, 999), jobExp: int('jobExp', 0, 0), pts: int('pts', 0, 0), coin: int('coin', 0, 0), hp: num(s.hp, 1, 0), sp: num(s.sp, 0, 0), x: num(s.x, d.x, -1e4, 1e4), z: num(s.z, d.z, -1e4, 1e4), inv, storage, equip,
    stats: Object.fromEntries(STAT_KEYS.map(k => [k, Math.floor(num(s.stats?.[k], d.stats[k], 1))])), bar: Array.isArray(s.bar) && s.bar.length === 3 ? s.bar.map((q: unknown) => typeof q === 'string' && Object.hasOwn(SKILLS, q) ? q : null) : [null, null, null],
    bot: { radius: num(b.radius, d.bot.radius, 1), hpPct: num(b.hpPct, d.bot.hpPct, 0), spPct: num(b.spPct, d.bot.spPct, 0), order: Array.isArray(b.order) && b.order.length === 3 ? b.order : d.bot.order, useSkill: Array.isArray(b.useSkill) && b.useSkill.length === 3 ? b.useSkill : d.bot.useSkill } } as unknown as Character;
  if (s.look && typeof s.look === 'object') c.look = Object.fromEntries(Object.keys(LOOKS).map(k => [k, Math.floor(num(s.look[k], 0, 0, LOOKS[k as keyof CharLook].length - 1))])) as unknown as CharLook; else delete c.look;
  if (s.pity && typeof s.pity === 'object') c.pity = Object.fromEntries(Object.entries(s.pity).filter(([k, v]) => /^(r[1-5]-([1-9]|10)|t[1-4])$/.test(k) && Number.isInteger(v) && (v as number) > 0 && (v as number) < 1000)) as Record<string, number>; else delete c.pity;
  if (s.quest && typeof s.quest.day === 'string' && Array.isArray(s.quest.list)) { const had = new Set<string>(); c.quest = { day: s.quest.day.slice(0, 10), rep: Math.floor(num(s.quest.rep, 0, 0, 9999)), list: s.quest.list.filter((e: Raw) => e && typeof e.id === 'string' && Object.hasOwn(QUESTS, e.id) && Array.isArray(e.n) && !had.has(e.id) && had.add(e.id)).map((e: Raw) => ({ id: e.id, n: QUESTS[e.id].steps.map((q, i) => Math.floor(num(e.n[i], 0, 0, q.n))), ...(e.got === true ? { got: true } : {}) })) }; } else delete c.quest;
  if (c.bar.every(q => !q)) fillBar(c); return c;
}
export function migrate(raw: unknown, lost: string[] = []): Character | null {
  if (!raw || typeof raw !== 'object') return null; const s = structuredClone(raw) as Raw;
  if (typeof s.v !== 'number' || s.v > SAVE_V || typeof s.name !== 'string' || !Array.isArray(s.inv)) return null;
  while (s.v < SAVE_V) { const f = MIGRATIONS[s.v]; if (!f) return null; f(s); s.v++; }
  return repair(s, lost);
}
