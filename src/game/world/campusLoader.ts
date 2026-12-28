import * as THREE from 'three';
import { BootError, loadBytes, type LoadOpts } from '../core/load.ts';
import { pixelTexture } from '../core/engine.ts';
import { gfx } from '../core/gfx.ts';
import { Grid, type GridMeta } from './collision.ts';
interface ChunkMeta { id: string; min: number[]; max: number[]; tris: number }
interface Index { world: { x0: number; z0: number; x1: number; z1: number }; grid: GridMeta; chunks: ChunkMeta[] }
interface Chunk { meta: ChunkMeta; mesh: THREE.Mesh | null; loading: boolean; fails: number; next: number }
const BASE = import.meta.env.BASE_URL + 'world/';
async function gunzip(url: string, o?: LoadOpts): Promise<ArrayBuffer> {
  const b = await loadBytes(url, o), h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  if (h[0] !== 0x1f || h[1] !== 0x8b) return b;   // เซิร์ฟเวอร์บางตัวคลาย gzip มาให้แล้ว
  if (typeof DecompressionStream === 'undefined') throw new BootError('old', 'DecompressionStream');
  try { return await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); } catch (e) { throw new BootError('data', `${url}: ${(e as Error).message}`); }
}
/** โหลดโรงเรียนเป็นก้อน 40 ม. ตามระยะผู้เล่น และถอดออกจาก RAM/VRAM เมื่อไกล */
export class Campus {
  group = new THREE.Group(); grid!: Grid; index!: Index; private chunks: Chunk[] = []; private busy = 0; private t = 0;
  uniforms = { uP: { value: new THREE.Vector3() }, uC: { value: new THREE.Vector3() }, uR: { value: 5.5 }, uPix: { value: pixelTexture(32, c => { for (let i = 0; i < 1024; i++) { const n = 128 + Math.floor(Math.random() * 5 - 2) * 12; c.fillStyle = `rgb(${n},${n},${n})`; c.fillRect(i % 32, i >> 5, 1, 1); } }) } };
  material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  constructor() {
    // เจาะช่องมองทะลุอาคาร/ต้นไม้ที่อยู่ระหว่างกล้องกับผู้เล่น (ขอบเป็นลายจุดแบบพิกเซล)
    this.material.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform vec3 uP; uniform vec3 uC; uniform float uR; uniform sampler2D uPix;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.86 + 0.64 * texture2D(uPix, vWp.xz * 0.11 + vWp.y * 0.11).r;')   // ลายพิกเซลบนพื้นผิว (NearestFilter)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vWp.y > uP.y + 1.3) { vec3 ax = uP - uC; float L = length(ax); ax /= L; vec3 d = vWp - uC; float t = dot(d, ax);
          if (t < L + 1.0) { float r = length(d - ax * t); float e = clamp((uR - r) / 1.6, 0.0, 1.0); vec2 q = floor(mod(gl_FragCoord.xy / 2.0, 2.0)); float th = (q.x * 2.0 + abs(q.x - q.y) + 0.5) / 4.0; if (e > th) discard; } }`);
    };
  }
  async init(progress: (k: number) => void, onRetry?: LoadOpts['onRetry']) {
    progress(0.05); const raw = await loadBytes(BASE + 'index.json', { onRetry }); try { this.index = JSON.parse(new TextDecoder().decode(raw)); if (!this.index.grid || !this.index.chunks.length) throw new Error('empty'); } catch (e) { throw new BootError('data', 'index.json: ' + (e as Error).message); }
    progress(0.12); const g = await gunzip(BASE + 'grid.skp', { onRetry }); try { this.grid = new Grid(this.index.grid, this.index.world, new Uint8Array(g)); } catch (e) { throw new BootError('data', 'grid.skp: ' + (e as Error).message); }
    this.chunks = this.index.chunks.map(meta => ({ meta, mesh: null, loading: false, fails: 0, next: 0 })); progress(0.3);
  }
  private dist(c: ChunkMeta, x: number, z: number) { return Math.hypot(Math.max(c.min[0] - x, 0, x - c.max[0]), Math.max(c.min[2] - z, 0, z - c.max[2])); }
  /** โหลดก้อนรอบจุดเริ่มให้ครบก่อนเข้าเกม */
  async preload(x: number, z: number, progress: (k: number) => void, onRetry?: LoadOpts['onRetry']) { const near = this.chunks.filter(c => c.meta.id === 'base' || this.dist(c.meta, x, z) < 45); let n = 0; await Promise.all(near.map(async c => { await this.load(c, true, onRetry); progress(0.3 + 0.7 * ++n / near.length); })); }
  private async load(c: Chunk, must = false, onRetry?: LoadOpts['onRetry']) {
    if (c.mesh || c.loading) return; c.loading = true;
    try {
      const b = await gunzip(BASE + c.meta.id + '.skp', { onRetry, tries: must ? 3 : 1 }), dv = new DataView(b), nv = dv.getUint32(0, true), ni = dv.getUint32(4, true), col = new Uint8Array(b, 8 + nv * 8, nv * 4).slice();
      for (let i = 0; i < col.length; i += 4) for (let k = 0; k < 3; k++) col[i + k] = Math.round(Math.pow(col[i + k] / 255, 2.2) * 255);   // sRGB -> linear
      const g = new THREE.BufferGeometry(), io = 8 + nv * 12;
      g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(b, 8, nv * 4), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
      g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(b, io, ni) : new Uint16Array(b, io, ni), 1));
      g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), 0.87);
      const m = new THREE.Mesh(g, this.material), { min, max } = c.meta; m.position.fromArray(min); m.scale.set(Math.max(1e-3, max[0] - min[0]), Math.max(1e-3, max[1] - min[1]), Math.max(1e-3, max[2] - min[2]));
      m.updateMatrix(); m.matrixAutoUpdate = false; c.mesh = m; c.fails = 0; this.group.add(m);
    } catch (e) { if (must) throw e instanceof BootError ? e : new BootError('data', `${c.meta.id}: ${(e as Error).message}`); c.fails++; c.next = performance.now() + Math.min(30_000, 1500 * 2 ** c.fails); console.warn('chunk', c.meta.id, e); } finally { c.loading = false; }
  }
  update(x: number, y: number, z: number, cam: THREE.Vector3, dt: number) {
    this.uniforms.uP.value.set(x, y + 0.9, z); this.uniforms.uC.value.copy(cam);
    const want = this.grid.covered(x, z) ? 12 : 5.5; this.uniforms.uR.value += (want - this.uniforms.uR.value) * Math.min(1, dt * 5);
    this.t -= dt; if (this.t > 0) return; this.t = 0.4;
    const need: [number, Chunk][] = [];
    for (const c of this.chunks) {
      if (c.meta.id === 'base') continue; const d = this.dist(c.meta, x, z);
      if (c.mesh && d > gfx.cur.drop) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; } else if (!c.mesh && !c.loading && d < gfx.cur.load && performance.now() >= c.next) need.push([d, c]);
    }
    need.sort((a, b) => a[0] - b[0]); for (const [, c] of need.slice(0, 3 - this.busy)) { this.busy++; void this.load(c).finally(() => this.busy--); }
  }
  get loaded() { return this.chunks.reduce((n, c) => n + (c.mesh ? 1 : 0), 0); }
}
