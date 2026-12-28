import * as THREE from 'three';
/** กล้องเฉียง ~45 องศา ตามตัวละคร หมุนทีละ 45 องศา (Q/E) และซูมได้ */
export class IsoCamera {
  cam = new THREE.PerspectiveCamera(34, 1, 2, 130); dist: number; yaw = -Math.PI * 0.2; private yawTo = this.yaw; private distTo: number; private at = new THREE.Vector3(); private init = false;
  constructor(dist = 31) { this.dist = this.distTo = dist; }
  resize(w: number, h: number) { this.cam.aspect = w / h; this.cam.fov = w < h ? 46 : 34; this.cam.updateProjectionMatrix(); }
  rotate(steps: number) { this.yawTo += steps * Math.PI / 4; }
  zoom(k: number) { this.distTo = Math.min(42, Math.max(13, this.distTo * k)); }
  follow(x: number, y: number, z: number, dt: number) {
    const k = this.init ? 1 - Math.exp(-dt * 9) : 1; this.init = true; this.at.lerp(new THREE.Vector3(x, y + 1, z), k);
    this.yaw += (this.yawTo - this.yaw) * (1 - Math.exp(-dt * 8)); this.dist += (this.distTo - this.dist) * (1 - Math.exp(-dt * 8));
    const p = 0.79, h = Math.cos(p) * this.dist;   // ก้ม ~47 องศา
    this.cam.position.set(this.at.x + Math.sin(this.yaw + Math.PI) * -h, this.at.y + Math.sin(p) * this.dist, this.at.z + Math.cos(this.yaw + Math.PI) * h); this.cam.lookAt(this.at);
  }
  /** แปลงทิศบนจอ (ขวา, ขึ้น) เป็นทิศในโลก */
  toWorld(rx: number, up: number) { const fx = this.at.x - this.cam.position.x, fz = this.at.z - this.cam.position.z, l = Math.hypot(fx, fz) || 1, ux = fx / l, uz = fz / l; return { x: ux * up - uz * rx, z: uz * up + ux * rx }; }
  /** มุมหมุนมินิแมพให้ด้านบน = ด้านหน้ากล้อง */
  get heading() { return Math.atan2(this.at.x - this.cam.position.x, -(this.at.z - this.cam.position.z)); }
}
