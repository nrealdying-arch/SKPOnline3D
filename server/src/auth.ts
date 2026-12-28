import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { checkEmail, checkPassword } from '../../shared/protocol/account.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import type { Mailer } from './mailer.ts';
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
/** การระงับแบบไม่มีกำหนด */
export const FOREVER = 8.64e15;
/** กันเดารหัส: ผิดครบกำหนดต่ออีเมล+IP แล้วล็อก และมีเพดานรวมต่ออีเมลกันการเดาจากหลาย IP */
class Guard {
  private m = new Map<string, { n: number; at: number; until: number }>(); private win: number;
  constructor(win: number) { this.win = win; }
  check(k: string) { const q = this.m.get(k), left = (q?.until ?? 0) - Date.now(); if (left > 0) throw new AuthError('login_locked', Math.ceil(left / 1000)); }
  /** คืน true เมื่อครั้งนี้ทำให้ล็อก */
  fail(k: string, max: number) { const now = Date.now(); if (this.m.size > 5000) for (const [a, v] of this.m) if (v.until < now && now - v.at > this.win) this.m.delete(a); let q = this.m.get(k); if (!q || now - q.at > this.win) this.m.set(k, q = { n: 0, at: now, until: 0 }); if (++q.n < max) return false; q.n = 0; q.at = now; q.until = now + this.win; return true; }
  clear(k: string) { this.m.delete(k); }
}
export interface User { id: string; email: string | null; verified: boolean }
/** ผู้ใช้หนึ่งคนมีได้หลายตัวละคร ล็อกอินด้วยอีเมล หรือเป็น Guest ที่ผูกกับรหัสสุ่มของเครื่อง */
export class Users {
  private db: Db; private cfg: Config; private tries: Guard; private signups: Guard; private mails: Guard; private lastMail = new Map<string, number>(); readonly mailer: Mailer | null; private dummy = hashPassword(randomBytes(12).toString('hex'));
  constructor(db: Db, cfg: Config, mailer: Mailer | null) { this.db = db; this.cfg = cfg; this.mailer = mailer; this.mails = new Guard(3600e3); this.tries = new Guard(cfg.loginLockMs); this.signups = new Guard(3600e3); }
  private device(c: unknown) { return typeof c === 'string' && /^[\w-]{32,100}$/.test(c) ? hash(c) : null; }
  private log(actor: string, action: string, ip: string, detail?: string) { this.db.audit({ at: Date.now(), actor, action, ip, detail }); }
  /** token ของบัญชี: ฐานข้อมูลเก็บเฉพาะ hash ยกเลิกได้ทันที */
  private open(user: string, keep: boolean) { const token = randomBytes(32).toString('base64url'); this.db.addSession(hash(token), user, Date.now() + (keep ? this.cfg.rememberMs : this.cfg.sessionMs)); return token; }
  session(token: string): User | null { if (!token) return null; const s = this.db.session(hash(token)); if (!s) return null; if (s.exp < Date.now()) { this.db.dropSession(hash(token)); return null; } if (s.suspended > Date.now()) return null; return { id: s.user, email: s.email, verified: s.verified > 0 }; }
  /** บอกเหตุผลเฉพาะหลังพิสูจน์แล้วว่าเป็นเจ้าของ */
  private allowed(id: string) { const u = this.db.user(id); if (u && u.suspended > Date.now()) throw new AuthError('suspended', u.suspended >= FOREVER ? undefined : Math.ceil((u.suspended - Date.now()) / 1000)); }
  logout(token: string) { this.db.dropSession(hash(token)); }
  logoutAll(user: string, ip: string) { this.db.dropUserSessions(user); this.log(user, 'LOGOUT_ALL', ip); }
  /** จำกัดต่ออีเมล: เว้นระยะ และมีเพดานต่อชั่วโมง กันใช้เซิร์ฟเวอร์ถล่มกล่องจดหมายคนอื่น */
  private mail(user: string, email: string, kind: 'verify' | 'reset'): boolean {
    if (!this.mailer) return false; const k = kind + '|' + user, now = Date.now(); if (now - (this.lastMail.get(k) ?? 0) < this.cfg.mailGapMs) return false; try { this.mails.check(k); } catch { return false; } this.mails.fail(k, this.cfg.mailPerHour);
    if (this.lastMail.size > 5000) for (const [q, t] of this.lastMail) if (now - t > this.cfg.mailGapMs) this.lastMail.delete(q); this.lastMail.set(k, now); const token = randomBytes(32).toString('base64url'), h = hash(token), ttl = kind === 'verify' ? this.cfg.verifyMs : this.cfg.resetMs; this.db.addMailToken(h, user, kind, email, now + ttl);
    // token อยู่หลัง # เบราว์เซอร์จึงไม่ส่งไปกับคำขอหน้าเว็บหรือ Referer
    const link = `${this.cfg.publicUrl}#${kind}=${token}`, span = ttl >= 3600e3 ? [`${Math.round(ttl / 3600e3)} ชั่วโมง`, `${Math.round(ttl / 3600e3)} hours`] : [`${Math.round(ttl / 60_000)} นาที`, `${Math.round(ttl / 60_000)} minutes`];
    const [subject, th, en] = kind === 'verify' ? ['ยืนยันอีเมล SKP Online 3D', 'กดลิงก์นี้เพื่อยืนยันอีเมลของบัญชีเกม', 'Open this link to confirm the email of your game account'] : ['ตั้งรหัสผ่านใหม่ SKP Online 3D', 'กดลิงก์นี้เพื่อตั้งรหัสผ่านใหม่', 'Open this link to set a new password'];
    this.mailer.send({ to: email, subject, key: h, text: `${th} (ใช้ได้ ${span[0]})\n${en} (valid for ${span[1]})\n\n${link}\n\nถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร / If you did not ask for this, ignore it.` }).catch(e => console.error('mail', kind, (e as Error).message)); return true;
  }
  sendVerify(u: User, ip: string) { if (!u.email) throw new AuthError('bad_email'); if (u.verified) throw new AuthError('verified'); if (!this.mailer) throw new AuthError('mail_off'); if (!this.mail(u.id, u.email, 'verify')) throw new AuthError('mail_wait'); this.log(u.id, 'VERIFY_SEND', ip); }
  verify(token: unknown, ip: string) { const h = typeof token === 'string' ? hash(token) : '', t = this.db.mailToken(h, 'verify'); if (!t) throw new AuthError('bad_link'); this.db.tx(() => { this.db.dropMailTokens(t.user, 'verify'); this.db.setVerified(t.user); }); this.log(t.user, 'VERIFY', ip); return t.email; }
  /** ตอบเหมือนกันทุกกรณี หน้าเว็บจึงใช้เช็กไม่ได้ว่าอีเมลไหนมีบัญชี */
  forgot(emailRaw: unknown, ip: string) { if (!this.mailer) throw new AuthError('mail_off'); const email = checkEmail(emailRaw); if (!email) throw new AuthError('bad_email'); try { this.mails.check('ip|' + ip); } catch { throw new AuthError('rate_limited'); } this.mails.fail('ip|' + ip, this.cfg.mailPerHour * 4); const u = this.db.userByEmail(email); if (u && this.mail(u.id, email, 'reset')) this.log(u.id, 'RESET_ASK', ip); }
  async reset(token: unknown, pass: unknown, ip: string) {
    const h = typeof token === 'string' ? hash(token) : '', t = this.db.mailToken(h, 'reset'); if (!t) throw new AuthError('bad_link'); const bad = checkPassword(pass, t.email); if (bad) throw new AuthError(bad); const p = await hashPassword(pass as string);
    this.db.tx(() => { if (!this.db.mailToken(h, 'reset')) throw new AuthError('bad_link'); this.db.dropMailTokens(t.user, 'reset'); this.db.setPass(t.user, p); this.db.setVerified(t.user); this.db.dropUserSessions(t.user); }); this.tries.clear(t.email); this.tries.clear(t.email + '|' + ip); this.log(t.user, 'RESET', ip); return { id: t.user, email: t.email };
  }
  async guest(credential: unknown, ip: string) { const d = this.device(credential); if (!d) throw new AuthError('credential'); let u = this.db.findLogin('device', d); if (!u) { u = 'u_' + randomBytes(9).toString('base64url'); this.db.createUser(u, null, null, d); this.log(u, 'GUEST', ip); } this.allowed(u); return { token: this.open(u, false), email: null }; }
  /** สมัคร: ถ้าเครื่องนี้มี Guest อยู่ ใส่อีเมลให้บัญชีเดิม ตัวละครจึงไม่ถูกคัดลอกหรือย้ายเลย */
  async register(emailRaw: unknown, pass: unknown, device: unknown, keep: boolean, ip: string) {
    const email = checkEmail(emailRaw); if (!email) throw new AuthError('bad_email'); const bad = checkPassword(pass, email); if (bad) throw new AuthError(bad); this.signups.check(ip);
    if (this.db.userByEmail(email)) { this.signups.fail(ip, this.cfg.signupsPerHour); throw new AuthError('email_taken'); } const h = await hashPassword(pass as string), d = this.device(device), was = d && this.db.findLogin('device', d); if (was) this.allowed(was);
    const id = this.db.tx(() => {   // ตรวจซ้ำใน transaction เพราะระหว่าง hash อาจมีคนสมัครอีเมลเดียวกัน
      if (this.db.userByEmail(email)) throw new AuthError('email_taken'); const g = d && this.db.findLogin('device', d); if (g) { this.db.upgradeUser(g, email, h); return g; } const u = 'u_' + randomBytes(9).toString('base64url'); this.db.createUser(u, email, h, null); return u;
    }); this.signups.fail(ip, this.cfg.signupsPerHour); this.log(id, 'REGISTER', ip); this.mail(id, email, 'verify'); return { id, token: this.open(id, keep), email };
  }
  async login(emailRaw: unknown, pass: unknown, device: unknown, keep: boolean, ip: string) {
    const email = checkEmail(emailRaw); if (!email || typeof pass !== 'string' || pass.length > 128) throw new AuthError('bad_login'); const k = email + '|' + ip; this.tries.check(k); this.tries.check(email);
    const u = this.db.userByEmail(email), good = await verifyPassword(pass, u?.pass ?? await this.dummy); this.tries.check(k); this.tries.check(email);   // อีเมลที่ไม่มีใช้เวลาเท่ากัน จึงเดาไม่ได้ว่ามีบัญชีไหม
    if (!u || !good) { const lock = this.tries.fail(k, this.cfg.loginFails), all = this.tries.fail(email, this.cfg.loginFails * 5); this.log(u?.id ?? 'unknown', lock || all ? 'LOGIN_LOCK' : 'LOGIN_FAIL', ip); throw new AuthError('bad_login'); }
    this.tries.clear(k); this.allowed(u.id); this.log(u.id, 'LOGIN', ip); const d = this.device(device), g = d && this.db.findLogin('device', d); return { id: u.id, token: this.open(u.id, keep), email, guest: g ? this.db.characters(g).length : 0 };
  }
  /** ย้ายตัวละคร Guest เข้าบัญชี: เปลี่ยนเจ้าของใน transaction เดียว ไม่มีการคัดลอก ทำซ้ำจึงไม่ได้ของเพิ่ม */
  link(user: User, device: unknown, slots: number, ip: string): { from: string; moved: number } {
    const d = this.device(device), g = d && this.db.findLogin('device', d); if (!user.email || !g || g === user.id) throw new AuthError('no_guest'); this.allowed(g);
    const moved = this.db.tx(() => { const n = this.db.characters(g).length; if (this.db.characters(user.id).length + n > slots) throw new AuthError('slots_full'); this.db.moveCharacters(g, user.id); this.db.dropUserSessions(g); this.db.dropLogins(g); return n; }); this.log(user.id, 'LINK_GUEST', ip, `${g} ${moved}`); return { from: g, moved };
  }
}
