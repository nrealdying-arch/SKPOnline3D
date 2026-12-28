/** ตารางชน + ความสูงพื้นที่ bake จากโมเดลจริง (ไม่พึ่ง three.js ใช้ได้ทั้งเบราว์เซอร์และเซิร์ฟเวอร์) */
export interface GridMeta { w: number; h: number; cell: number; y0: number; step: number }
export const PLAYER_R = 0.3;
const MAX_STEP = 0.62;
export class Grid {
  w: number; h: number; cell: number; x0: number; z0: number; y0: number; step: number; data: Uint8Array; roof: Uint8Array;
  private g: Float32Array; private from: Int32Array; private stamp: Uint32Array; private gen = 0;
  constructor(meta: GridMeta, origin: { x0: number; z0: number }, raw: Uint8Array) {
    this.w = meta.w; this.h = meta.h; this.cell = meta.cell; this.y0 = meta.y0; this.step = meta.step; this.x0 = origin.x0; this.z0 = origin.z0;
    const n = meta.w * meta.h; this.data = raw.subarray(0, n); this.roof = raw.subarray(n, n * 2);
    this.g = new Float32Array(n); this.from = new Int32Array(n); this.stamp = new Uint32Array(n);
  }
  idx(x: number, z: number) { const c = Math.floor((x - this.x0) / this.cell), r = Math.floor((z - this.z0) / this.cell); return c < 0 || r < 0 || c >= this.w || r >= this.h ? -1 : r * this.w + c; }
  /** ความสูงพื้น หรือ NaN ถ้าเดินไม่ได้ */
  height(x: number, z: number) { const k = this.idx(x, z), v = k < 0 ? 0 : this.data[k]; return v ? (v - 1) * this.step + this.y0 : NaN; }
  covered(x: number, z: number) { const k = this.idx(x, z); return k >= 0 && this.roof[k] === 1; }
  /** ยืนที่จุดนี้ได้ไหม เมื่อมาจากพื้นสูง fromY */
  free(x: number, z: number, fromY?: number, r = PLAYER_R) {
    const y = this.height(x, z); if (Number.isNaN(y) || (fromY !== undefined && Math.abs(y - fromY) > MAX_STEP)) return false;
    for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const q = this.height(x + dx, z + dz); if (Number.isNaN(q) || Math.abs(q - y) > MAX_STEP) return false; }
    return true;
  }
  /** เดินแบบไถลตามกำแพง คืนตำแหน่งใหม่ (แบ่งก้าวย่อย ≤ 0.2 ม. กันทะลุ) */
  move(p: { x: number; z: number }, dx: number, dz: number) {
    const L = Math.hypot(dx, dz); if (L < 1e-6) return false;
    const n = Math.ceil(L / 0.2), sx = dx / n, sz = dz / n; let moved = false;
    for (let i = 0; i < n; i++) {
      const y = this.height(p.x, p.z), fy = Number.isNaN(y) ? undefined : y;
      if (this.free(p.x + sx, p.z + sz, fy)) { p.x += sx; p.z += sz; moved = true; }
      else if (Math.abs(sx) > 1e-5 && this.free(p.x + sx, p.z, fy)) { p.x += sx; moved = true; }
      else if (Math.abs(sz) > 1e-5 && this.free(p.x, p.z + sz, fy)) { p.z += sz; moved = true; }
      else break;
    }
    return moved;
  }
  private mask: Uint8Array | null = null;
  /** เดินจากจุด (ax,az) ไปถึงไหม: flood fill ครั้งเดียวแล้วจำไว้ ใช้คัดจุดเกิดมอนไม่ให้ไปอยู่ในห้องปิด */
  connected(x: number, z: number, ax: number, az: number) {
    if (!this.mask) { const m = this.mask = new Uint8Array(this.w * this.h), s = this.idx(ax, az), q = [s]; m[s] = 1; while (q.length) { const k = q.pop()!, c = k % this.w, r = (k / this.w) | 0, y = (this.data[k] - 1) * this.step + this.y0; for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nc = c + dc, nr = r + dr, n = nr * this.w + nc; if (nc < 0 || nr < 0 || nc >= this.w || nr >= this.h || m[n] || !this.data[n] || !this.free(this.x0 + (nc + 0.5) * this.cell, this.z0 + (nr + 0.5) * this.cell, y)) continue; m[n] = 1; q.push(n); } } }
    const k = this.idx(x, z); return k >= 0 && this.mask[k] === 1;
  }
  /** จุดว่างที่ใกล้ที่สุด */
  nearestFree(x: number, z: number, max = 12): { x: number; z: number } | null {
    if (this.free(x, z)) return { x, z };
    for (let r = 0.5; r <= max; r += 0.5) for (let a = 0; a < 16; a++) { const q = { x: x + Math.cos(a * Math.PI / 8) * r, z: z + Math.sin(a * Math.PI / 8) * r }; if (this.free(q.x, q.z)) return q; }
    return null;
  }
  clearLine(ax: number, az: number, bx: number, bz: number) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 0.25); let y = this.height(ax, az);
    for (let i = 1; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (!this.free(x, z, y)) return false; y = this.height(x, z); }
    return true;
  }
  /** A* บนตาราง (จำกัดจำนวนจุดที่ค้น) คืนจุดเลี้ยวที่ย่อแล้ว; ถ้าไปไม่ถึงจะพาไปใกล้ที่สุดเท่าที่ค้นเจอ */
  path(ax: number, az: number, bx: number, bz: number, limit = 60000): { x: number; z: number }[] {
    const goal = this.nearestFree(bx, bz, 6); if (!goal) return [];
    if (this.clearLine(ax, az, goal.x, goal.z)) return [goal];
    const s = this.idx(ax, az), e = this.idx(goal.x, goal.z); if (s < 0 || e < 0) return [];
    const { w, g, from, stamp } = this, gen = ++this.gen, ec = e % w, er = (e / w) | 0;
    const hK: number[] = [], hF: number[] = [];
    const push = (k: number, f: number) => { let i = hK.length; hK.push(k); hF.push(f); while (i) { const p = (i - 1) >> 1; if (hF[p] <= f) break; hK[i] = hK[p]; hF[i] = hF[p]; i = p; } hK[i] = k; hF[i] = f; };
    const pop = () => { const top = hK[0], k = hK.pop()!, f = hF.pop()!, n = hK.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hF[c + 1] < hF[c]) c++; if (hF[c] >= f) break; hK[i] = hK[c]; hF[i] = hF[c]; i = c; } hK[i] = k; hF[i] = f; } return top; };
    const H = (k: number) => { const dx = Math.abs(k % w - ec), dz = Math.abs(((k / w) | 0) - er); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    const cx = (k: number) => this.x0 + (k % w + 0.5) * this.cell, cz = (k: number) => this.z0 + (((k / w) | 0) + 0.5) * this.cell;
    g[s] = 0; from[s] = -1; stamp[s] = gen; push(s, H(s)); let best = s, bestH = H(s), seen = 0;
    while (hK.length && seen++ < limit) {
      const k = pop(); if (k === e) { best = e; break; }
      const h0 = H(k); if (h0 < bestH) { bestH = h0; best = k; }
      const y = (this.data[k] - 1) * this.step + this.y0;
      for (let d = 0; d < 8; d++) {
        const dc = [1, -1, 0, 0, 1, 1, -1, -1][d], dr = [0, 0, 1, -1, 1, -1, 1, -1][d], c = k % w + dc, r = ((k / w) | 0) + dr; if (c < 0 || r < 0 || c >= w || r >= this.h) continue;
        const q = r * w + c, ng = g[k] + (d < 4 ? 1 : 1.414); if (stamp[q] === gen && g[q] <= ng) continue;
        if (!this.data[q] || !this.free(cx(q), cz(q), y)) continue;
        g[q] = ng; from[q] = k; stamp[q] = gen; push(q, ng + H(q));
      }
    }
    const cells: { x: number; z: number }[] = []; for (let k = best; k >= 0 && k !== s; k = from[k]) cells.push({ x: cx(k), z: cz(k) });
    cells.reverse(); if (best === e) cells.push(goal);
    const out: { x: number; z: number }[] = []; let cur = { x: ax, z: az }, i = 0;
    while (i < cells.length) { let j = Math.min(cells.length - 1, i + 60); while (j > i && !this.clearLine(cur.x, cur.z, cells[j].x, cells[j].z)) j = j - i > 8 ? j - 4 : j - 1; out.push(cur = cells[j]); i = j + 1; }
    return out;
  }
}
