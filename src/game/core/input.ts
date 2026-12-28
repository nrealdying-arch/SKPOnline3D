/** คีย์บอร์ด + เมาส์/แตะ + จอยเสมือน รวมเป็นทิศเดียว */
export class Input {
  keys = new Set<string>(); joy = { x: 0, y: 0, id: -1 }; onKey: (code: string) => void = () => {}; onTap: (x: number, y: number) => void = () => {}; onZoom: (k: number) => void = () => {};
  constructor(canvas: HTMLElement, pad: HTMLElement, knob: HTMLElement) {
    const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '');
    addEventListener('keydown', e => { if (typing() || e.ctrlKey || e.metaKey || e.altKey) return; if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault(); if (!e.repeat) { this.keys.add(e.code); this.onKey(e.code); } });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.reset()); document.addEventListener('visibilitychange', () => this.reset());
    const down = new Map<number, { x: number; y: number; t: number }>(); let pinch = 0;
    canvas.addEventListener('pointerdown', e => { (document.activeElement as HTMLElement)?.blur?.(); down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp }); if (down.size === 2) { const [a, b] = [...down.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
    addEventListener('pointermove', e => { const d = down.get(e.pointerId); if (!d || down.size !== 2) return; d.x = e.clientX; d.y = e.clientY; d.t = -1e9; const [a, b] = [...down.values()], n = Math.hypot(a.x - b.x, a.y - b.y); if (pinch > 0 && n > 0) this.onZoom(pinch / n); pinch = n; });
    const up = (e: PointerEvent) => { const d = down.get(e.pointerId); down.delete(e.pointerId); if (d && e.type === 'pointerup' && down.size === 0 && e.timeStamp - d.t < 500 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 14) this.onTap(e.clientX, e.clientY); };
    addEventListener('pointerup', up); addEventListener('pointercancel', up); canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.onZoom(e.deltaY > 0 ? 1.1 : 0.91); }, { passive: false });
    const mv = (e: PointerEvent) => { if (e.pointerId !== this.joy.id) return; const r = pad.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } knob.style.transform = `translate(${x * R * 0.6}px,${y * R * 0.6}px)`; const dead = l < 0.18; this.joy.x = dead ? 0 : x; this.joy.y = dead ? 0 : -y; };
    pad.addEventListener('pointerdown', e => { if (this.joy.id >= 0) return; this.joy.id = e.pointerId; pad.setPointerCapture(e.pointerId); mv(e); }); pad.addEventListener('pointermove', mv);
    const end = (e: PointerEvent) => { if (e.pointerId === this.joy.id) { this.joy = { x: 0, y: 0, id: -1 }; knob.style.transform = ''; } }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end); pad.addEventListener('lostpointercapture', end);
  }
  reset() { this.keys.clear(); }
  /** ทิศบนจอ: x = ขวา, y = ขึ้น */
  dir() { const k = (...c: string[]) => c.some(q => this.keys.has(q)) ? 1 : 0; const x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.joy.x, y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + this.joy.y; const l = Math.hypot(x, y); return l > 1 ? { x: x / l, y: y / l } : { x, y }; }
}
