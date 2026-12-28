import type { WebSocket } from 'ws';
import { AOI, F_DEAD, F_DRONE, F_MOVING, F_STUN, F_WEAK, MAX_REMOTE, type Move, type MobRow, type PlayerRow, type ServerMsg, type Snap } from '../../shared/protocol/messages.ts';
import { GameSim, type PlayerEnt } from '../../src/game/systems/simulation.ts';
import type { Character, GameEvent } from '../../src/game/types.ts';
import type { Grid } from '../../src/game/world/collision.ts';
import type { Account, Session } from './accounts.ts';
import { Bucket, MoveBudget, Strikes } from './antiCheat.ts';
import { ChatGate } from './social/chat.ts';
/** ผู้เล่นที่อยู่ในเกม หนึ่งบัญชีมีได้ก้อนเดียว ws เป็น null ช่วงรอต่อกลับ */
export class Live {
  ws: WebSocket | null; acc: Account; session: Session; ip: string; ch!: Channel; p!: PlayerEnt; ack = 0; tp = 0; goneAt = 0; dirty = true;
  seen = new Map<string, string>(); meta = new Map<string, string>(); sent: Record<string, string> = {}; lastB = ''; lastC = ''; ev: GameEvent[] = [];
  budget: MoveBudget; bucket: Bucket; strikes: Strikes; chat: ChatGate; flooded = 0; /** เงินจากการล่าที่ยังไม่ลง audit */ farmed = 0;
  constructor(ws: WebSocket, acc: Account, session: Session, ip: string) { const now = Date.now(); this.ws = ws; this.acc = acc; this.session = session; this.ip = ip; this.budget = new MoveBudget(now); this.bucket = new Bucket(120, 60, now); this.strikes = new Strikes(now); this.chat = new ChatGate(now); }
  get id() { return this.acc.id; }
  send(m: ServerMsg) { const w = this.ws; if (!w || w.readyState !== 1) return; if (w.bufferedAmount > 1_000_000) return w.terminate(); w.send(JSON.stringify(m)); }
  forget() { this.seen.clear(); this.meta.clear(); this.sent = {}; this.lastB = this.lastC = ''; this.dirty = true; this.ev = []; }
  /** ส่งเฉพาะส่วนของตัวละครที่เปลี่ยน */
  flush() { if (!this.dirty || !this.ws) return; this.dirty = false; const ch: Partial<Character> = {}, c = this.acc.ch as unknown as Record<string, unknown>; let n = 0; for (const k in c) { if (k === 'x' || k === 'z' || k === 'hp' || k === 'sp') continue; const s = JSON.stringify(c[k]); if (this.sent[k] !== s) { this.sent[k] = s; (ch as Record<string, unknown>)[k] = c[k]; n++; } } if (n) this.send({ t: 'self', ch }); }
  markSent() { const c = this.acc.ch as unknown as Record<string, unknown>; for (const k in c) this.sent[k] = JSON.stringify(c[k]); this.dirty = false; }
}
const r2 = (n: number) => Math.round(n * 100) / 100, r4 = (n: number) => Math.round(n * 1e4) / 1e4;
/** หนึ่งแชนแนล = แผนที่ทั้งโรงเรียนหนึ่งชุด โซน/อาคารเป็นพื้นที่ในแผนที่เดียวกัน เดินข้ามได้โดยไม่ย้ายห้อง */
export class Channel {
  id: number; sim: GameSim; live = new Map<string, Live>(); guildOf: (id: string) => string = () => ''; private last = 0; slow = 0;
  constructor(id: number, grid: Grid) { this.id = id; this.sim = new GameSim(grid); }
  add(l: Live) { l.ch = this; l.p = this.sim.addPlayer(l.acc.ch); l.acc.ch.x = l.p.x; l.acc.ch.z = l.p.z; l.acc.channel = this.id; l.forget(); this.live.set(l.id, l); }
  remove(l: Live) { this.sim.removePlayer(l.id); this.live.delete(l.id); }
  /** เดินตามคำสั่งของไคลเอนต์ด้วยกริดและความเร็วของเซิร์ฟเวอร์ ไคลเอนต์ส่งตำแหน่งมาเองไม่ได้ */
  move(l: Live, seq: number, moves: Move[], now: number) {
    for (let i = 0; i < moves.length; i++) { const s = seq + i, [x, z, dt] = moves[i]; if (s <= l.ack) continue; if (s > l.ack + 2000) return; l.ack = s; if (l.budget.spend(dt, now)) this.sim.step(l.p, x / 100, z / 100, dt / 1000); }
  }
  tick(dt: number) { if (!this.live.size) return; this.sim.tick(dt); this.route(); }
  private route() {
    for (const e of this.sim.events) for (const l of this.live.values()) {
      const own = 'id' in e && e.id === l.id, by = 'by' in e && e.by === l.id; if (own || by) { l.ev.push(e); if (e.t !== 'dmg' && e.t !== 'swing' && e.t !== 'shot') l.dirty = true; continue; }
      if (e.t === 'gain' || e.t === 'note' || e.t === 'heal' || e.t === 'quest') continue; if (('id' in e && l.seen.has(e.id)) && l.ev.length < 60) l.ev.push(e);
    } this.sim.events = [];
  }
  snapshot() {
    const now = this.sim.now; this.last = now; const ps = [...this.live.values()], pr = new Map<string, [string, PlayerRow, string]>();
    for (const q of ps) { const p = q.p, row: PlayerRow = [q.id, r2(p.x), r2(p.z), r2(p.dir), r2(p.ch.hp / p.d.maxHp), (p.moving ? F_MOVING : 0) | (p.dead ? F_DEAD : 0) | ((p.buffs.tech_drone ?? 0) > now ? F_DRONE : 0)]; pr.set(q.id, [JSON.stringify(row), row, JSON.stringify([p.ch.name, p.ch.cls, p.ch.lv, this.guildOf(q.id), p.ch.look])]); }
    const mr = [...this.sim.mobs.values()].map(m => { const row: MobRow = [m.id, r2(m.x), r2(m.z), r2(m.dir), Math.ceil(m.hp), (m.moving ? F_MOVING : 0) | (m.state === 'dead' ? F_DEAD : 0) | (m.weak && m.weak.until > now ? F_WEAK : 0) | (m.stun > now ? F_STUN : 0)]; return [m, JSON.stringify(row), row] as const; });
    for (const l of ps) {
      if (!l.ws) { l.ev = []; continue; } if (l.ws.bufferedAmount > 200_000) { this.slow++; continue; }   // เน็ตช้า: ข้ามภาพนี้ไป ภาพถัดไปแทนกันได้
      const p = l.p, s: Snap = { t: 'snap', at: r4(now), a: l.ack, me: { x: r4(p.x), z: r4(p.z), hp: r2(p.ch.hp), sp: r2(p.ch.sp), tp: l.tp, tg: p.target, dead: p.dead } }, cur = new Set<string>(), out: PlayerRow[] = [], mob: MobRow[] = [];
      const near = ps.filter(q => q !== l && Math.hypot(q.p.x - p.x, q.p.z - p.z) < AOI + (l.seen.has(q.id) ? 4 : 0)); if (near.length > MAX_REMOTE) near.sort((a, b) => Math.hypot(a.p.x - p.x, a.p.z - p.z) - Math.hypot(b.p.x - p.x, b.p.z - p.z)).length = MAX_REMOTE;
      for (const q of near) { const [str, row, meta] = pr.get(q.id)!; cur.add(q.id); if (l.meta.get(q.id) !== meta) { l.meta.set(q.id, meta); (s.pm ??= {})[q.id] = JSON.parse(meta); } if (l.seen.get(q.id) !== str) { l.seen.set(q.id, str); out.push(row); } }
      for (const [m, str, row] of mr) { if (Math.hypot(m.x - p.x, m.z - p.z) > AOI + (l.seen.has(m.id) ? 4 : 0) && p.target !== m.id) continue; if (m.state === 'dead' && !l.seen.has(m.id)) continue; cur.add(m.id); if (!l.meta.has(m.id)) { l.meta.set(m.id, '1'); (s.mm ??= {})[m.id] = [m.kind, m.maxHp]; } if (l.seen.get(m.id) !== str) { l.seen.set(m.id, str); mob.push(row); } }
      for (const k of l.seen.keys()) if (!cur.has(k)) { l.seen.delete(k); l.meta.delete(k); (s.g ??= []).push(k); }
      if (out.length) s.p = out; if (mob.length) s.m = mob; if (l.ev.length) { s.ev = l.ev; l.ev = []; } const b = JSON.stringify(p.buffs), c = JSON.stringify(p.cds); if (b !== l.lastB) { l.lastB = b; s.b = p.buffs; } if (c !== l.lastC) { l.lastC = c; s.c = p.cds; }
      l.flush(); l.send(s);
    }
  }
}
