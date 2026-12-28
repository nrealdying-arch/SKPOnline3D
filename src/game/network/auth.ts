import { local, session } from '../core/store.ts';
import type { CharSummary } from '../../../shared/protocol/account.ts';
import type { CharLook } from '../types.ts';
/** บัญชีบนเซิร์ฟเวอร์: อีเมล + รหัสผ่าน หรือ Guest (รหัสสุ่ม 256 บิตของเครื่องนี้ เซิร์ฟเวอร์เก็บเฉพาะ hash)
 *  token ของบัญชีอีเมลอยู่ใน sessionStorage หรือ localStorage เมื่อเลือก "อยู่ในระบบต่อ" ส่วน token เข้าเล่นอยู่ในหน่วยความจำของแท็บเท่านั้น
 *  รหัสผ่านไม่ถูกเก็บในเครื่องเลย */
const DEVICE = 'skp-online-device', USER = 'skp-online-user';
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const WS_URL = (() => { const v = import.meta.env.VITE_WS_URL ?? ''; if (!v) return ''; try { const u = new URL(v); if (u.pathname === '/') u.pathname = '/ws'; return u.href; } catch { console.warn('VITE_WS_URL is not a valid address'); return ''; } })();
export const onlineConfigured = !!(API_URL && WS_URL);
export const hasDevice = () => !!local.getItem(DEVICE);
const newSecret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
/** เซิร์ฟเวอร์ตอบปฏิเสธ (ต่างจากเน็ตหลุดซึ่งเป็น error ชนิดอื่น) */
export class Refused extends Error { err: string; wait: number; constructor(err: string, wait = 0) { super(err); this.err = err; this.wait = wait; } }
export class Auth {
  /** สิทธิ์เข้าเล่นของตัวละครที่เลือก ใช้กับ WebSocket และตลาด */
  token = ''; email: string | null = null; verified = false; /** เซิร์ฟเวอร์ส่งอีเมลได้ */ mail = false; slots = 4; rows: CharSummary[] = []; private user = ''; private char = '';
  get signedIn() { return !!this.user; }
  private async call<T = object>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await fetch(API_URL + path, { method, headers: this.user ? { authorization: 'Bearer ' + this.user } : {}, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(9000) }), j = await r.json() as T & { ok: boolean; err?: string; wait?: number };
    if (!j.ok) { if (j.err === 'auth') this.forget(); throw new Refused(j.err ?? 'server', j.wait); } return j;
  }
  private forget() { this.user = this.token = ''; this.email = null; this.rows = []; local.removeItem(USER); session.removeItem(USER); }
  /** กลับเข้าบัญชีเดิมของเครื่องนี้ คืน false ถ้าต้องล็อกอิน */
  async resume(): Promise<boolean> {
    this.user = session.getItem(USER) ?? local.getItem(USER) ?? ''; if (this.user) try { await this.refresh(); return true; } catch (e) { if (!(e instanceof Refused)) throw e; if (e.err !== 'auth') throw e; return false; }
    if (!hasDevice()) { if (!(await fetch(API_URL + '/healthz', { signal: AbortSignal.timeout(7000) })).ok) throw new Error('server'); return false; }   // เซิร์ฟเวอร์ปิดอยู่: ให้ผู้เรียกสลับไปออฟไลน์ แทนที่จะให้กรอกฟอร์มเก้อ
    await this.guest(); if (this.rows.length) return true; this.user = ''; return false;
  }
  async guest() { const fresh = !hasDevice(), secret = local.getItem(DEVICE) ?? newSecret(); this.user = ''; const r = await this.call<{ token: string }>('POST', '/api/auth/login', { provider: 'device', credential: secret }); if (fresh) local.setItem(DEVICE, secret); this.user = r.token; await this.refresh(); }
  private async enter(r: { token: string; email: string }, keep: boolean) { this.user = r.token; this.email = r.email; local.removeItem(USER); session.removeItem(USER); (keep ? local : session).setItem(USER, r.token); await this.refresh(); }
  /** bring = ให้ตัวละคร Guest ของเครื่องนี้กลายเป็นของบัญชีใหม่ */
  async register(email: string, password: string, keep: boolean, bring: boolean) { const device = bring ? local.getItem(DEVICE) ?? undefined : undefined, r = await this.call<{ token: string; email: string }>('POST', '/api/auth/register', { email, password, keep, device }); if (device) local.removeItem(DEVICE); await this.enter(r, keep); }
  async login(email: string, password: string, keep: boolean) { await this.enter(await this.call('POST', '/api/auth/login', { email, password, keep }), keep); }
  async link() { const r = await this.call<{ moved: number }>('POST', '/api/auth/link', { device: local.getItem(DEVICE) }).catch(e => { if (e instanceof Refused && e.err === 'no_guest') local.removeItem(DEVICE); throw e; }); local.removeItem(DEVICE); await this.refresh(); return r.moved; }
  async logout() { try { await this.call('POST', '/api/auth/logout'); } catch { /* ออกจากเครื่องนี้ได้แม้เน็ตหลุด */ } this.forget(); }
  /** ออกทุกเครื่องรวมเครื่องนี้: ต้องสำเร็จบนเซิร์ฟเวอร์จริงจึงถือว่าออกแล้ว */
  async logoutAll() { await this.call('POST', '/api/auth/logout-all'); this.forget(); }
  async forgot(email: string) { await this.call('POST', '/api/auth/forgot', { email }); }
  async reset(token: string, password: string) { const r = await this.call<{ email: string }>('POST', '/api/auth/reset', { token, password }); this.forget(); return r.email; }
  async verify(token: string) { return (await this.call<{ email: string }>('POST', '/api/auth/verify', { token })).email; }
  async sendVerify() { await this.call('POST', '/api/auth/verify/send'); }
  async refresh() { const r = await this.call<{ email: string | null; verified: boolean; mail: boolean; slots: number; rows: CharSummary[] }>('GET', '/api/characters'); this.email = r.email; this.verified = r.verified; this.mail = r.mail; this.slots = r.slots; this.rows = r.rows; }
  async create(name: string, cls: string, look: CharLook) { const r = await this.call<{ id: string }>('POST', '/api/characters', { name, cls, look }); await this.refresh(); return r.id; }
  async remove(id: string, name: string) { await this.call('POST', `/api/characters/${id}/delete`, { name }); await this.refresh(); }
  async play(id: string) { this.char = id; this.token = (await this.call<{ token: string }>('POST', `/api/characters/${id}/play`)).token; }
  /** สิทธิ์เข้าเล่นหาย (เช่น เซิร์ฟเวอร์รีสตาร์ต): ขอใหม่ให้ตัวละครเดิม */
  async renew() { try { await this.play(this.char); } catch (e) { if (!(e instanceof Refused) || e.err !== 'auth' || !hasDevice() || this.email) throw e; const id = this.char; await this.guest(); await this.play(id); } }
}
