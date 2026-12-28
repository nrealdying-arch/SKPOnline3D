export interface Pose { x: number; z: number; dir: number }
interface Key extends Pose { t: number }
const turn = (a: number, b: number, k: number) => { let d = (b - a) % 6.28319; if (d > Math.PI) d -= 6.28319; if (d < -Math.PI) d += 6.28319; return a + d * k; };
/** เก็บภาพย้อนหลังของแต่ละตัว แล้ววาดช้ากว่าเซิร์ฟเวอร์เล็กน้อยเพื่อให้เดินลื่นแม้แพ็กเก็ตมาไม่สม่ำเสมอ */
export class SnapshotInterpolator {
  private h = new Map<string, Key[]>(); delay = 0.15; step = 0.1;
  push(id: string, t: number, p: Pose, reset = false) {
    let k = this.h.get(id); if (!k || reset) this.h.set(id, k = []); const last = k.at(-1);
    if (last && t <= last.t) return; if (last && t - last.t > this.step * 1.6) k.push({ ...last, t: t - this.step });   // ยืนนิ่งอยู่จนถึงภาพก่อนหน้า
    k.push({ t, x: p.x, z: p.z, dir: p.dir }); if (k.length > 12) k.splice(0, k.length - 12);
  }
  drop(id: string) { this.h.delete(id); }
  clear() { this.h.clear(); }
  sample(id: string, now: number, out: Pose) {
    const k = this.h.get(id); if (!k?.length) return; const t = now - this.delay; let i = k.length - 1; while (i > 0 && k[i].t > t) i--;
    const a = k[i], b = k[i + 1]; if (!b || t <= a.t) { out.x = a.x; out.z = a.z; out.dir = a.dir; return; } const q = Math.min(1, (t - a.t) / (b.t - a.t)); out.x = a.x + (b.x - a.x) * q; out.z = a.z + (b.z - a.z) * q; out.dir = turn(a.dir, b.dir, q);
  }
}
