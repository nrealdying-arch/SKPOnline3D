import { MONSTERS, WORLD } from '../data/index.ts';
import type { Session } from '../systems/session.ts';
/** มินิแมพ: ภาพมุมบนที่ bake ไว้ หมุนตามกล้อง + สีโซน + จุดมอน/NPC */
export class MiniMap {
  private img = new Image(); private c: CanvasRenderingContext2D; private bg = document.createElement('canvas'); private ready = false; range = 46;
  private b: { x0: number; z0: number; x1: number; z1: number };
  constructor(cv: HTMLCanvasElement, b: { x0: number; z0: number; x1: number; z1: number }) { this.b = b;
    cv.width = cv.height = 292; this.c = cv.getContext('2d')!; this.img.src = import.meta.env.BASE_URL + 'world/map.png';
    this.img.onload = () => { const g = this.bg, c = g.getContext('2d')!, s = this.img.width / (b.x1 - b.x0); g.width = this.img.width; g.height = this.img.height; c.drawImage(this.img, 0, 0); for (const z of WORLD.zones) { c.strokeStyle = z.color; c.lineWidth = 4; c.strokeRect((z.rect[0] - b.x0) * s, (z.rect[1] - b.z0) * s, (z.rect[2] - z.rect[0]) * s, (z.rect[3] - z.rect[1]) * s); if (z.safe) { c.globalAlpha = 0.22; c.fillStyle = z.color; c.fillRect((z.rect[0] - b.x0) * s, (z.rect[1] - b.z0) * s, (z.rect[2] - z.rect[0]) * s, (z.rect[3] - z.rect[1]) * s); c.globalAlpha = 1; } } this.ready = true; };
  }
  draw(s: Session, heading: number, dots: { x: number; z: number; c: string }[] = []) {
    const c = this.c, S = 292, k = S / 2 / this.range, me = s.me; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#9fb7c9'; c.fillRect(0, 0, S, S); c.translate(S / 2, S / 2); c.rotate(-heading); c.scale(k, k); c.translate(-me.x, -me.z);
    c.imageSmoothingEnabled = false; if (this.ready) c.drawImage(this.bg, this.b.x0, this.b.z0, this.b.x1 - this.b.x0, this.b.z1 - this.b.z0);
    const dot = (x: number, z: number, r: number, col: string) => { c.fillStyle = col; c.strokeStyle = '#1d2a44'; c.lineWidth = 0.35; c.beginPath(); c.arc(x, z, r, 0, 7); c.fill(); c.stroke(); };
    for (const m of s.mobs()) if (!m.dead) dot(m.x, m.z, MONSTERS[m.kind].boss ? 2.2 : 1.1, '#ff4d5e'); for (const n of WORLD.npcs) dot(n.x, n.z, 1.6, '#ffc93c'); for (const d of dots) dot(d.x, d.z, 1.4, d.c);
    c.translate(me.x, me.z); c.rotate(-me.dir + Math.PI); c.fillStyle = '#fff'; c.strokeStyle = '#e8437f'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(0, -3.2); c.lineTo(2.2, 2.4); c.lineTo(0, 1.3); c.lineTo(-2.2, 2.4); c.closePath(); c.fill(); c.stroke();
  }
}
