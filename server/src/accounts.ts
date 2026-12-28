import { createHash, randomBytes } from 'node:crypto';
import { cleanName, isProfane } from '../../shared/protocol/chat.ts';
import { migrate, newCharacter } from '../../src/game/systems/character.ts';
import type { Character } from '../../src/game/types.ts';
import type { Db } from './db.ts';
export const hash = (s: string) => createHash('sha256').update(s).digest('base64url');
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);   // ตัดวันตามเวลาไทย
export interface Account { id: string; ch: Character; channel: number; day: string; dayCoin: number; live: boolean; used: number }
export interface Session { account: string; key: string; exp: number }
/** ผู้ให้บริการล็อกอิน: คืนรหัสผู้ใช้ที่ตรวจแล้ว เพิ่ม Google/Apple ได้โดยตรวจ ID token ที่นี่ */
export type Verifier = (credential: string) => Promise<string | null>;
/** เจ้าของข้อมูลตัวละครทุกตัวในหน่วยความจำ: หนึ่งบัญชีมี Character แค่ก้อนเดียวเสมอ */
export class Accounts {
  private cache = new Map<string, Account>(); private sessions = new Map<string, Session>(); private byAccount = new Map<string, string>(); private db: Db; private ttl: number;
  /** มีการล็อกอินใหม่ของบัญชีเดิม -> ตัดตัวเก่า */
  onReplaced: (account: string) => void = () => {};
  verifiers: Record<string, Verifier> = { device: async c => /^[\w-]{32,100}$/.test(c) ? hash(c) : null };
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
  private drop(key: string) { const s = this.sessions.get(key); this.sessions.delete(key); if (s && this.byAccount.get(s.account) === key) this.byAccount.delete(s.account); }
  async login(provider: string, credential: string, wanted: string): Promise<{ ok: true; token: string; account: Account; created: boolean } | { ok: false; err: string }> {
    const v = Object.hasOwn(this.verifiers, provider) ? this.verifiers[provider] : undefined; if (!v) return { ok: false, err: 'provider' }; const subject = await v(credential); if (!subject) return { ok: false, err: 'credential' };
    let id = this.db.findIdentity(provider, subject), created = false;
    if (!id) { const ch = newCharacter(this.freeName(wanted)); ch.id = randomBytes(9).toString('base64url'); this.db.createAccount(ch, provider, subject); id = ch.id; created = true; }
    const account = this.get(id)!, token = randomBytes(32).toString('base64url'), key = hash(token), old = this.byAccount.get(id); if (old) { this.drop(old); this.onReplaced(id); }
    this.sessions.set(key, { account: id, key, exp: Date.now() + this.ttl }); this.byAccount.set(id, key); return { ok: true, token, account, created };
  }
  private freeName(w: string) { let n = cleanName(w); if ([...n].length < 2 || isProfane(n)) n = 'นักเรียน'; if (!this.db.nameTaken(n)) return n; for (let i = 0; i < 200; i++) { const k = [...n].slice(0, 9).join('') + (10 + Math.floor(Math.random() * (i < 50 ? 990 : 99_990))); if (!this.db.nameTaken(k)) return k; } return 'P' + randomBytes(6).toString('hex'); }
  session(token: string): Session | null { const s = this.sessions.get(hash(token)); if (!s) return null; if (s.exp < Date.now()) { this.drop(s.key); return null; } return s; }
  touch(s: Session) { s.exp = Date.now() + this.ttl; }
  roll(a: Account) { const d = today(); if (a.day !== d) { a.day = d; a.dayCoin = 0; } }
}
