import type { BotConfig, CharLook, Character, Cmd, GameEvent, Result } from '../../src/game/types.ts';
export const PROTOCOL_V = 4;
export const SNAP_MS = 100, MOVE_MS = 50, AOI = 46, MAX_REMOTE = 40, MAX_MSG_BYTES = 8192, MAX_MOVES = 60;
export type ChatScope = 'zone' | 'global' | 'party' | 'guild';
export type Rank = 'leader' | 'officer' | 'member';
/** หนึ่งก้าว: ทิศ x, z คูณ 100 และเวลาเป็น ms (จำนวนเต็มทั้งหมด เพื่อให้สองฝั่งคำนวณตรงกัน) */
export type Move = [mx: number, mz: number, dt: number];
export type PartyAct = { a: 'invite'; name: string } | { a: 'accept' | 'decline'; id: string } | { a: 'leave' } | { a: 'kick' | 'lead'; id: string };
export type GuildAct = { a: 'create' | 'invite'; name: string } | { a: 'accept' | 'decline' | 'kick' | 'lead'; id: string } | { a: 'leave' } | { a: 'rank'; id: string; rank: 'officer' | 'member' } | { a: 'notice'; text: string };
export type ClientMsg =
  | { t: 'hello'; v: number; token: string }
  | { t: 'mv'; s: number; m: Move[] }
  | { t: 'cmd'; n: number; c: Cmd }
  | { t: 'ch'; n: number; to: number }
  | { t: 'chat'; to: ChatScope; m: string }
  | { t: 'quick'; to: ChatScope; q: string }
  | { t: 'emote'; e: string }
  | { t: 'party'; n: number; act: PartyAct }
  | { t: 'guild'; n: number; act: GuildAct }
  | { t: 'ping'; c: number };
export interface ChannelInfo { id: number; n: number; max: number }
export interface PartyMember { id: string; name: string; cls: string; lv: number; hp: number; maxHp: number; sp: number; maxSp: number; x: number; z: number; ch: number; on: boolean }
export interface PartyState { id: string; leader: string; members: PartyMember[]; share: { exp: boolean; loot: string } }
export interface GuildMember { id: string; name: string; rank: Rank; lv: number; on: boolean }
export interface GuildState { id: string; name: string; notice: string; lv: number; exp: number; need: number; cap: number; members: GuildMember[] }
export interface ChatLine { scope: ChatScope | 'system' | 'loot'; from?: string; id?: string; m: string; at: number; /** รหัสประโยคสำเร็จรูป ผู้รับเห็นเป็นภาษาของตัวเอง */ q?: string }
export type PlayerRow = [id: string, x: number, z: number, dir: number, hp: number, flags: number];
export type MobRow = [id: string, x: number, z: number, dir: number, hp: number, flags: number];
export interface SelfRow { x: number; z: number; hp: number; sp: number; tp: number; tg: string | null; dead: boolean }
export interface Snap {
  t: 'snap'; at: number; a: number; me: SelfRow; p?: PlayerRow[]; m?: MobRow[]; g?: string[];
  /** ข้อมูลที่แทบไม่เปลี่ยน ส่งครั้งแรกที่เห็นหรือเมื่อเปลี่ยน */
  pm?: Record<string, [name: string, cls: string, lv: number, guild: string, look?: CharLook]>; mm?: Record<string, [kind: string, maxHp: number]>;
  b?: Record<string, number>; c?: Record<string, number>; ev?: GameEvent[];
}
export type ServerMsg =
  | { t: 'welcome'; id: string; ch: Character; at: number; channel: number; channels: ChannelInfo[]; testJob: boolean; market: string }
  | Snap
  | { t: 'self'; ch: Partial<Character> }
  | { t: 'res'; n: number; r: Result }
  | { t: 'moved'; channel: number; channels: ChannelInfo[]; at: number }
  | { t: 'chat'; l: ChatLine }
  | { t: 'party'; p: PartyState | null }
  | { t: 'guild'; g: GuildState | null }
  | { t: 'invite'; kind: 'party' | 'guild'; id: string; from: string; name: string }
  | { t: 'emote'; id: string; e: string }
  | { t: 'market'; mode: string }
  | { t: 'kick'; why: string }
  | { t: 'pong'; c: number; at: number };
export type { BotConfig, Character, Cmd, GameEvent, Result };
export const F_MOVING = 1, F_DEAD = 2, F_DRONE = 4, F_WEAK = 8, F_STUN = 16;
