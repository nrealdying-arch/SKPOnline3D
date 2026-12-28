import * as THREE from 'three';
import { MONSTERS } from '../data/index.ts';
import type { MobView } from '../systems/session.ts';
import { ACTOR_MAT, ball, box, build, cyl, type Part } from './mesh.ts';
const eyes = (x: number, y: number, z: number, s = 1): Part[] => [[box(0.1 * s, 0.15 * s, 0.05), '#1d1d28', x, y, z], [box(0.1 * s, 0.15 * s, 0.05), '#1d1d28', -x, y, z], [box(0.04 * s, 0.05 * s, 0.06), '#ffffff', x + 0.02, y + 0.03, z], [box(0.04 * s, 0.05 * s, 0.06), '#ffffff', -x + 0.02, y + 0.03, z]];
const shade = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
const MODELS: Record<string, (c: string) => Part[]> = {
  slime: c => [[new THREE.SphereGeometry(0.55, 9, 6, 0, 6.3, 0, 1.9).scale(1, 0.95, 1), c, 0, 0.22, 0], [new THREE.ConeGeometry(0.16, 0.34, 6), c, 0, 0.82, 0], [cyl(0.64, 0.7, 0.08, 9), shade(c, 0.6), 0, 0.05, 0], [box(0.12, 0.05, 0.05), '#ffffff', 0.22, 0.6, 0.34, 0, 0, 0.5], ...eyes(0.17, 0.42, 0.5)],
  paper: c => [[box(0.86, 1.12, 0.06), c, 0, 0.82, 0, -0.08], [box(0.6, 0.05, 0.07), '#8aa0c0', 0, 1.18, 0.02], [box(0.6, 0.05, 0.07), '#8aa0c0', 0, 0.52, 0.02], [box(0.44, 0.05, 0.07), '#8aa0c0', -0.08, 0.42, 0.02], [box(0.2, 0.2, 0.05), '#e2495b', 0.28, 1.2, 0.05, 0, 0, 0.3], [box(0.12, 0.26, 0.12), '#e2495b', 0.2, 0.13, 0], [box(0.12, 0.26, 0.12), '#e2495b', -0.2, 0.13, 0], ...eyes(0.17, 0.84, 0.05)],
  block: c => [[box(1.0, 0.72, 0.7), c, 0, 0.74, 0], [box(1.02, 0.3, 0.72), '#6fb7f0', 0, 1.2, 0], [box(0.26, 0.4, 0.3), shade(c, 0.85), 0.28, 0.2, 0], [box(0.26, 0.4, 0.3), shade(c, 0.85), -0.28, 0.2, 0], [box(0.24, 0.6, 0.28), shade(c, 0.92), 0.64, 0.68, 0.06, -0.2], [box(0.24, 0.6, 0.28), shade(c, 0.92), -0.64, 0.68, 0.06, -0.2], ...eyes(0.2, 0.86, 0.36)],
  ball: c => [[ball(0.56, 1), c, 0, 0.62, 0], [ball(0.16, 0), '#7a4526', 0.3, 0.98, 0.14], [ball(0.13, 0), '#7a4526', -0.34, 0.86, 0.1], [cyl(0.03, 0.03, 0.7, 5), '#e8c98a', 0.05, 1.35, 0, 0, 0, -0.15], [box(0.2, 0.12, 0.3), '#7a4526', 0.2, 0.06, 0.05], [box(0.2, 0.12, 0.3), '#7a4526', -0.2, 0.06, 0.05], ...eyes(0.18, 0.7, 0.5)],
  ghost: c => [[new THREE.ConeGeometry(0.4, 1.3, 8), c, 0, 0.78, 0, Math.PI], [ball(0.4, 1), c, 0, 1.38, 0], [cyl(0.05, 0.08, 0.34, 6), '#3f9b4b', 0, 1.82, 0, 0, 0, 0.25], [cyl(0.24, 0.16, 0.1, 7), '#4fb35c', 0, 1.68, 0], ...eyes(0.16, 1.34, 0.36)],
  flask: c => [[new THREE.ConeGeometry(0.6, 0.95, 9), c, 0, 0.55, 0], [cyl(0.15, 0.17, 0.5, 8), '#e6f6fb', 0, 1.12, 0], [cyl(0.21, 0.21, 0.08, 8), '#ffffff', 0, 1.38, 0], [ball(0.12, 0), '#b8ffe6', 0.12, 1.55, 0], [ball(0.08, 0), '#b8ffe6', -0.1, 1.68, 0.05], ...eyes(0.17, 0.52, 0.38)],
  bug: c => [[box(0.8, 0.3, 1.1), c, 0, 0.45, 0, -0.12], [box(0.62, 0.05, 0.28), '#9be6b0', 0, 0.68, 0.3, -0.12], ...[-1, 0, 1].flatMap(i => [-1, 0].map(j => [box(0.16, 0.07, 0.16), i === 1 ? '#ff9f43' : '#e8edf5', i * 0.22, 0.6, j * 0.26 - 0.05, -0.12] as Part)), ...[-1, 1].flatMap(s => [-0.35, 0, 0.35].map(z => [box(0.5, 0.07, 0.07), '#232c3b', s * 0.56, 0.24, z, 0, 0, -s * 0.6] as Part)), ...eyes(0.2, 0.5, 0.58)],
  books: c => [[box(1.1, 0.26, 0.8), c, 0, 0.32, 0], [box(1.0, 0.24, 0.76), '#4a7bd0', 0.05, 0.57, 0, 0, 0.12], [box(1.08, 0.26, 0.78), '#f2b33d', -0.04, 0.82, 0, 0, -0.1], [box(0.94, 0.24, 0.74), '#53b36b', 0.03, 1.07, 0, 0, 0.08], [box(0.18, 0.2, 0.22), '#333', 0.28, 0.1, 0], [box(0.18, 0.2, 0.22), '#333', -0.28, 0.1, 0], [cyl(0.34, 0.3, 0.12, 8), '#ffd84a', 0, 1.26, 0], ...[0, 1, 2, 3, 4].map(i => [new THREE.ConeGeometry(0.09, 0.24, 4), '#ffd84a', Math.sin(i * 1.257) * 0.28, 1.42, Math.cos(i * 1.257) * 0.28] as Part), ...eyes(0.22, 0.86, 0.42, 1.3)],
};
const cache = new Map<string, THREE.BufferGeometry>();
export const mobGeo = (kind: string) => { let g = cache.get(kind); if (!g) { const d = MONSTERS[kind]; cache.set(kind, g = build((MODELS[d.model] ?? MODELS.slime)(d.color))); } return g; };
export const mobHeight = (kind: string) => 1.55 * MONSTERS[kind].scale;
/** ภาพมอนสเตอร์: 1 mesh ต่อตัว เด้ง/ยุบด้วย scale */
export class MobActor {
  mesh: THREE.Mesh; x: number; z: number; y = 0; private ph = Math.random() * 9; private hit = 0; fade = 1; private s: number; private hop: boolean;
  v: MobView;
  constructor(v: MobView) { this.v = v; const d = MONSTERS[v.kind]; this.s = d.scale; this.hop = d.model !== 'bug'; this.mesh = new THREE.Mesh(mobGeo(v.kind), ACTOR_MAT); this.x = v.x; this.z = v.z; }
  flinch() { this.hit = 1; }
  update(v: MobView, y: number, dt: number) {
    this.v = v; const k = Math.min(1, dt * 12), far = Math.hypot(v.x - this.x, v.z - this.z) > 6; this.x = far ? v.x : this.x + (v.x - this.x) * k; this.z = far ? v.z : this.z + (v.z - this.z) * k; this.y = y;
    this.ph += dt * (v.moving ? 9 : 3); this.hit = Math.max(0, this.hit - dt * 5); this.fade = v.dead ? Math.max(0, this.fade - dt * 2.5) : Math.min(1, this.fade + dt * 4);
    const j = v.moving && this.hop ? Math.abs(Math.sin(this.ph)) * 0.22 : 0, q = Math.sin(this.ph) * (v.moving ? 0.1 : 0.04) + this.hit * 0.25, s = this.s * Math.max(0.001, this.fade);
    this.mesh.position.set(this.x, y + j, this.z); this.mesh.scale.set(s * (1 + q * 0.5), s * (1 - q), s * (1 + q * 0.5)); let d = (v.dir - this.mesh.rotation.y) % 6.2832; if (d > Math.PI) d -= 6.2832; if (d < -Math.PI) d += 6.2832; this.mesh.rotation.y += d * Math.min(1, dt * 9); this.mesh.visible = this.fade > 0.01;
  }
}
