import { QUESTS, type QuestDef, type QuestStep } from '../data/index.ts';
import type { Character, Item, QuestEntry, QuestState, Result } from '../types.ts';
import { addExp } from './combat.ts';
import { INV_MAX, STACK_MAX, addItem, makeItem, stackable } from './inventory.ts';
import { MAX_LV, expNeed } from './stats.ts';
/** ตัดวันตามเวลาไทย ใช้ร่วมกันทั้งภารกิจและเพดานเงินรายวัน */
export const questDay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
export const DAILY_N = 3, REPEAT_PAID = 5;
const fits = (q: QuestDef, lv: number) => lv >= q.lv[0] && lv <= q.lv[1];
/** สุ่มแบบคงที่: ตัวละครเดิมในวันเดิมได้ชุดเดิมเสมอ รีเฟรชเพื่อเลือกภารกิจไม่ได้ */
const hash = (s: string) => { let n = 2166136261; for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619); n ^= n >>> 15; n = Math.imul(n, 2246822519); return (n ^ (n >>> 13)) >>> 0; };
const fresh = (id: string): QuestEntry => ({ id, n: QUESTS[id].steps.map(() => 0) });
/** เติมภารกิจของวันนี้ให้ครบ เรียกซ้ำได้: วันใหม่ล้างชุดเก่า เลเวลขึ้นได้จุดใหม่เพิ่มโดยของเดิมไม่หาย */
export function syncQuests(c: Character, day: string): QuestState {
  if (c.quest?.day !== day) c.quest = { day, list: [], rep: 0 }; const s = c.quest, has = (f: (q: QuestDef) => boolean) => s.list.filter(e => f(QUESTS[e.id])), ids = Object.keys(QUESTS).filter(k => fits(QUESTS[k], c.lv));
  for (const k of ids) { const q = QUESTS[k]; if (q.kind === 'landmark' && !has(a => a.place === q.place).length) s.list.push(fresh(k)); if (q.kind === 'repeat' && !has(a => a.kind === 'repeat').length) s.list.push(fresh(k)); }
  const n = DAILY_N - has(q => q.kind === 'daily').length; if (n > 0) for (const k of ids.filter(k => QUESTS[k].kind === 'daily' && !s.list.some(e => e.id === k)).sort((a, b) => hash(day + c.id + a) - hash(day + c.id + b)).slice(0, n)) s.list.push(fresh(k));
  return s;
}
export const questDone = (e: QuestEntry) => QUESTS[e.id].steps.every((s, i) => e.n[i] >= s.n);
/** เดินหน้าขั้นที่ตรงเงื่อนไข คืน id ที่ขยับ และบอกว่าครบแล้วหรือยัง */
export function bumpQuests(c: Character, hit: (s: QuestStep) => boolean): { id: string; done: boolean }[] {
  const out: { id: string; done: boolean }[] = []; for (const e of c.quest?.list ?? []) { if (e.got || questDone(e)) continue; let moved = false; QUESTS[e.id].steps.forEach((s, i) => { if (e.n[i] < s.n && hit(s)) { e.n[i]++; moved = true; } }); if (moved) out.push({ id: e.id, done: questDone(e) }); } return out;
}
const RATE = { landmark: { exp: 0.1, coin: 80, perLv: 14 }, daily: { exp: 0.08, coin: 60, perLv: 10 }, repeat: { exp: 0.04, coin: 40, perLv: 6 } };
/** รางวัลมาจากสูตรเดียว หน้าต่างภารกิจกับตัวจ่ายจริงจึงตรงกันเสมอ สายตรวจรอบที่เกินกำหนดต่อวันได้แต่ EXP กันเงินเฟ้อ */
export function questReward(c: Character, id: string): { exp: number; coin: number; items: [string, number][] } {
  const q = QUESTS[id], r = RATE[q.kind], over = q.kind === 'repeat' && (c.quest?.rep ?? 0) >= REPEAT_PAID, pot = c.lv < 12 ? 'potion_s' : c.lv < 28 ? 'potion_m' : 'potion_l';
  return { exp: Math.round(15 + expNeed(Math.min(c.lv, MAX_LV)) * r.exp), coin: over ? 0 : r.coin + c.lv * r.perLv, items: over ? [] : q.kind === 'landmark' ? [['refine_stone', 1], [pot, 3]] : q.kind === 'daily' ? [['refine_stone', 1]] : [[pot, 2]] };
}
/** รับรางวัลครั้งเดียวต่อรอบ: ตรวจที่ว่างก่อนจ่าย จึงไม่มีรางวัลหายครึ่งทาง */
export function claimQuest(c: Character, id: string, coinScale = 1): Result {
  const e = c.quest?.list.find(q => q.id === id); if (!e) return { ok: false, err: 'no_quest' }; if (e.got) return { ok: false, err: 'quest_got' }; if (!questDone(e)) return { ok: false, err: 'quest_todo' };
  const r = questReward(c, id), need = r.items.filter(([k]) => !stackable(k) || !c.inv.some(q => q.id === k)).length; if (c.inv.length + need > INV_MAX || r.items.some(([k, n]) => c.inv.some(q => q.id === k && q.qty + n > STACK_MAX))) return { ok: false, err: 'bag_full' };
  const coin = Math.floor(r.coin * coinScale), items: Item[] = r.items.map(([k, n]) => makeItem(k, n)); for (const it of items) addItem(c.inv, { ...it }); c.coin += coin; const up = addExp(c, r.exp);
  if (QUESTS[id].kind === 'repeat') { c.quest!.rep++; e.n = e.n.map(() => 0); } else e.got = true; return { ok: true, exp: r.exp, coin, items, up };
}
