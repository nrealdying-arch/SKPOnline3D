import * as THREE from 'three';
import { CLASSES, LOOKS } from '../data/index.ts';
import type { CharLook } from '../types.ts';
import { ACTOR_MAT, ball, box, build, cyl, type Part } from './mesh.ts';
export interface Look { top: string; top2: string; hat: string; hair: string; bottom: string; pin?: string; tool: 'pen' | 'none' | 'broom' | 'basket' | 'gun' | 'bat' | 'mic' | 'pan' | 'tablet' | 'square' | 'kit' | 'wrench' | 'globe' }
type Dyed = Look & { pin: string };
export const STUDENT: Look = { top: '#ff86b6', top2: '#59b9f2', hat: '#59b9f2', hair: '#3a2419', bottom: '#27406e', tool: 'pen' };
/** ชุดตามสายอาชีพ */
export const classLook = (cls: string, look?: CharLook): Dyed => { const l = { pin: 'none', ...STUDENT, ...(CLASSES[cls] ?? CLASSES.novice).look } as Dyed; if (look) for (const k of ['top', 'hair', 'hat', 'pin'] as const) l[k] = LOOKS[k][look[k]] || l[k]; return l; };
const cache = new Map<string, THREE.BufferGeometry[]>();
export function geos(l: Look) {
  const key = JSON.stringify(l); let g = cache.get(key); if (g) return g; const skin = '#f6cfa9';
  const body = build([[box(0.3, 0.46, 0.32), l.top, 0.15, 0.78, 0], [box(0.3, 0.46, 0.32), l.top2, -0.15, 0.78, 0], [box(0.62, 0.14, 0.34), l.bottom, 0, 0.52, 0], [box(0.22, 0.08, 0.34), '#ffffff', 0, 1.0, 0.01], [box(0.36, 0.36, 0.14), '#f4a93c', 0, 0.8, -0.23], ...(l.pin && l.pin !== 'none' ? [[cyl(0.075, 0.075, 0.05, 6), l.pin, 0.17, 0.88, 0.175, Math.PI / 2] as Part] : [])]);
  const head = build([[ball(0.36, 1), skin, 0, 0.3, 0], [new THREE.SphereGeometry(0.385, 8, 5, 0, 6.3, 0, 1.75), l.hair, 0, 0.32, -0.04, -0.25], ...(l.hat === 'none' ? [] : [[new THREE.SphereGeometry(0.4, 8, 4, 0, 6.3, 0, 1.25), l.hat, 0, 0.38, 0], [box(0.44, 0.04, 0.26), l.hat, 0, 0.47, 0.38, 0.1]] as Part[]), [box(0.07, 0.11, 0.04), '#2b1a14', 0.13, 0.27, 0.335], [box(0.07, 0.11, 0.04), '#2b1a14', -0.13, 0.27, 0.335], [box(0.08, 0.04, 0.03), '#f59aa6', 0.22, 0.17, 0.29], [box(0.08, 0.04, 0.03), '#f59aa6', -0.22, 0.17, 0.29]]);
  const leg = build([[box(0.2, 0.3, 0.22), l.bottom, 0, -0.13, 0], [box(0.16, 0.16, 0.18), '#ffffff', 0, -0.33, 0], [box(0.21, 0.12, 0.32), '#2a2f3a', 0, -0.44, 0.04]]);
  const arm = (c: string, tool: boolean) => { const p: Part[] = [[box(0.16, 0.22, 0.2), c, 0, -0.08, 0], [box(0.13, 0.22, 0.15), skin, 0, -0.28, 0]];
    if (tool && l.tool === 'pen') p.push([cyl(0.05, 0.05, 0.8, 6), '#ffd23f', 0, -0.4, 0.32, Math.PI / 2], [new THREE.ConeGeometry(0.05, 0.16, 6), '#3a3a3a', 0, -0.4, 0.8, Math.PI / 2], [cyl(0.055, 0.055, 0.1, 6), '#ff6f9f', 0, -0.4, -0.12, Math.PI / 2]);
    if (tool && l.tool === 'gun') p.push([box(0.12, 0.14, 0.6), '#dfe8f2', 0, -0.38, 0.28], [box(0.08, 0.2, 0.1), '#3a4a68', 0, -0.48, 0.08], [cyl(0.05, 0.07, 0.14, 6), '#35d0ff', 0, -0.36, 0.64, Math.PI / 2]);
    if (tool && l.tool === 'bat') p.push([cyl(0.03, 0.035, 0.4, 6), '#22283a', 0, -0.4, 0.2, Math.PI / 2], [cyl(0.24, 0.24, 0.04, 10), '#ffd23f', 0, -0.4, 0.62], [cyl(0.19, 0.19, 0.05, 10), '#ffffff', 0, -0.4, 0.62]);
    if (tool && l.tool === 'mic') p.push([cyl(0.04, 0.03, 0.34, 6), '#2c2c38', 0, -0.4, 0.2, Math.PI / 2], [ball(0.1, 1), '#c9ced8', 0, -0.4, 0.42]);
    if (tool && l.tool === 'pan') p.push([cyl(0.03, 0.03, 0.4, 5), '#5b3a26', 0, -0.4, 0.2, Math.PI / 2], [cyl(0.27, 0.22, 0.08, 10), '#3a3f4c', 0, -0.4, 0.62]);
    if (tool && l.tool === 'tablet') p.push([box(0.4, 0.05, 0.52), '#26304a', 0, -0.4, 0.34, -0.5], [box(0.34, 0.03, 0.44), '#7fe3ff', 0, -0.365, 0.355, -0.5]);
    if (tool && l.tool === 'square') p.push([box(0.07, 0.04, 0.75), '#ffd23f', 0, -0.4, 0.42], [box(0.42, 0.04, 0.07), '#ffd23f', 0.18, -0.4, 0.1], [box(0.06, 0.04, 0.78), '#ffe98a', 0.19, -0.4, 0.43, 0, -0.52]);
    if (tool && l.tool === 'kit') p.push([box(0.2, 0.3, 0.42), '#ffffff', 0, -0.56, 0.06], [box(0.22, 0.2, 0.07), '#e8434f', 0, -0.56, 0.06], [box(0.22, 0.07, 0.2), '#e8434f', 0, -0.56, 0.06], [box(0.05, 0.06, 0.2), '#3a4a68', 0, -0.39, 0.06]);
    if (tool && l.tool === 'wrench') p.push([box(0.09, 0.07, 0.7), '#aab6c6', 0, -0.4, 0.34], [box(0.3, 0.08, 0.12), '#8492a6', 0, -0.4, 0.7], [box(0.09, 0.08, 0.18), '#8492a6', 0.11, -0.4, 0.82], [box(0.09, 0.08, 0.18), '#8492a6', -0.11, -0.4, 0.82]);
    if (tool && l.tool === 'globe') p.push([ball(0.2, 1), '#3f9be0', 0, -0.36, 0.34], [box(0.2, 0.12, 0.16), '#57b85a', 0.08, -0.3, 0.42], [cyl(0.215, 0.215, 0.03, 10), '#f3c34a', 0, -0.36, 0.34, 0, 0, 0.4]);
    if (tool && l.tool === 'broom') p.push([cyl(0.03, 0.03, 1.5, 5), '#a9743c', 0, -0.2, 0.12], [box(0.3, 0.3, 0.12), '#e4c26a', 0, -0.95 + 0.2, 0.12]);
    if (tool && l.tool === 'basket') p.push([box(0.4, 0.22, 0.3), '#c98d4b', 0, -0.45, 0.2]); return build(p); };
  g = [body, head, leg, arm(l.top, true), arm(l.top2, false)]; cache.set(key, g); return g;
}
/** ตัวละครคนแบบ low-poly: 6 ชิ้น ใช้ geometry/วัสดุร่วมกันทุกคน */
export class Human {
  root = new THREE.Group(); /** ลำตัว หัว ขา×2 แขนขวา แขนซ้าย */ parts: THREE.Mesh[]; private body: THREE.Object3D; private head: THREE.Mesh; private legs: THREE.Mesh[]; private arms: THREE.Mesh[]; private phase = 0; private atk = 0; private spin = 0; private run = 0;
  constructor(look: Look = STUDENT) {
    const [b, h, l, ar, al] = geos(look), M = (g: THREE.BufferGeometry, x: number, y: number, z = 0) => { const m = new THREE.Mesh(g, ACTOR_MAT); m.position.set(x, y, z); return m; };
    this.body = new THREE.Group(); this.head = M(h, 0, 1.0); this.legs = [M(l, 0.14, 0.5), M(l, -0.14, 0.5)]; this.arms = [M(ar, -0.38, 0.98), M(al, 0.38, 0.98)]; this.body.add(M(b, 0, 0), this.head, ...this.arms); this.root.add(this.body, ...this.legs); this.parts = [this.body.children[0] as THREE.Mesh, this.head, ...this.legs, ...this.arms];
  }
  setLook(look: Look) { const [b, h, l, ar, al] = geos(look); (this.body.children[0] as THREE.Mesh).geometry = b; this.head.geometry = h; this.legs.forEach(m => m.geometry = l); this.arms[0].geometry = ar; this.arms[1].geometry = al; }
  swing() { this.atk = 1; }
  whirl() { this.spin = 1; }
  update(dt: number, moving: boolean, dead: boolean) {
    this.run += ((moving ? 1 : 0) - this.run) * Math.min(1, dt * 12); this.phase += dt * (moving ? 11 : 2.2); this.atk = Math.max(0, this.atk - dt * 4); this.spin = Math.max(0, this.spin - dt * 2.4);
    const s = Math.sin(this.phase) * 0.85 * this.run, br = Math.sin(this.phase) * 0.015 * (1 - this.run);
    this.legs[0].rotation.x = s; this.legs[1].rotation.x = -s; this.arms[1].rotation.x = s * 0.9; this.arms[0].rotation.x = -s * 0.6 - Math.sin(this.atk * Math.PI) * 2.3; this.arms[0].rotation.z = -0.08; this.arms[1].rotation.z = 0.12;
    this.body.position.y = br + Math.abs(Math.cos(this.phase)) * 0.06 * this.run; this.body.rotation.x = this.run * 0.08; this.body.rotation.y = this.spin * Math.PI * 4;
    const t = dead ? -Math.PI / 2 : 0; this.root.rotation.x += (t - this.root.rotation.x) * Math.min(1, dt * 8); this.root.rotation.order = 'YXZ';
  }
  place(x: number, y: number, z: number, dir: number, dt: number) { this.root.position.set(x, y, z); let d = (dir - this.root.rotation.y) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; this.root.rotation.y += d * Math.min(1, dt * 14); }
}
