import * as THREE from 'three';
import { gfx, pixelRatio } from './gfx.ts';
import { BootError } from './load.ts';
/** Renderer + ฉาก + แสง: ไม่มีเงาเรียลไทม์ ไม่มี post-processing */
export class Engine {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); fps = 60; frameMs = 16; private n = 0; private acc = 0; private last = 0;
  onLost: () => void = () => {}; onCrash: (e: unknown) => void = () => {};
  constructor(canvas: HTMLCanvasElement) {
    let r: THREE.WebGLRenderer; try { r = new THREE.WebGLRenderer({ canvas, antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' }); }
    catch { try { r = new THREE.WebGLRenderer({ canvas, antialias: false }); } catch (e) { throw new BootError('webgl', (e as Error).message); } }   // เครื่องสเปกต่ำ: ลองแบบเบาสุดก่อนยอมแพ้
    this.renderer = r;
    r.shadowMap.enabled = false; r.setPixelRatio(pixelRatio(window.devicePixelRatio, gfx.cur)); r.toneMapping = THREE.NoToneMapping;
    const sky = new THREE.Color('#bfe3f5'); this.scene.background = sky; this.scene.fog = new THREE.Fog(sky, ...gfx.cur.fog);
    const hemi = new THREE.HemisphereLight('#f4fbff', '#b9c7a4', 2.1), sun = new THREE.DirectionalLight('#fff3dc', 1.7); sun.position.set(60, 90, -35); this.scene.add(hemi, sun);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.stop(); this.onLost(); });
  }
  /** ใช้ค่ากราฟิกที่เลือกทันทีโดยไม่ต้องโหลดหน้าใหม่ */
  applyGfx() { this.renderer.setPixelRatio(pixelRatio(window.devicePixelRatio, gfx.cur)); const f = this.scene.fog as THREE.Fog; [f.near, f.far] = gfx.cur.fog; }
  stop() { this.renderer.setAnimationLoop(null); }
  start(frame: (dt: number, t: number) => void) {
    let bad = 0; this.renderer.setAnimationLoop(t => {
      const raw = (t - (this.last || t)) / 1000; this.last = t; this.n++; this.acc += raw;
      if (this.acc >= 0.5) { this.fps = Math.round(this.n / this.acc); this.frameMs = this.acc / this.n * 1000; this.n = 0; this.acc = 0; }
      // เฟรมเดียวพังไม่หยุดเกม พังติดกัน 30 เฟรมจึงแจ้งผู้เล่น
      try { frame(Math.min(raw, 0.1), t / 1000); bad = 0; } catch (e) { if (!bad) console.error(e); if (++bad >= 30) { this.stop(); this.onCrash(e); } }
    });
  }
}
/** texture พิกเซลเล็กแบบคม (NearestFilter) */
export function pixelTexture(size: number, draw: (c: CanvasRenderingContext2D) => void, repeat = 1) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); return t;
}
