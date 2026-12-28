import * as THREE from 'three';
import { gfx, pixelRatio } from '../core/gfx.ts';
/** เลเยอร์ 2D ใบเดียว: ป้ายชื่อ แถบ HP และตัวเลขดาเมจ (ไม่สร้าง DOM/texture ต่อชิ้น) */
export interface Tag { x: number; y: number; z: number; name?: string; color?: string; sub?: string; hp?: number; hpColor?: string; w?: number; mark?: boolean; bubble?: string }
interface Float { x: number; y: number; z: number; txt: string; color: string; size: number; t: number; dx: number }
const FONT = 'Anuphan, "Noto Sans Thai", system-ui, sans-serif';
export class Overlay {
  private c: CanvasRenderingContext2D; private w = 1; private h = 1; private r = 1; private fl: Float[] = []; private v = new THREE.Vector3(); private cv: HTMLCanvasElement;
  constructor(cv: HTMLCanvasElement) { this.cv = cv; this.c = cv.getContext('2d')!; }
  resize(w: number, h: number) { this.r = pixelRatio(devicePixelRatio, gfx.cur); this.w = w; this.h = h; this.cv.width = w * this.r; this.cv.height = h * this.r; }
  float(x: number, y: number, z: number, txt: string, kind: 'hit' | 'crit' | 'miss' | 'hurt' | 'heal' | 'sp' | 'exp' | 'level') {
    const S = { hit: ['#ffffff', 19], crit: ['#ffc400', 28], miss: ['#c9d3de', 15], hurt: ['#ff5a5a', 19], heal: ['#53e07f', 18], sp: ['#6cc5ff', 16], exp: ['#d6b3ff', 14], level: ['#ffe45c', 32] }[kind] as [string, number];
    if (this.fl.length >= gfx.cur.floats) this.fl.shift(); this.fl.push({ x, y, z, txt, color: S[0], size: S[1], t: 0, dx: (Math.random() - 0.5) * 34 });
  }
  private at(cam: THREE.Camera, x: number, y: number, z: number): [number, number] | null { const v = this.v.set(x, y, z).project(cam); if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.15) return null; return [(v.x + 1) / 2 * this.w, (1 - v.y) / 2 * this.h]; }
  private text(s: string, x: number, y: number, size: number, color: string, weight = 600) { const c = this.c; c.font = `${weight} ${size}px ${FONT}`; c.lineWidth = Math.max(3, size / 5); c.strokeStyle = 'rgba(20,28,44,.85)'; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y); }
  /** กล่องคำพูดเหนือหัว: อีโมตตัวใหญ่ ข้อความตัดให้สั้น */
  private bubble(s: string, x: number, y: number) { const c = this.c, big = [...s].length <= 2, size = big ? 26 : 13; c.font = `600 ${size}px ${FONT}`; const w = c.measureText(s).width + (big ? 14 : 18), H = big ? 38 : 26; c.fillStyle = 'rgba(255,255,255,.96)'; c.beginPath(); c.roundRect(x - w / 2, y - H, w, H, 9); c.moveTo(x - 5, y - 0.5); c.lineTo(x, y + 6); c.lineTo(x + 5, y - 0.5); c.fill(); c.fillStyle = '#22304a'; c.fillText(s, x, y - (big ? 10 : 8.5)); }
  draw(cam: THREE.Camera, tags: Tag[], dt: number) {
    const c = this.c; c.setTransform(this.r, 0, 0, this.r, 0, 0); c.clearRect(0, 0, this.w, this.h); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    const says: [string, number, number][] = [];
    for (const g of tags) {
      const p = this.at(cam, g.x, g.y, g.z); if (!p) continue; let [x, y] = p; x = Math.round(x); y = Math.round(y);
      if (g.hp !== undefined) { const w = g.w ?? 46; c.fillStyle = 'rgba(20,28,44,.8)'; c.fillRect(x - w / 2 - 1.5, y - 7.5, w + 3, 8); c.fillStyle = g.hpColor ?? '#ff5d6c'; c.fillRect(x - w / 2, y - 6, w * Math.max(0, Math.min(1, g.hp)), 5); y -= 12; }
      if (g.name) { this.text(g.name, x, y, 13, g.color ?? '#fff'); y -= 16; }
      if (g.sub) { this.text(g.sub, x, y, 12, '#ffe08a'); y -= 16; }
      if (g.bubble) says.push([g.bubble, x, y - 4]);
      if (g.mark) { c.fillStyle = '#ff4f81'; c.beginPath(); c.moveTo(x - 7, y - 10); c.lineTo(x + 7, y - 10); c.lineTo(x, y - 1); c.fill(); }
    }
    for (const b of says) this.bubble(...b); // วาดหลังป้ายชื่อทั้งหมด จึงไม่ถูกทับ
    let n = 0; for (const f of this.fl) { f.t += dt; const L = f.size > 30 ? 1.6 : 0.9; if (f.t > L) continue; this.fl[n++] = f; const p = this.at(cam, f.x, f.y, f.z); if (!p) continue; const k = f.t / L; c.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1; const pop = f.t < 0.12 ? 1.5 - f.t / 0.12 * 0.5 : 1; this.text(f.txt, p[0] + f.dx * k, p[1] - k * 54, Math.round(f.size * pop), f.color, 700); c.globalAlpha = 1; } this.fl.length = n;
  }
}
