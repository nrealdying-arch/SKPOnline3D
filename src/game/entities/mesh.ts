import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
/** วัสดุเดียวใช้ร่วมกันทุกตัวละคร (สีอยู่ในจุดยอด) */
export const ACTOR_MAT = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export type Part = [geo: THREE.BufferGeometry, color: string, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number];
/** รวมชิ้นส่วนลงสีเป็น geometry เดียว */
export function build(parts: Part[]): THREE.BufferGeometry {
  const c = new THREE.Color();
  return mergeGeometries(parts.map(([g, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0]) => {
    let q = g.index ? g.toNonIndexed() : g.clone(); q.deleteAttribute('uv'); q.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z); c.set(col); const n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q;
  }))!;
}
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const ball = (r: number, d = 1) => new THREE.IcosahedronGeometry(r, d);
export const cyl = (a: number, b: number, h: number, n = 7) => new THREE.CylinderGeometry(a, b, h, n);
