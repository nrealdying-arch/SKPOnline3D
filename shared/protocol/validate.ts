// Every client message is rebuilt from checked fields. Unknown fields never reach the game.
import type { BotConfig, Cmd, Slot, StatKey } from '../../src/game/types.ts';
import { CHAT_MAX, EMOTES, NAME_MAX, NOTICE_MAX, QUICK } from './chat.ts';
import { MAX_MOVES, type ClientMsg, type GuildAct, type Move, type PartyAct } from './messages.ts';
type O = Record<string, unknown>;
const STATS = ['str', 'agi', 'vit', 'dex', 'int', 'luk'], SLOTS = ['weapon', 'armor', 'hat', 'shoes', 'acc'], SCOPES = ['zone', 'global', 'party', 'guild'];
const obj = (v: unknown): v is O => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const id = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max * 4;
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
function bot(v: unknown): BotConfig | null {
  if (!obj(v) || !int(v.radius, 6, 45) || !int(v.hpPct, 0, 90) || !int(v.spPct, 0, 90) || !Array.isArray(v.order) || !Array.isArray(v.useSkill)) return null;
  if (v.order.length !== 3 || new Set(v.order).size !== 3 || !v.order.every(n => int(n, 0, 2)) || v.useSkill.length !== 3 || !v.useSkill.every(bool)) return null;
  return { radius: v.radius, hpPct: v.hpPct, spPct: v.spPct, order: [...v.order], useSkill: [...v.useSkill] };
}
export function parseCmd(v: unknown): Cmd | null {
  if (!obj(v)) return null;
  switch (v.c) {
    case 'target': return v.id === null || id(v.id) ? { c: 'target', id: v.id } : null;
    case 'skill': return int(v.slot, 0, 2) ? { c: 'skill', slot: v.slot } : null;
    case 'use': case 'equip': case 'lock': return id(v.uid) ? { c: v.c, uid: v.uid } : null;
    case 'unequip': return SLOTS.includes(v.slot as string) ? { c: 'unequip', slot: v.slot as Slot } : null;
    case 'stats': { if (!obj(v.add)) return null; const add: Partial<Record<StatKey, number>> = {}; for (const [k, n] of Object.entries(v.add)) { if (!STATS.includes(k) || !int(n, 0, 999)) return null; add[k as StatKey] = n; } return { c: 'stats', add }; }
    case 'buy': return id(v.id) && int(v.qty, 1, 99) ? { c: 'buy', id: v.id, qty: v.qty } : null;
    case 'sell': case 'deposit': case 'withdraw': return id(v.uid) && int(v.qty, 1, 9999) ? { c: v.c, uid: v.uid, qty: v.qty } : null;
    case 'job': return id(v.cls) && (v.test === undefined || bool(v.test)) ? { c: 'job', cls: v.cls, test: !!v.test } : null;
    case 'bar': return int(v.slot, 0, 2) && (v.skill === null || id(v.skill)) ? { c: 'bar', slot: v.slot, skill: v.skill } : null;
    case 'refine': return id(v.uid) && bool(v.protect) ? { c: 'refine', uid: v.uid, protect: v.protect } : null;
    case 'fuse': return id(v.recipe) && Array.isArray(v.uids) && v.uids.length <= 9 && v.uids.every(id) && (v.slot == null || SLOTS.includes(v.slot as string)) && (v.keep == null || int(v.keep, 0, 2)) ? { c: 'fuse', recipe: v.recipe, uids: [...v.uids], slot: (v.slot ?? null) as Slot | null, keep: (v.keep ?? null) as number | null } : null;
    case 'quest': return id(v.id) ? { c: 'quest', id: v.id } : null;
    case 'respawn': return { c: 'respawn' };
    case 'bot': { const cfg = bot(v.cfg); return cfg && { c: 'bot', cfg }; }
    default: return null;
  }
}
function party(v: unknown): PartyAct | null {
  if (!obj(v)) return null;
  switch (v.a) { case 'invite': return str(v.name, NAME_MAX) ? { a: 'invite', name: v.name } : null; case 'accept': case 'decline': case 'kick': case 'lead': return id(v.id) ? { a: v.a, id: v.id } : null; case 'leave': return { a: 'leave' }; default: return null; }
}
function guild(v: unknown): GuildAct | null {
  if (!obj(v)) return null;
  switch (v.a) {
    case 'create': case 'invite': return str(v.name, NAME_MAX) ? { a: v.a, name: v.name } : null;
    case 'accept': case 'decline': case 'kick': case 'lead': return id(v.id) ? { a: v.a, id: v.id } : null;
    case 'rank': return id(v.id) && (v.rank === 'officer' || v.rank === 'member') ? { a: 'rank', id: v.id, rank: v.rank } : null;
    case 'notice': return typeof v.text === 'string' && v.text.length <= NOTICE_MAX * 4 ? { a: 'notice', text: v.text } : null;
    case 'leave': return { a: 'leave' }; default: return null;
  }
}
const N = 2 ** 31;
/** คืน null ถ้าไม่ตรงรูปแบบ ไม่โยน error */
export function parseClient(raw: string): ClientMsg | null {
  let v: unknown; try { v = JSON.parse(raw); } catch { return null; } if (!obj(v)) return null;
  switch (v.t) {
    case 'hello': return int(v.v, 0, 999) && typeof v.token === 'string' && /^[\w-]{20,100}$/.test(v.token) ? { t: 'hello', v: v.v, token: v.token } : null;
    case 'mv': { if (!int(v.s, 0, N) || !Array.isArray(v.m) || !v.m.length || v.m.length > MAX_MOVES) return null; const m: Move[] = []; for (const q of v.m) { if (!Array.isArray(q) || q.length !== 3 || !int(q[0], -100, 100) || !int(q[1], -100, 100) || !int(q[2], 1, 100) || q[0] ** 2 + q[1] ** 2 > 10_201) return null; m.push([q[0], q[1], q[2]]); } return { t: 'mv', s: v.s, m }; }
    case 'cmd': { const c = parseCmd(v.c); return c && int(v.n, 0, N) ? { t: 'cmd', n: v.n, c } : null; }
    case 'ch': return int(v.n, 0, N) && int(v.to, 1, 99) ? { t: 'ch', n: v.n, to: v.to } : null;
    case 'chat': return SCOPES.includes(v.to as string) && str(v.m, CHAT_MAX) ? { t: 'chat', to: v.to as 'zone', m: v.m } : null;
    case 'quick': return SCOPES.includes(v.to as string) && typeof v.q === 'string' && Object.hasOwn(QUICK, v.q) ? { t: 'quick', to: v.to as 'zone', q: v.q } : null;
    case 'emote': return typeof v.e === 'string' && Object.hasOwn(EMOTES, v.e) ? { t: 'emote', e: v.e } : null;
    case 'party': { const act = party(v.act); return act && int(v.n, 0, N) ? { t: 'party', n: v.n, act } : null; }
    case 'guild': { const act = guild(v.act); return act && int(v.n, 0, N) ? { t: 'guild', n: v.n, act } : null; }
    case 'ping': return int(v.c, 0, N) ? { t: 'ping', c: v.c } : null;
    default: return null;
  }
}
