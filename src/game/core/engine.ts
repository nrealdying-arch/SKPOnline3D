import * as THREE from 'three';
/** Renderer + ฉาก + แสง: ไม่มีเงาเรียลไทม์ ไม่มี post-processing */
export class Engine {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); fps = 60; frameMs = 16; private n = 0; private acc = 0; private last = 0;
  constructor(canvas: HTMLCanvasElement) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: window.devicePixelRatio < 2, powerPreference: 'high-performance' });
    r.shadowMap.enabled = false; r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); r.toneMapping = THREE.NoToneMapping;
    const sky = new THREE.Color('#bfe3f5'); this.scene.background = sky; this.scene.fog = new THREE.Fog(sky, 52, 95);
    const hemi = new THREE.HemisphereLight('#f4fbff', '#b9c7a4', 2.1), sun = new THREE.DirectionalLight('#fff3dc', 1.7); sun.position.set(60, 90, -35); this.scene.add(hemi, sun);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
  }
  start(frame: (dt: number, t: number) => void) {
    this.renderer.setAnimationLoop(t => {
      const raw = (t - (this.last || t)) / 1000; this.last = t; this.n++; this.acc += raw;
      if (this.acc >= 0.5) { this.fps = Math.round(this.n / this.acc); this.frameMs = this.acc / this.n * 1000; this.n = 0; this.acc = 0; }
      frame(Math.min(raw, 0.1), t / 1000);
    });
  }
}
/** texture พิกเซลเล็กแบบคม (NearestFilter) */
export function pixelTexture(size: number, draw: (c: CanvasRenderingContext2D) => void, repeat = 1) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); return t;
}
