import * as THREE from 'three';
/** เงาวงกลมจาง ๆ ใต้เท้า: InstancedMesh ชิ้นเดียว = 1 draw call ทั้งฉาก */
export class BlobShadows {
  mesh: THREE.InstancedMesh; private i = 0; private m = new THREE.Matrix4();
  constructor(max = 160) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d')!, g = c.createRadialGradient(32, 32, 4, 32, 32, 31);
    g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(0.55, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }), max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  begin() { this.i = 0; }
  add(x: number, y: number, z: number, r: number) { if (this.i >= this.mesh.instanceMatrix.count) return; this.m.makeScale(r * 2, 1, r * 2).setPosition(x, y + 0.04, z); this.mesh.setMatrixAt(this.i++, this.m); }
  end() { this.mesh.count = this.i; this.mesh.instanceMatrix.needsUpdate = true; }
}
