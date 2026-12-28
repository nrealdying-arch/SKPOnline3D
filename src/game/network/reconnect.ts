/** ต่อใหม่แบบเว้นช่วงเพิ่มขึ้นและสุ่มเล็กน้อย กันทุกเครื่องยิงพร้อมกันหลังเซิร์ฟเวอร์รีสตาร์ต */
export class ReconnectManager {
  attempt = 0; private timer = 0; private run: () => Promise<boolean>; private busy = false; private stopped = false;
  constructor(run: () => Promise<boolean>) { this.run = run; }
  schedule() { if (this.stopped || this.busy) return; clearTimeout(this.timer); const d = Math.min(12_000, 500 * 2 ** this.attempt) * (0.75 + Math.random() * 0.5); this.timer = window.setTimeout(() => void this.now(), d); }
  async now() { if (this.busy || this.stopped) return; clearTimeout(this.timer); this.busy = true; this.attempt++; let ok = false; try { ok = await this.run(); } catch { /* ลองรอบถัดไป */ } this.busy = false; if (ok) this.attempt = 0; else this.schedule(); }
  stop() { this.stopped = true; clearTimeout(this.timer); }
}
