import type { BlobShadows } from '../core/blobShadow.ts';
import { IsoCamera } from '../core/camera.ts';
import type { Engine } from '../core/engine.ts';
import { WORLD } from '../data/index.ts';
import type { CharLook } from '../types.ts';
import type { Campus } from '../world/campusLoader.ts';
import { Human, classLook } from './player.ts';
/** ฉากหน้าเลือก/สร้างตัวละคร: ตัวละครยืนที่ลานโรงเรียนจริง กล้อง Isometric และเงาวงกลมชุดเดียวกับในเกม */
export class LobbyStage {
  private iso = new IsoCamera(9.5); private man = new Human(); private turn = 0; private engine: Engine; private campus: Campus; private blobs: BlobShadows; private key = '';
  /** แผงที่บังจออยู่ ใช้เลื่อนภาพให้ตัวละครอยู่กลางพื้นที่ว่าง */
  panel: () => DOMRect | null = () => null;
  constructor(engine: Engine, campus: Campus, blobs: BlobShadows) { this.engine = engine; this.campus = campus; this.blobs = blobs; this.man.root.visible = false; }
  show(c: { cls: string; look?: CharLook } | null) { this.man.root.visible = !!c; const k = JSON.stringify(c && [c.cls, c.look]); if (c && k !== this.key) { this.man.setLook(classLook(c.cls, c.look)); if (this.key) this.man.whirl(); } this.key = k; }
  rotate(n: number) { this.turn += n * Math.PI / 4; }
  start() {
    const [x, z] = WORLD.spawn, y = this.campus.grid.height(x, z) || 0, cam = this.iso.cam; this.engine.scene.add(this.man.root); let first = true;
    this.engine.start(dt => {
      const w = innerWidth, h = innerHeight, r = this.panel(), side = r && r.width < w * 0.7; this.iso.resize(w, h); cam.setViewOffset(w, h, side ? -(r.right / 2) : 0, r && !side ? (h - r.top) / 2 : 0, w, h); this.iso.follow(x, y, z, dt);
      const dir = Math.atan2(cam.position.x - x, cam.position.z - z) + this.turn; if (first) this.man.root.rotation.y = dir; first = false; this.man.place(x, y, z, dir, dt); this.man.update(dt, false, false); this.campus.update(x, y, z, cam.position, dt);
      this.blobs.begin(); if (this.man.root.visible) this.blobs.add(x, y, z, 0.55); this.blobs.end(); this.engine.renderer.render(this.engine.scene, cam);
    });
  }
  stop() { this.engine.stop(); this.engine.scene.remove(this.man.root); }
}
