import * as THREE from 'three';
import { ACTOR_MAT, ball, box, build } from './mesh.ts';
interface P { x: number; y: number; z: number }
const COL: Record<string, string> = { tech: '#35d0ff', scholar: '#c58bff', drone: '#ffd23f' };
/** กระสุนแบบเบา: ใช้ลูกบอลจำนวนคงที่ 24 ลูกวนใช้ซ้ำ + โดรน 1 ลำ */
export class ShotFx {
  drone: THREE.Mesh; private pool: { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; from: P; to: P; t: number }[] = []; private i = 0;
  constructor(scene: THREE.Scene) {
    const g = new THREE.IcosahedronGeometry(0.13, 0); for (let i = 0; i < 24; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); m.visible = false; scene.add(m); this.pool.push({ m, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 }, t: 1 }); }
    this.drone = new THREE.Mesh(build([[ball(0.2, 1), '#e9f2fb'], [box(0.7, 0.04, 0.1), '#35d0ff', 0, 0.12, 0], [box(0.1, 0.04, 0.7), '#35d0ff', 0, 0.12, 0], [box(0.12, 0.08, 0.06), '#1d1d28', 0, 0, 0.19]]), ACTOR_MAT); this.drone.visible = false; scene.add(this.drone);
  }
  shoot(from: P, to: P, kind: string) { const p = this.pool[this.i++ % this.pool.length]; p.from = { x: from.x, y: from.y, z: from.z }; p.to = to; p.t = 0; p.m.material.color.set(COL[kind] ?? '#ffffff'); p.m.visible = true; }
  update(dt: number, now: number, x: number, y: number, z: number, drone: boolean) {
    this.drone.visible = drone; if (drone) { this.drone.position.set(x + Math.cos(now * 1.6) * 0.9, y + 2.1 + Math.sin(now * 3) * 0.1, z + Math.sin(now * 1.6) * 0.9); this.drone.rotation.y = now * 6; }
    for (const p of this.pool) { if (p.t >= 1) continue; p.t += dt * 6; if (p.t >= 1) { p.m.visible = false; continue; } p.m.position.set(p.from.x + (p.to.x - p.from.x) * p.t, p.from.y + (p.to.y + 0.7 - p.from.y) * p.t, p.from.z + (p.to.z - p.from.z) * p.t); }
  }
}
