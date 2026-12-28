import { local } from '../core/store.ts';
/** ตัวตนของเครื่องนี้ (โหมด Guest): รหัสสุ่ม 256 บิตเก็บในเบราว์เซอร์ เซิร์ฟเวอร์เก็บเฉพาะ hash
 *  token ของรอบการเล่นอยู่ในหน่วยความจำของแท็บเท่านั้น วันหลังเพิ่ม Google/Apple โดยส่ง provider + ID token แทน */
const KEY = 'skp-online-device';
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
export const WS_URL = (() => { const v = import.meta.env.VITE_WS_URL ?? ''; if (!v) return ''; try { const u = new URL(v); if (u.pathname === '/') u.pathname = '/ws'; return u.href; } catch { console.warn('VITE_WS_URL is not a valid address'); return ''; } })();
export const onlineConfigured = !!(API_URL && WS_URL);
export const hasDevice = () => !!local.getItem(KEY);
function deviceSecret() { let s = local.getItem(KEY); if (!s) { s = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, ''); local.setItem(KEY, s); } return s; }
export class Auth {
  token = '';
  async login(name = '') {
    const fresh = !hasDevice(), r = await fetch(API_URL + '/api/auth/login', { method: 'POST', body: JSON.stringify({ provider: 'device', credential: deviceSecret(), name }), signal: AbortSignal.timeout(7000) }).catch(e => { if (fresh) local.removeItem(KEY); throw e; }); const j = await r.json() as { ok: boolean; token: string; err?: string }; if (!j.ok) throw new Error(j.err); this.token = j.token;
  }
}
