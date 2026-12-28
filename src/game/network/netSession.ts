import { F_DEAD, F_DRONE, F_MOVING, F_STUN, F_WEAK, MAX_MOVES, MOVE_MS, PROTOCOL_V, type ChannelInfo, type ChatLine, type ChatScope, type GuildAct, type GuildState, type Move, type PartyAct, type PartyState, type ServerMsg, type Snap } from '../../../shared/protocol/index.ts';
import { SKILLS } from '../data/index.ts';
import type { MobView, PlayerView, SelfView, Session } from '../systems/session.ts';
import { derive } from '../systems/stats.ts';
import type { Character, Cmd, GameEvent, Mods, Result } from '../types.ts';
import type { Grid } from '../world/collision.ts';
import { Refused, type Auth } from './auth.ts';
import { SnapshotInterpolator } from './interpolator.ts';
import { ReconnectManager } from './reconnect.ts';
import type { TransportAdapter } from './transport.ts';
export type NetStatus = 'online' | 'reconnecting' | 'stopped';
export interface Invite { kind: 'party' | 'guild'; id: string; from: string; name: string }
/** ผลทดสอบจากเซิร์ฟเวอร์คือความจริงเสมอ: เครื่องนี้ทำนายเฉพาะการเดินของตัวเอง และไม่เขียนอะไรลง localStorage */
export class NetSession implements Session {
  readonly online = true; me!: SelfView; now = 0; grid: Grid; testJob = false; status: NetStatus = 'reconnecting'; why = ''; channel = 1; channels: ChannelInfo[] = []; party: PartyState | null = null; guild: GuildState | null = null; marketMode = 'open'; auth: Auth; /** เวลาไปกลับของข้อความ (ms) */ ping: number | null = null; private pingAt = 0;
  onEmote: (id: string, e: string) => void = () => {}; onMarket: (mode: string) => void = () => {};
  onChat: (l: ChatLine) => void = () => {}; onSocial: () => void = () => {}; onInvite: (i: Invite) => void = () => {}; onStatus: () => void = () => {}; onSelf: () => void = () => {}; retry: ReconnectManager;
  private tr: TransportAdapter; private ip = new SnapshotInterpolator(); private ents = new Map<string, MobView>(); private ppl = new Map<string, PlayerView>(); private ev: GameEvent[] = []; private n = 0; private wait = new Map<number, (r: Result) => void>();
  private seq = 0; private pend: { s: number; m: Move }[] = []; private out: Move[] = []; private outFrom = 0; private outAt = 0; private carry = 0; private mx = 0; private mz = 0; private px = 0; private pz = 0; private ex = 0; private ez = 0; private tp = 0; private heard = 0; private tgHold = 0; private welcome: ((ok: boolean) => void) | null = null;
  constructor(grid: Grid, auth: Auth, tr: TransportAdapter) {
    this.grid = grid; this.auth = auth; this.tr = tr; tr.onMessage = m => this.on(m); tr.onClose = () => this.lost();
    this.retry = new ReconnectManager(async () => { this.onStatus(); if (this.why === 'auth') try { await this.auth.renew(); } catch (e) { if (e instanceof Refused) { this.stop('auth'); return false; } throw e; } return this.open(); });
  }
  /** เข้าเกมครั้งแรก: โยน error ถ้าต่อไม่ได้ เพื่อให้หน้าเว็บสลับไปโหมดออฟไลน์ */
  async start() { if (!await this.open()) { this.retry.stop(); this.tr.close(); throw new Error(this.why || 'connect'); } }
  private async open() {
    await this.tr.connect(); const ok = new Promise<boolean>(r => { this.welcome = r; setTimeout(() => r(false), 6000); }); this.tr.send({ t: 'hello', v: PROTOCOL_V, token: this.auth.token }); const good = await ok; this.welcome = null; if (!good) this.tr.close(); return good;
  }
  private lost() {
    this.welcome?.(false); for (const f of this.wait.values()) f({ ok: false, err: 'net' }); this.wait.clear(); if (this.status === 'stopped' || !this.me) return; const was = this.status; this.status = 'reconnecting'; this.ping = null; this.me.moving = false; this.onStatus(); if (was === 'online') this.retry.schedule();
  }
  private stop(why: string) { this.why = why; this.status = 'stopped'; this.retry.stop(); this.onStatus(); }
  private on(m: ServerMsg) {
    this.heard = performance.now();
    switch (m.t) {
      case 'welcome': {
        const d = derive(m.ch); this.now = m.at; this.reset();
        if (this.me) { Object.assign(this.me, { id: m.id, d, dead: m.ch.hp <= 0, target: null, cds: {}, buffs: {} }); Object.assign(this.me.ch, m.ch); } else this.me = { id: m.id, ch: m.ch, d, x: m.ch.x, z: m.ch.z, dir: 0, moving: false, dead: m.ch.hp <= 0, target: null, cds: {}, buffs: {} };
        this.px = this.me.x = m.ch.x; this.pz = this.me.z = m.ch.z; this.channel = m.channel; this.channels = m.channels; this.testJob = m.testJob; this.marketMode = m.market; this.status = 'online'; this.why = ''; this.welcome?.(true); this.onStatus(); this.onSelf(); return;
      }
      case 'snap': if (this.me) this.snap(m); return;
      case 'self': Object.assign(this.me.ch, m.ch); this.rederive(); this.onSelf(); return;
      case 'res': this.wait.get(m.n)?.(m.r); this.wait.delete(m.n); return;
      case 'moved': this.channel = m.channel; this.channels = m.channels; this.now = m.at; this.reset(false); this.onSocial(); return;
      case 'chat': this.onChat(m.l); return; case 'party': this.party = m.p; this.onSocial(); return; case 'guild': this.guild = m.g; this.onSocial(); return; case 'invite': this.onInvite(m); return;
      case 'kick': this.why = m.why; if (m.why !== 'auth' && m.why !== 'restart' && m.why !== 'full') this.stop(m.why); return; case 'pong': { const ms = Math.max(0, Math.floor(performance.now()) - m.c); this.ping = this.ping === null ? ms : Math.round(this.ping * 0.6 + ms * 0.4); return; }
      case 'emote': this.onEmote(m.id, m.e); return; case 'market': this.marketMode = m.mode; this.onMarket(m.mode); return;
    }
  }
  private reset(seq = true) { this.ip.clear(); this.ents.clear(); this.ppl.clear(); this.pend = []; this.out = []; this.ex = this.ez = 0; if (seq) { this.seq = 0; this.tp = 0; } }
  private rederive() { const b = this.me.buffs; this.me.d = derive(this.me.ch, Object.keys(b).filter(k => b[k] > this.now).map(k => SKILLS[k].mods as Mods)); }
  private snap(m: Snap) {
    const me = this.me; if (Math.abs(m.at - this.now) > 0.4) this.now = m.at; else this.now += (m.at - this.now) * 0.1;
    if (m.b) { me.buffs = m.b; this.rederive(); } if (m.c) me.cds = m.c; me.ch.hp = m.me.hp; me.ch.sp = m.me.sp; me.dead = m.me.dead; if (performance.now() > this.tgHold) me.target = m.me.tg;
    // แก้ตำแหน่งตามเซิร์ฟเวอร์ แล้วเล่นคำสั่งที่เซิร์ฟเวอร์ยังไม่ได้รับซ้ำ
    this.pend = this.pend.filter(q => q.s > m.a); const jump = m.me.tp !== this.tp || me.dead; this.tp = m.me.tp; if (jump) { this.pend = []; this.out = []; }
    const p = { x: m.me.x, z: m.me.z }; for (const q of this.pend) this.walk(p, q.m); const ox = this.px + this.ex, oz = this.pz + this.ez; this.px = p.x; this.pz = p.z; this.ex = ox - p.x; this.ez = oz - p.z; if (jump || Math.hypot(this.ex, this.ez) > 3) this.ex = this.ez = 0;
    for (const [id, [name, cls, lv, guild, look]] of Object.entries(m.pm ?? {})) { const o = this.ppl.get(id); if (o) Object.assign(o, { name, cls, lv, guild, look }); else this.ppl.set(id, { id, name, cls, lv, guild, look, x: 0, z: 0, dir: 0, hp: 1, moving: false, dead: false, drone: false }); }
    for (const [id, x, z, dir, hp, f] of m.p ?? []) { const o = this.ppl.get(id); if (!o) continue; o.hp = hp; o.moving = !!(f & F_MOVING); o.dead = !!(f & F_DEAD); o.drone = !!(f & F_DRONE); this.ip.push(id, m.at, { x, z, dir }); }
    for (const [id, [kind, maxHp]] of Object.entries(m.mm ?? {})) this.ents.set(id, { id, kind, maxHp, x: 0, z: 0, dir: 0, hp: maxHp, moving: false, dead: false, weak: null });
    for (const [id, x, z, dir, hp, f] of m.m ?? []) { const o = this.ents.get(id); if (!o) continue; const back = o.dead && !(f & F_DEAD); o.hp = hp; o.moving = !!(f & F_MOVING); o.dead = !!(f & F_DEAD); o.weak = f & F_WEAK ? { until: this.now + 1 } : null; o.stun = f & F_STUN ? this.now + 1 : 0; this.ip.push(id, m.at, { x, z, dir }, back); }
    for (const id of m.g ?? []) { this.ppl.delete(id); this.ents.delete(id); this.ip.drop(id); } if (m.ev) this.ev.push(...m.ev);
  }
  private walk(p: { x: number; z: number }, m: Move) { const k = this.me.d.speed * m[2] / 1000; this.grid.move(p, m[0] / 100 * k, m[1] / 100 * k); }
  *mobs() { yield* this.ents.values(); }
  mob(id: string | null) { return id ? this.ents.get(id) : undefined; }
  players() { return this.ppl.values(); }
  teamHp() { const me = this.me; return Math.min(100, ...(this.party?.members ?? []).filter(q => q.on && q.hp > 0 && q.id !== me.id && q.ch === this.channel && Math.hypot(q.x - me.x, q.z - me.z) < 12).map(q => q.hp / q.maxHp * 100)); }
  input(mx: number, mz: number) { this.mx = mx; this.mz = mz; }
  update(dt: number): GameEvent[] {
    const me = this.me, t = performance.now(); if (this.status !== 'online') return []; if (t - this.heard > 5000) { this.tr.close(); this.lost(); return []; }
    if (t >= this.pingAt) { this.pingAt = t + 2000; this.tr.send({ t: 'ping', c: Math.floor(t) }); }
    this.now += dt; this.carry = Math.min(100, this.carry + dt * 1000); const ms = Math.floor(this.carry), l = Math.hypot(this.mx, this.mz), k = l > 1 ? 1 / l : 1, x = Math.trunc(this.mx * k * 100), z = Math.trunc(this.mz * k * 100); this.carry -= ms; me.moving = false;
    if (ms > 0 && (x || z) && !me.dead) { const m: Move = [x, z, ms], p = { x: this.px, z: this.pz }; this.walk(p, m); me.moving = p.x !== this.px || p.z !== this.pz; this.px = p.x; this.pz = p.z; me.dir = Math.atan2(x, z); this.seq++; if (!this.out.length) this.outFrom = this.seq; this.out.push(m); this.pend.push({ s: this.seq, m }); if (this.pend.length > 1500) this.pend.shift(); }
    else if (me.target && !me.dead) { const q = this.ents.get(me.target); if (q && Math.hypot(q.x - me.x, q.z - me.z) < me.d.range + 1) me.dir = Math.atan2(q.x - me.x, q.z - me.z); }
    if (this.out.length && (t - this.outAt >= MOVE_MS || this.out.length >= MAX_MOVES)) { this.outAt = t; this.tr.send({ t: 'mv', s: this.outFrom, m: this.out }); this.out = []; }
    const e = Math.exp(-dt * 10); this.ex *= e; this.ez *= e; me.x = this.px + this.ex; me.z = this.pz + this.ez; me.ch.x = me.x; me.ch.z = me.z;
    for (const o of this.ents.values()) this.ip.sample(o.id, this.now, o); for (const o of this.ppl.values()) this.ip.sample(o.id, this.now, o); const ev = this.ev; this.ev = []; return ev;
  }
  private ask(f: (n: number) => Parameters<TransportAdapter['send']>[0]): Promise<Result> { return new Promise(ok => { const n = ++this.n; if (this.status !== 'online' || !this.tr.send(f(n))) return ok({ ok: false, err: 'net' }); this.wait.set(n, ok); setTimeout(() => { if (this.wait.delete(n)) ok({ ok: false, err: 'net' }); }, 8000); }); }
  cmd(c: Cmd) { if (c.c === 'target') { this.me.target = c.id; this.tgHold = performance.now() + 400; } return this.ask(n => ({ t: 'cmd', n, c })); }
  moveChannel(to: number) { return this.ask(n => ({ t: 'ch', n, to })); }
  partyAct(act: PartyAct) { return this.ask(n => ({ t: 'party', n, act })); }
  guildAct(act: GuildAct) { return this.ask(n => ({ t: 'guild', n, act })); }
  chat(to: ChatScope, m: string) { return this.tr.send({ t: 'chat', to, m }); }
  quick(to: ChatScope, q: string) { return this.tr.send({ t: 'quick', to, q }); }
  emote(e: string) { return this.tr.send({ t: 'emote', e }); }
  save() { /* เซิร์ฟเวอร์เป็นคนบันทึก */ }
}
export type { Character };
