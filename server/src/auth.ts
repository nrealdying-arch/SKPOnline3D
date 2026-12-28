import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { checkEmail, checkPassword } from '../../shared/protocol/account.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
export const hash = (s: string) => createHash('sha256').update(s).digest('base64url');
const LOG_N = 15, R = 8, P = 3, MAX_JOBS = 2, MAX_QUEUE = 40;   // ~32 MB ต่อครั้ง จำกัดงานพร้อมกันกันแรมหมด
let jobs = 0; const queue: (() => void)[] = [];
async function derive(pass: string, salt: Buffer, n = LOG_N, r = R, p = P): Promise<Buffer> {
  if (jobs >= MAX_JOBS) { if (queue.length >= MAX_QUEUE) throw new AuthError('busy'); await new Promise<void>(ok => queue.push(ok)); } else jobs++;
  try { return await new Promise((ok, no) => scrypt(pass.normalize('NFKC'), salt, 32, { N: 2 ** n, r, p, maxmem: 256 * 2 ** n * r }, (e, k) => e ? no(e) : ok(k))); } finally { const next = queue.shift(); if (next) next(); else jobs--; }
}
/** รูปแบบที่เก็บ: scrypt$log2N$r$p$salt$hash (salt ต่างกันทุกบัญชี) */
export async function hashPassword(pass: string) { const s = randomBytes(16); return `scrypt$${LOG_N}$${R}$${P}$${s.toString('base64url')}$${(await derive(pass, s)).toString('base64url')}`; }
export async function verifyPassword(pass: string, stored: string) { const [, n, r, p, s, h] = stored.split('$'), want = Buffer.from(h, 'base64url'); return timingSafeEqual(await derive(pass, Buffer.from(s, 'base64url'), +n, +r, +p), want); }
export class AuthError extends Error { err: string; wait?: number; constructor(err: string, wait?: number) { super(err); this.err = err; this.wait = wait; } }
/** กันเดารหัส: ผิดครบกำหนดต่ออีเมล+IP แล้วล็อก และมีเพดานรวมต่ออีเมลกันการเดาจากหลาย IP */
class Guard {
  private m = new Map<string, { n: number; at: number; until: number }>(); private win: number;
  constructor(win: number) { this.win = win; }
  check(k: string) { const q = this.m.get(k), left = (q?.until ?? 0) - Date.now(); if (left > 0) throw new AuthError('login_locked', Math.ceil(left / 1000)); }
  /** คืน true เมื่อครั้งนี้ทำให้ล็อก */
  fail(k: string, max: number) { const now = Date.now(); if (this.m.size > 5000) for (const [a, v] of this.m) if (v.until < now && now - v.at > this.win) this.m.delete(a); let q = this.m.get(k); if (!q || now - q.at > this.win) this.m.set(k, q = { n: 0, at: now, until: 0 }); if (++q.n < max) return false; q.n = 0; q.at = now; q.until = now + this.win; return true; }
  clear(k: string) { this.m.delete(k); }
}
export interface User { id: string; email: string | null }
/** ผู้ใช้หนึ่งคนมีได้หลายตัวละคร ล็อกอินด้วยอีเมล หรือเป็น Guest ที่ผูกกับรหัสสุ่มของเครื่อง */
export class Users {
  private db: Db; private cfg: Config; private tries: Guard; private signups: Guard; private dummy = hashPassword(randomBytes(12).toString('hex'));
  constructor(db: Db, cfg: Config) { this.db = db; this.cfg = cfg; this.tries = new Guard(cfg.loginLockMs); this.signups = new Guard(3600e3); }
  private device(c: unknown) { return typeof c === 'string' && /^[\w-]{32,100}$/.test(c) ? hash(c) : null; }
  private log(actor: string, action: string, ip: string, detail?: string) { this.db.audit({ at: Date.now(), actor, action, ip, detail }); }
  /** token ของบัญชี: ฐานข้อมูลเก็บเฉพาะ hash ยกเลิกได้ทันที */
  private open(user: string, keep: boolean) { const token = randomBytes(32).toString('base64url'); this.db.addSession(hash(token), user, Date.now() + (keep ? this.cfg.rememberMs : this.cfg.sessionMs)); return token; }
  session(token: string): User | null { if (!token) return null; const s = this.db.session(hash(token)); if (!s) return null; if (s.exp < Date.now()) { this.db.dropSession(hash(token)); return null; } return { id: s.user, email: s.email }; }
  logout(token: string) { this.db.dropSession(hash(token)); }
  async guest(credential: unknown, ip: string) { const d = this.device(credential); if (!d) throw new AuthError('credential'); let u = this.db.findLogin('device', d); if (!u) { u = 'u_' + randomBytes(9).toString('base64url'); this.db.createUser(u, null, null, d); this.log(u, 'GUEST', ip); } return { token: this.open(u, false), email: null }; }
  /** สมัคร: ถ้าเครื่องนี้มี Guest อยู่ ใส่อีเมลให้บัญชีเดิม ตัวละครจึงไม่ถูกคัดลอกหรือย้ายเลย */
  async register(emailRaw: unknown, pass: unknown, device: unknown, keep: boolean, ip: string) {
    const email = checkEmail(emailRaw); if (!email) throw new AuthError('bad_email'); const bad = checkPassword(pass, email); if (bad) throw new AuthError(bad); this.signups.check(ip);
    if (this.db.userByEmail(email)) { this.signups.fail(ip, this.cfg.signupsPerHour); throw new AuthError('email_taken'); } const h = await hashPassword(pass as string), d = this.device(device);
    const id = this.db.tx(() => {   // ตรวจซ้ำใน transaction เพราะระหว่าง hash อาจมีคนสมัครอีเมลเดียวกัน
      if (this.db.userByEmail(email)) throw new AuthError('email_taken'); const g = d && this.db.findLogin('device', d); if (g) { this.db.upgradeUser(g, email, h); return g; } const u = 'u_' + randomBytes(9).toString('base64url'); this.db.createUser(u, email, h, null); return u;
    }); this.signups.fail(ip, this.cfg.signupsPerHour); this.log(id, 'REGISTER', ip); return { id, token: this.open(id, keep), email };
  }
  async login(emailRaw: unknown, pass: unknown, device: unknown, keep: boolean, ip: string) {
    const email = checkEmail(emailRaw); if (!email || typeof pass !== 'string' || pass.length > 128) throw new AuthError('bad_login'); const k = email + '|' + ip; this.tries.check(k); this.tries.check(email);
    const u = this.db.userByEmail(email), good = await verifyPassword(pass, u?.pass ?? await this.dummy); this.tries.check(k); this.tries.check(email);   // อีเมลที่ไม่มีใช้เวลาเท่ากัน จึงเดาไม่ได้ว่ามีบัญชีไหม
    if (!u || !good) { const lock = this.tries.fail(k, this.cfg.loginFails), all = this.tries.fail(email, this.cfg.loginFails * 5); this.log(u?.id ?? 'unknown', lock || all ? 'LOGIN_LOCK' : 'LOGIN_FAIL', ip); throw new AuthError('bad_login'); }
    this.tries.clear(k); this.log(u.id, 'LOGIN', ip); const d = this.device(device), g = d && this.db.findLogin('device', d); return { id: u.id, token: this.open(u.id, keep), email, guest: g ? this.db.characters(g).length : 0 };
  }
  /** ย้ายตัวละคร Guest เข้าบัญชี: เปลี่ยนเจ้าของใน transaction เดียว ไม่มีการคัดลอก ทำซ้ำจึงไม่ได้ของเพิ่ม */
  link(user: User, device: unknown, slots: number, ip: string): { from: string; moved: number } {
    const d = this.device(device), g = d && this.db.findLogin('device', d); if (!user.email || !g || g === user.id) throw new AuthError('no_guest');
    const moved = this.db.tx(() => { const n = this.db.characters(g).length; if (this.db.characters(user.id).length + n > slots) throw new AuthError('slots_full'); this.db.moveCharacters(g, user.id); this.db.dropUserSessions(g); this.db.dropLogins(g); return n; }); this.log(user.id, 'LINK_GUEST', ip, `${g} ${moved}`); return { from: g, moved };
  }
}
