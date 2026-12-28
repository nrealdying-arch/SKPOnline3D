import * as THREE from 'three';
import type { CharLook } from '../types.ts';
import { ACTOR_MAT } from './mesh.ts';
import { classLook, geos, type Human, type Look } from './player.ts';
/** สีที่ผู้เล่นเลือกเองได้ ส่งเป็นค่าต่อคนให้ shader จึงไม่ต้องแยก draw call ตามหน้าตา */
const DYE = ['top', 'hair', 'hat', 'pin'] as const, ATTR = ['iTop', 'iHair', 'iHat', 'iPin'];
const MAT = ACTOR_MAT.clone(); MAT.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float aDye;${ATTR.map(a => `attribute vec3 ${a};`).join('')}`)
    .replace('#include <color_vertex>', '#include <color_vertex>\nvec3 dye = aDye > 3.5 ? iPin : aDye > 2.5 ? iHat : aDye > 1.5 ? iHair : iTop; if (aDye > .5) vColor = dye;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aDye > .5 && dye.r < 0.) transformed = vec3(0.);');   // ค่าติดลบ = ไม่ใส่ชิ้นนี้
};
/** หาว่าจุดยอดไหนเป็นของสีช่องไหน โดยสร้างซ้ำด้วยสีอื่นแล้วดูว่าจุดใดเปลี่ยน */
function dyed(cls: string) {
  const base: Look = { ...classLook(cls), hat: '#102030', pin: '#102030' }, g = geos(base).map(q => q.clone()), has = g.map(() => [false, false, false, false]);
  g.forEach(q => q.setAttribute('aDye', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count), 1)));
  DYE.forEach((k, d) => geos({ ...base, [k]: '#fedcba' }).forEach((v, i) => { const a = g[i].attributes.color.array, b = v.attributes.color.array, o = g[i].attributes.aDye.array as Float32Array; for (let n = 0; n < o.length; n++) if (a[n * 3] !== b[n * 3]) { o[n] = d + 1; has[i][d] = true; } }));
  return g.map((geo, i) => ({ geo, has: has[i] }));
}
/** วาดผู้เล่นคนอื่นทั้งหมดด้วย InstancedMesh แยกตามสาย × ชิ้นส่วน: 40 คนใช้ไม่เกิน 5 draw calls ต่อสายที่อยู่ในจอ */
export class Crowd {
  private m = new Map<string, { mesh: THREE.InstancedMesh; n: number; dye: (THREE.InstancedBufferAttribute | null)[] }[]>(); private g = new THREE.Group(); private max: number; private rgb = new Map<string, number[][]>();
  constructor(scene: THREE.Scene, max = 48) { this.max = max; scene.add(this.g); }
  begin() { for (const a of this.m.values()) for (const q of a) q.n = 0; }
  private colors(cls: string, look?: CharLook) { const k = cls + (look ? DYE.map(d => look[d]).join() : ''); let c = this.rgb.get(k); if (!c) { const l = classLook(cls, look), t = new THREE.Color(); this.rgb.set(k, c = DYE.map(d => l[d] === 'none' ? [-1, 0, 0] : t.set(l[d]).toArray())); } return c; }
  add(h: Human, cls: string, look?: CharLook) {
    let a = this.m.get(cls); if (!a) { a = dyed(cls).map(({ geo, has }, i) => { const max = i === 2 ? this.max * 2 : this.max, dye = has.map((y, d) => { if (!y) return null; const b = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); geo.setAttribute(ATTR[d], b); return b; }), mesh = new THREE.InstancedMesh(geo, MAT, max); mesh.frustumCulled = false; this.g.add(mesh); return { mesh, n: 0, dye }; }); this.m.set(cls, a); }
    const c = this.colors(cls, look); h.root.updateMatrixWorld(true); h.parts.forEach((p, i) => { const q = a[[0, 1, 2, 2, 3, 4][i]]; if (q.n >= q.mesh.instanceMatrix.count) return; q.dye.forEach((b, d) => b?.setXYZ(q.n, c[d][0], c[d][1], c[d][2])); q.mesh.setMatrixAt(q.n++, p.matrixWorld); });
  }
  end() { for (const a of this.m.values()) for (const q of a) { q.mesh.count = q.n; q.mesh.visible = q.n > 0; if (q.n) { q.mesh.instanceMatrix.needsUpdate = true; for (const b of q.dye) if (b) b.needsUpdate = true; } } }
}
