import type { CharLook, Character, Cmd, Derived, GameEvent, Result } from '../types.ts';
import type { Grid } from '../world/collision.ts';
import { GameSim, type PlayerEnt } from './simulation.ts';
import { TEST, writeSave } from './storage.ts';
/** สิ่งที่ภาพ/HUD ต้องใช้จากมอนสเตอร์ */
export interface MobView { id: string; kind: string; x: number; z: number; dir: number; hp: number; maxHp: number; moving: boolean; dead: boolean; weak?: { until: number } | null; /** โดนสตันถึงเวลา */ stun?: number }
export interface SelfView { id: string; ch: Character; d: Derived; x: number; z: number; dir: number; moving: boolean; dead: boolean; target: string | null; cds: Record<string, number>; buffs: Record<string, number> }
/** ผู้เล่นคนอื่นที่อยู่ในระยะมองเห็น */
export interface PlayerView { id: string; name: string; cls: string; lv: number; guild: string; look?: CharLook; x: number; z: number; dir: number; hp: number; moving: boolean; dead: boolean; drone: boolean }
/** ชั้นกลางระหว่างจอภาพกับตรรกะเกม: ออฟไลน์ = LocalSession, เฟส 3 จะเพิ่มตัวที่คุยกับเซิร์ฟเวอร์ */
export interface Session {
  me: SelfView; now: number; grid: Grid; testJob: boolean; online: boolean; players(): Iterable<PlayerView>;
  mobs(): Iterable<MobView>; mob(id: string | null): MobView | undefined;
  input(mx: number, mz: number): void; cmd(c: Cmd): Promise<Result>; update(dt: number): GameEvent[]; save(): void;
  /** HP% ต่ำสุดของเพื่อนปาร์ตี้ในระยะฮีล (100 = ไม่มีใครเจ็บ) */
  teamHp(): number;
}
export class LocalSession implements Session {
  readonly online = false; sim: GameSim; me: PlayerEnt; private saveIn = 5;
  constructor(grid: Grid, ch: Character) { this.sim = new GameSim(grid); this.sim.allowTestJob = import.meta.env.DEV || TEST;   // ปุ่มทดสอบเปลี่ยนสายมีเฉพาะตอนพัฒนาและห้องทดสอบ
    this.me = this.sim.addPlayer(ch); }
  get testJob() { return this.sim.allowTestJob; }
  get grid() { return this.sim.grid; }
  get now() { return this.sim.now; }
  players() { return []; }
  teamHp() { return 100; }
  *mobs() { for (const m of this.sim.mobs.values()) yield this.view(m); }
  private view(m: { state: string } & Omit<MobView, 'dead'>): MobView { return Object.assign(m, { dead: m.state === 'dead' }); }
  mob(id: string | null) { const m = id ? this.sim.mobs.get(id) : undefined; return m && this.view(m); }
  input(mx: number, mz: number) { this.sim.input(this.me.id, mx, mz); }
  async cmd(c: Cmd) { const r = this.sim.command(this.me.id, c); if (c.c !== 'target' && c.c !== 'skill' && r.ok) this.saveIn = Math.min(this.saveIn, 0.3); return r; }
  update(dt: number) { this.sim.tick(dt); this.saveIn -= dt; if (this.saveIn <= 0) this.save(); const e = this.sim.events; this.sim.events = []; return e; }
  /** ถูกเรียกเมื่อบันทึกลงเครื่องไม่สำเร็จ (พื้นที่เต็ม, โหมดส่วนตัว, เปิดซ้อนอีกแท็บ) */
  onSaveFail: () => void = () => {};
  save() { this.saveIn = 5; if (!writeSave(this.me.ch)) this.onSaveFail(); }
}
