import { randomBytes } from 'node:crypto';
import { SLOTS_MAX, checkCharName, checkLook, checkStarter, type CharSummary } from '../../shared/protocol/account.ts';
import { hash } from './auth.ts';
import { migrate, newCharacter } from '../../src/game/systems/character.ts';
import type { Character, Result } from '../../src/game/types.ts';
import type { Db } from './db.ts';
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);   // ตัดวันตามเวลาไทย
export interface Account { id: string; ch: Character; channel: number; day: string; dayCoin: number; live: boolean; used: number }
/** สิทธิ์เข้าเล่นของตัวละครหนึ่งตัว (อยู่ในหน่วยความจำ) user = เจ้าของ */
export interface Session { account: string; user: string; key: string; exp: number }
/** เจ้าของข้อมูลตัวละครทุกตัวในหน่วยความจำ: หนึ่ง character_id มีแค่ก้อนเดียวเสมอ */
export class Accounts {
  private cache = new Map<string, Account>(); private sessions = new Map<string, Session>(); private byUser = new Map<string, string>(); private db: Db; private ttl: number;
  /** เข้าเล่นใหม่จากเจ้าของเดิม -> ตัดตัวเก่า */
  onReplaced: (account: string, why: string) => void = () => {};
  constructor(db: Db, ttl: number) { this.db = db; this.ttl = ttl; }
  get(id: string): Account | null {
    const a = this.cache.get(id); if (a) { a.used = Date.now(); return a; } const r = this.db.account(id); if (!r) return null;
    const ch = migrate(JSON.parse(r.ch)); if (!ch) throw new Error('unreadable character ' + id);
    const n: Account = { id, ch, channel: r.channel, day: r.day, dayCoin: r.day_coin, live: false, used: Date.now() }; this.cache.set(id, n); return n;
  }
  save(a: Account) { this.db.saveAccount(a.ch, a.channel, a.day, a.dayCoin); }
  saveLive() { this.db.tx(() => { for (const a of this.cache.values()) if (a.live) this.save(a); }); }
  /** ปล่อยตัวละครที่ออฟไลน์นานแล้วออกจากหน่วยความจำ (ทุกคำสั่งของคนออฟไลน์บันทึกทันทีอยู่แล้ว) */
  evict() { const old = Date.now() - 60_000; for (const [k, a] of this.cache) if (!a.live && a.used < old) this.cache.delete(k); for (const [k, s] of this.sessions) if (s.exp < Date.now()) this.drop(k); }
  private drop(key: string) { const s = this.sessions.get(key); this.sessions.delete(key); if (s && this.byUser.get(s.user) === key) this.byUser.delete(s.user); }
  list(user: string): CharSummary[] { return this.db.characters(user).map(id => { const { name, cls, lv, jobLv, coin, look } = this.get(id)!.ch; return { id, name, cls, lv, jobLv, coin, look }; }); }
  create(user: string, b: Record<string, unknown>): Result {
    const n = checkCharName(b.name); if ('err' in n) return { ok: false, err: n.err }; if (!checkStarter(b.cls)) return { ok: false, err: 'bad_input' }; const look = checkLook(b.look); if (!look) return { ok: false, err: 'bad_input' };
    if (this.db.characters(user).length >= SLOTS_MAX) return { ok: false, err: 'slots_full' }; if (this.db.nameTaken(n.name)) return { ok: false, err: 'name_taken' }; const ch = newCharacter(n.name, b.cls, look); ch.id = randomBytes(9).toString('base64url'); this.db.createCharacter(ch, user); return { ok: true, id: ch.id };
  }
  owns(user: string, id: string) { return this.db.owner(id) === user; }
  /** หนึ่งเจ้าของเล่นได้ทีละตัว: เข้าเล่นใหม่จะตัดหน้าจอเก่าและยกเลิก token เก่าเสมอ */
  play(user: string, id: string) { this.revoke(user); const token = randomBytes(32).toString('base64url'), key = hash(token); this.sessions.set(key, { account: id, user, key, exp: Date.now() + this.ttl }); this.byUser.set(user, key); return token; }
  /** ยกเลิกสิทธิ์เข้าเล่นของเจ้าของ (ระบุตัวละครได้) */
  revoke(user: string, only?: string, why = 'other_session') { const old = this.byUser.get(user), s = old && this.sessions.get(old); if (s && (!only || s.account === only)) { this.drop(old!); this.onReplaced(s.account, why); } }
  forget(id: string) { this.cache.delete(id); }
  session(token: string): Session | null { const s = this.sessions.get(hash(token)); if (!s) return null; if (s.exp < Date.now()) { this.drop(s.key); return null; } return s; }
  touch(s: Session) { s.exp = Date.now() + this.ttl; }
  roll(a: Account) { const d = today(); if (a.day !== d) { a.day = d; a.dayCoin = 0; } }
}
