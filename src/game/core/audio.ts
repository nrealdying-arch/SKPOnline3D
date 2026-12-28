import { local } from './store.ts';
export type Bus = 'bgm' | 'sfx' | 'ui';
/** หนึ่งโน้ต: ความถี่เริ่ม ความถี่จบ เริ่มที่วินาที ยาว ดัง รูปคลื่น */
type Note = [f: number, to: number, at: number, len: number, vol: number, wave?: OscillatorType];
const SFX: Record<string, { bus: Bus; gap: number; n: Note[] }> = {
  hit: { bus: 'sfx', gap: 0.07, n: [[220, 110, 0, 0.07, 0.22, 'square']] }, crit: { bus: 'sfx', gap: 0.07, n: [[440, 160, 0, 0.12, 0.3, 'square'], [880, 440, 0.02, 0.09, 0.14]] }, hurt: { bus: 'sfx', gap: 0.15, n: [[150, 70, 0, 0.12, 0.3, 'sawtooth']] },
  skill: { bus: 'sfx', gap: 0.1, n: [[330, 880, 0, 0.18, 0.2, 'triangle']] }, coin: { bus: 'sfx', gap: 0.12, n: [[988, 988, 0, 0.06, 0.14], [1319, 1319, 0.06, 0.12, 0.14]] }, drop: { bus: 'sfx', gap: 0.2, n: [[659, 659, 0, 0.09, 0.2, 'triangle'], [988, 988, 0.09, 0.2, 0.2, 'triangle']] },
  level: { bus: 'sfx', gap: 0.5, n: [[523, 523, 0, 0.12, 0.25, 'triangle'], [659, 659, 0.11, 0.12, 0.25, 'triangle'], [784, 784, 0.22, 0.12, 0.25, 'triangle'], [1047, 1047, 0.33, 0.4, 0.28, 'triangle']] }, quest: { bus: 'sfx', gap: 0.4, n: [[784, 784, 0, 0.12, 0.22, 'triangle'], [1175, 1175, 0.12, 0.3, 0.22, 'triangle']] },
  dead: { bus: 'sfx', gap: 1, n: [[392, 370, 0, 0.2, 0.25, 'triangle'], [294, 200, 0.2, 0.5, 0.25, 'triangle']] }, good: { bus: 'ui', gap: 0.2, n: [[659, 659, 0, 0.1, 0.22, 'triangle'], [880, 880, 0.1, 0.1, 0.22, 'triangle'], [1319, 1319, 0.2, 0.3, 0.22, 'triangle']] }, fail: { bus: 'ui', gap: 0.2, n: [[330, 300, 0, 0.14, 0.22, 'triangle'], [247, 180, 0.14, 0.3, 0.22, 'triangle']] },
  click: { bus: 'ui', gap: 0.04, n: [[700, 520, 0, 0.035, 0.12, 'triangle']] }, msg: { bus: 'ui', gap: 0.6, n: [[1047, 1047, 0, 0.07, 0.12], [1397, 1397, 0.07, 0.1, 0.1]] },
};
// เพลงวน 8 ห้อง: คอร์ด I-vi-IV-V เล่นทีละโน้ต สร้างจากสูตร จึงไม่มีไฟล์เสียงให้โหลด
const CHORD = [[262, 330, 392, 523], [220, 262, 330, 440], [175, 220, 262, 349], [196, 247, 294, 392]], ARP = [0, 2, 1, 3, 2, 1, 3, 2], TUNE = [659, 0, 784, 0, 880, 784, 0, 659, 587, 0, 659, 0, 523, 0, 0, 0], VOL: Record<Bus, number> = { bgm: 0.16, sfx: 0.5, ui: 0.5 };
/** เสียงทั้งหมดสังเคราะห์ด้วย Web Audio เปิดหลังการแตะ/กดปุ่มครั้งแรก (เบราว์เซอร์ไม่ยอมให้เล่นก่อนนั้น) */
export class Sound {
  on: Record<Bus, boolean> = { bgm: local.getItem('skp-snd-bgm') !== '0', sfx: local.getItem('skp-snd-sfx') !== '0', ui: local.getItem('skp-snd-ui') !== '0' }; calm = true;
  private ctx: AudioContext | null = null; private bus!: Record<Bus, GainNode>; private last: Record<string, number> = {}; private step = 0; private next = 0; private voices = 0;
  constructor() {
    if (typeof document === 'undefined') return; const ev = ['pointerup', 'touchend', 'keydown'] as const, go = () => { this.unlock(); if (this.ctx?.state === 'running') for (const e of ev) removeEventListener(e, go, true); }; for (const e of ev) addEventListener(e, go, true);
    document.addEventListener('click', e => { if ((e.target as Element | null)?.closest?.('button')) this.play('click'); }, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.ctx?.suspend(); else void this.ctx?.resume(); }); setInterval(() => this.music(), 200);
  }
  get state() { return this.ctx?.state ?? 'locked'; }
  private unlock() {
    if (!this.ctx) { try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; } const c = this.ctx, out = c.createDynamicsCompressor(); out.connect(c.destination); this.bus = {} as Record<Bus, GainNode>; for (const k of ['bgm', 'sfx', 'ui'] as const) { const g = this.bus[k] = c.createGain(); g.gain.value = this.on[k] ? VOL[k] : 0; g.connect(out); } }
    if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => {});
  }
  set(k: Bus, v: boolean) { this.on[k] = v; local.setItem('skp-snd-' + k, v ? '1' : '0'); if (this.ctx) this.bus[k].gain.setTargetAtTime(v ? VOL[k] : 0, this.ctx.currentTime, 0.05); }
  private note(bus: Bus, t: number, [f, to, at, len, vol, wave = 'sine']: Note) {
    if (this.voices > 40) return; const c = this.ctx!, o = c.createOscillator(), g = c.createGain(), s = t + at; o.type = wave; o.frequency.setValueAtTime(f, s); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, s + len);
    g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, s + len + 0.03); o.connect(g).connect(this.bus[bus]); this.voices++; o.onended = () => { this.voices--; g.disconnect(); }; o.start(s); o.stop(s + len + 0.05);
  }
  play(k: string) { const d = SFX[k], c = this.ctx; if (!d || !c || c.state !== 'running' || !this.on[d.bus]) return; const t = c.currentTime; if (t - (this.last[k] ?? -9) < d.gap) return; this.last[k] = t; for (const n of d.n) this.note(d.bus, t, n); }
  private music() {
    const c = this.ctx; if (!c || c.state !== 'running' || !this.on.bgm) return; const beat = this.calm ? 0.3 : 0.22; if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.5) { const i = this.step++ % 64, ch = CHORD[(i >> 3) % 4], m = TUNE[i % 16]; this.note('bgm', this.next, [ch[ARP[i % 8]], ch[ARP[i % 8]], 0, beat * 1.6, 0.3, 'triangle']); if (i % 8 === 0) this.note('bgm', this.next, [ch[0] / 2, ch[0] / 2, 0, beat * 6, 0.45]); if (i >= 32 && m) this.note('bgm', this.next, [m, m, 0, beat * 1.4, 0.2]); this.next += beat; }
  }
}
