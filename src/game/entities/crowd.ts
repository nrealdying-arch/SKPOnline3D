import * as THREE from 'three';
import { ACTOR_MAT } from './mesh.ts';
import { classLook, geos, type Human } from './player.ts';
/** วาดผู้เล่นคนอื่นทั้งหมดด้วย InstancedMesh แยกตามสาย × ชิ้นส่วน: 40 คนใช้ไม่เกิน 5 draw calls ต่อสายที่อยู่ในจอ */
export class Crowd {
  private m = new Map<string, { mesh: THREE.InstancedMesh; n: number }[]>(); private g = new THREE.Group(); private max: number;
  constructor(scene: THREE.Scene, max = 48) { this.max = max; scene.add(this.g); }
  begin() { for (const a of this.m.values()) for (const q of a) q.n = 0; }
  add(h: Human, cls: string) {
    let a = this.m.get(cls); if (!a) { a = geos(classLook(cls)).map((g, i) => { const mesh = new THREE.InstancedMesh(g, ACTOR_MAT, i === 2 ? this.max * 2 : this.max); mesh.frustumCulled = false; this.g.add(mesh); return { mesh, n: 0 }; }); this.m.set(cls, a); }
    h.root.updateMatrixWorld(true); h.parts.forEach((p, i) => { const q = a[[0, 1, 2, 2, 3, 4][i]]; if (q.n < q.mesh.instanceMatrix.count) q.mesh.setMatrixAt(q.n++, p.matrixWorld); });
  }
  end() { for (const a of this.m.values()) for (const q of a) { q.mesh.count = q.n; q.mesh.visible = q.n > 0; if (q.n) q.mesh.instanceMatrix.needsUpdate = true; } }
}
