/** แกนจำลองเกมแบบไม่มีภาพ: เป็นผู้ตัดสินดาเมจ ดรอป EXP คูลดาวน์ และคำสั่งทั้งหมด (ออฟไลน์รันในเบราว์เซอร์) */
import { ITEMS, MONSTERS, SKILLS, WORLD } from '../data/index.ts';
import { STAT_KEYS, type Character, type Cmd, type Derived, type GameEvent, type Item, type MonsterDef, type Rect, type Result } from '../types.ts';
import type { Grid } from '../world/collision.ts';
import { inRect, zoneAt } from '../world/zones.ts';
import { addExp, levelFactor, monsterHit, playerHit, rollLoot, type Hit, type Rng } from './combat.ts';
import { addItem, equip, makeItem, sellPrice, takeItem, unequip } from './inventory.ts';
import { derive, expNeed } from './stats.ts';

export interface PlayerEnt {
  id: string; ch: Character; d: Derived; x: number; z: number; dir: number; mx: number; mz: number; moving: boolean; dead: boolean;
  target: string | null; atkAt: number; cds: Record<string, number>; fightAt: number; regenAt: number; useAt: number;
}
export interface Mob {
  id: string; kind: string; def: MonsterDef; x: number; z: number; hx: number; hz: number; home: { x: number; z: number }; dir: number; hp: number; maxHp: number; area: Rect; respawn: number;
  state: 'idle' | 'chase' | 'return' | 'dead'; target: string | null; atkAt: number; until: number; gx: number; gz: number; moving: boolean; dmg: Map<string, number>; stuck: number;
}
export const upgradeCost = (up: number) => Math.round(120 * Math.pow(up + 1, 1.7));
export const UP_MAX = 5;
const LEASH = 20;
const angTo = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, bz - az);

export class GameSim {
  grid: Grid; rng: Rng; now = 0; players = new Map<string, PlayerEnt>(); mobs = new Map<string, Mob>(); events: GameEvent[] = [];
  constructor(grid: Grid, rng: Rng = Math.random) {
    this.grid = grid; this.rng = rng; let n = 0;
    for (const s of WORLD.spawns) for (let i = 0; i < s.n; i++) {
      const p = this.spot(s.rect), def = MONSTERS[s.mob], id = 'm' + n++;
      this.mobs.set(id, { id, kind: s.mob, def, x: p.x, z: p.z, hx: p.x, hz: p.z, home: p, dir: rng() * 6.28, hp: def.hp, maxHp: def.hp, area: s.rect, respawn: s.respawn, state: 'idle', target: null, atkAt: 0, until: rng() * 4, gx: p.x, gz: p.z, moving: false, dmg: new Map(), stuck: 0 });
    }
  }
  private spot(r: Rect) { for (let i = 0; i < 40; i++) { const x = r[0] + this.rng() * (r[2] - r[0]), z = r[1] + this.rng() * (r[3] - r[1]); if (this.grid.free(x, z, undefined, 0.6)) return { x, z }; } return this.grid.nearestFree((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 30) ?? { x: r[0], z: r[1] }; }
  addPlayer(ch: Character): PlayerEnt {
    const q = this.grid.nearestFree(ch.x, ch.z) ?? { x: WORLD.spawn[0], z: WORLD.spawn[1] };
    const p: PlayerEnt = { id: ch.id, ch, d: derive(ch), x: q.x, z: q.z, dir: 0, mx: 0, mz: 0, moving: false, dead: ch.hp <= 0, target: null, atkAt: 0, cds: {}, fightAt: -99, regenAt: 0, useAt: 0 };
    this.players.set(ch.id, p); this.refresh(p); return p;
  }
  removePlayer(id: string) { this.players.delete(id); for (const m of this.mobs.values()) { m.dmg.delete(id); if (m.target === id) this.goHome(m); } }
  refresh(p: PlayerEnt) { p.d = derive(p.ch); p.ch.hp = Math.min(p.ch.hp, p.d.maxHp); p.ch.sp = Math.min(p.ch.sp, p.d.maxSp); }
  input(id: string, mx: number, mz: number) { const p = this.players.get(id); if (!p) return; const l = Math.hypot(mx, mz), k = l > 1 ? 1 / l : 1; p.mx = mx * k; p.mz = mz * k; }

  // ---------- คำสั่งจากผู้เล่น ----------
  command(id: string, cmd: Cmd): Result {
    const p = this.players.get(id); if (!p) return { ok: false, err: 'no_player' };
    const c = p.ch, no = (err: string): Result => ({ ok: false, err });
    if (cmd.c === 'respawn') { if (!p.dead) return no('alive'); p.dead = false; [p.x, p.z] = WORLD.spawn; c.x = p.x; c.z = p.z; c.hp = Math.ceil(p.d.maxHp * 0.6); c.sp = Math.max(c.sp, p.d.maxSp * 0.4); return { ok: true }; }
    if (cmd.c === 'bot') { c.bot = cmd.cfg; return { ok: true }; }
    if (p.dead) return no('dead');
    switch (cmd.c) {
      case 'target': { const m = cmd.id ? this.mobs.get(cmd.id) : null; p.target = m && m.state !== 'dead' ? m.id : null; return { ok: true }; }
      case 'skill': return this.castSkill(p, c.bar[cmd.slot] ?? '');
      case 'use': {
        const it = c.inv.find(q => q.uid === cmd.uid), d = it && ITEMS[it.id]; if (!it || !d || d.type !== 'use') return no('no_item');
        if (this.now < p.useAt) return no('cooldown');
        if (!takeItem(c.inv, it.uid, 1)) return no('no_item'); p.useAt = this.now + 1;
        if (d.heal) this.heal(p, d.heal, 'hp'); if (d.sp) this.heal(p, d.sp, 'sp'); return { ok: true };
      }
      case 'equip': { const r = equip(c, cmd.uid); this.refresh(p); return r; }
      case 'unequip': { const r = unequip(c, cmd.slot); this.refresh(p); return r; }
      case 'stats': {
        let n = 0; for (const k of STAT_KEYS) { const v = cmd.add[k] ?? 0; if (!Number.isInteger(v) || v < 0) return no('bad_input'); n += v; }
        if (n > c.pts) return no('no_points'); for (const k of STAT_KEYS) c.stats[k] += cmd.add[k] ?? 0; c.pts -= n; this.refresh(p); return { ok: true };
      }
      case 'buy': {
        if (!this.nearNpc(p, 'shop')) return no('too_far'); if (!WORLD.shop.includes(cmd.id) || !Number.isInteger(cmd.qty) || cmd.qty < 1 || cmd.qty > 99) return no('bad_input');
        const q = ITEMS[cmd.id].type === 'equip' ? 1 : cmd.qty, cost = ITEMS[cmd.id].price * q; if (c.coin < cost) return no('no_coin');
        if (!addItem(c.inv, makeItem(cmd.id, q))) return no('bag_full'); c.coin -= cost; return { ok: true };
      }
      case 'sell': { if (!this.nearNpc(p, 'shop')) return no('too_far'); const it = takeItem(c.inv, cmd.uid, cmd.qty); if (!it) return no('no_item'); const n = sellPrice(it) * it.qty; c.coin += n; return { ok: true, coin: n }; }
      case 'upgrade': {
        if (!this.nearNpc(p, 'smith')) return no('too_far'); const w = c.equip.weapon; if (!w) return no('no_weapon'); const up = w.up ?? 0; if (up >= UP_MAX) return no('max'); const cost = upgradeCost(up);
        if (c.coin < cost) return no('no_coin'); c.coin -= cost; w.up = up + 1; this.refresh(p); return { ok: true };
      }
    }
  }
  nearNpc(p: PlayerEnt, id: string) { const n = WORLD.npcs.find(q => q.id === id)!; return Math.hypot(n.x - p.x, n.z - p.z) < 7; }
  private heal(p: PlayerEnt, n: number, k: 'hp' | 'sp') { const mx = k === 'hp' ? p.d.maxHp : p.d.maxSp, v = Math.round(Math.min(n, mx - p.ch[k])); p.ch[k] += v; if (v > 0) this.events.push({ t: 'heal', id: p.id, n: v, k }); }
  private castSkill(p: PlayerEnt, id: string): Result {
    const s = SKILLS[id], c = p.ch; if (!s || s.cls !== c.cls) return { ok: false, err: 'no_skill' };
    if (this.now < (p.cds[id] ?? 0)) return { ok: false, err: 'cooldown' }; if (c.sp < s.sp) return { ok: false, err: 'no_sp' };
    let hits: Mob[] = [];
    if (s.target === 'enemy') { const m = p.target && this.mobs.get(p.target); if (!m || m.state === 'dead') return { ok: false, err: 'no_target' }; if (Math.hypot(m.x - p.x, m.z - p.z) > (s.range ?? 2.5) + m.def.scale * 0.5) return { ok: false, err: 'range' }; hits = [m]; }
    if (s.target === 'aoe') { hits = [...this.mobs.values()].filter(m => m.state !== 'dead' && Math.hypot(m.x - p.x, m.z - p.z) <= (s.radius ?? 3) + m.def.scale * 0.5); if (!hits.length) return { ok: false, err: 'no_target' }; }
    c.sp -= s.sp; p.cds[id] = this.now + s.cd; this.events.push({ t: 'cast', id: p.id, skill: id, x: hits[0]?.x ?? p.x, z: hits[0]?.z ?? p.z });
    if (s.kind === 'heal') this.heal(p, p.d.maxHp * (s.pct ?? 0.2), 'hp');
    else for (const m of hits) this.hurt(m, p, playerHit(p.d, m.def, s.mult ?? 1, s.stat ?? 'atk', this.rng));
    return { ok: true };
  }
  private hurt(m: Mob, p: PlayerEnt, h: Hit) {
    if (m.state === 'return') h = { n: 0, crit: false, miss: true };   // มอนที่กำลังกลับที่เดิมไม่รับดาเมจ กันการลากมอนไปค้าง
    this.events.push({ t: 'dmg', on: 'm', id: m.id, by: p.id, n: h.n, crit: h.crit, miss: h.miss }); p.fightAt = this.now; if (h.miss) return;
    const n = Math.min(m.hp, h.n); m.hp -= n; m.dmg.set(p.id, (m.dmg.get(p.id) ?? 0) + n);
    if (m.state === 'idle') { m.state = 'chase'; m.target = p.id; m.atkAt = Math.max(m.atkAt, this.now + 0.4); }
    if (m.hp <= 0) this.kill(m, p);
  }
  private kill(m: Mob, by: PlayerEnt) {
    m.state = 'dead'; m.moving = false; m.until = this.now + m.respawn; this.events.push({ t: 'kill', id: m.id, mob: m.kind, by: by.id });
    let top = by, best = 0; for (const [id, n] of m.dmg) { const q = this.players.get(id); if (q && n > best) { best = n; top = q; } }
    for (const [id, n] of m.dmg) {
      const p = this.players.get(id); if (!p || p.dead) continue;
      const exp = Math.max(1, Math.round(m.def.exp * n / m.maxHp * levelFactor(p.ch.lv, m.def.lv))); let coin = 0, items: Item[] = [];
      if (p === top) { const l = rollLoot(m.kind, this.rng); coin = l.coin; items = l.items.filter(it => addItem(p.ch.inv, it) || (this.events.push({ t: 'note', id: p.id, key: 'bag_full' }), false)); p.ch.coin += coin; }
      const up = addExp(p.ch, exp); this.events.push({ t: 'gain', id: p.id, exp, coin, items });
      if (up) { this.refresh(p); p.ch.hp = p.d.maxHp; p.ch.sp = p.d.maxSp; this.events.push({ t: 'level', id: p.id, lv: p.ch.lv }); }
    }
    m.dmg.clear(); for (const p of this.players.values()) if (p.target === m.id) p.target = null;
  }
  private goHome(m: Mob) { m.state = 'return'; m.target = null; m.dmg.clear(); m.hp = m.maxHp; m.stuck = 0; }

  // ---------- เดินเวลา ----------
  tick(dt: number) {
    this.now += dt;
    for (const p of this.players.values()) this.tickPlayer(p, dt);
    for (const m of this.mobs.values()) this.tickMob(m, dt);
  }
  private tickPlayer(p: PlayerEnt, dt: number) {
    if (p.dead) { p.moving = false; return; }
    p.moving = false;
    if (p.mx || p.mz) { p.moving = this.grid.move(p, p.mx * p.d.speed * dt, p.mz * p.d.speed * dt); p.dir = Math.atan2(p.mx, p.mz); p.ch.x = p.x; p.ch.z = p.z; }
    if (this.now >= p.regenAt) { p.regenAt = this.now + 1; const calm = this.now - p.fightAt > 5, safe = zoneAt(p.x, p.z).safe; const k = safe ? 0.08 : calm ? 0.03 : 0.004; p.ch.hp = Math.min(p.d.maxHp, p.ch.hp + p.d.maxHp * k); p.ch.sp = Math.min(p.d.maxSp, p.ch.sp + p.d.maxSp * (safe ? 0.1 : calm ? 0.04 : 0.015)); }
    const m = p.target && this.mobs.get(p.target); if (!m || m.state === 'dead') { p.target = null; return; }
    if (Math.hypot(m.x - p.x, m.z - p.z) > p.d.range + m.def.scale * 0.5) return;
    if (!p.moving) p.dir = angTo(p.x, p.z, m.x, m.z);
    if (this.now >= p.atkAt) { p.atkAt = this.now + 1 / p.d.aspd; this.events.push({ t: 'swing', id: p.id }); this.hurt(m, p, playerHit(p.d, m.def, 1, 'atk', this.rng)); }
  }
  private tickMob(m: Mob, dt: number) {
    m.moving = false;
    if (m.state === 'dead') { if (this.now >= m.until) { const h = m.home, q = this.spot([h.x - 4, h.z - 4, h.x + 4, h.z + 4]); Object.assign(m, { x: q.x, z: q.z, hx: q.x, hz: q.z, gx: q.x, gz: q.z, hp: m.maxHp, state: 'idle', target: null, until: this.now + 2, stuck: 0 }); m.dmg.clear(); } return; }
    const go = (x: number, z: number, sp: number) => { const d = Math.hypot(x - m.x, z - m.z); if (d < 0.15) return true; const s = Math.min(d, sp * dt), ox = m.x, oz = m.z; m.dir = angTo(m.x, m.z, x, z); m.moving = this.grid.move(m, (x - m.x) / d * s, (z - m.z) / d * s); m.stuck = Math.hypot(m.x - ox, m.z - oz) < s * 0.3 ? m.stuck + dt : 0; return false; };
    if (m.state === 'return') { if (go(m.hx, m.hz, m.def.speed * 2.2) || m.stuck > 2) { if (m.stuck > 2) { m.x = m.hx; m.z = m.hz; } m.state = 'idle'; m.stuck = 0; m.until = this.now + 1; } return; }
    if (m.state === 'idle') {
      if (m.def.aggro) for (const p of this.players.values()) if (!p.dead && Math.hypot(p.x - m.x, p.z - m.z) < m.def.aggro && !zoneAt(p.x, p.z).safe) { m.state = 'chase'; m.target = p.id; m.atkAt = this.now + 0.6; return; }
      if (this.now > m.until) { m.until = this.now + 3 + this.rng() * 5; const a = this.rng() * 6.28, r = this.rng() * 4; m.gx = m.hx + Math.cos(a) * r; m.gz = m.hz + Math.sin(a) * r; if (!inRect(m.area, m.gx, m.gz)) { m.gx = m.hx; m.gz = m.hz; } }
      go(m.gx, m.gz, m.def.speed * 0.5); return;
    }
    const p = m.target ? this.players.get(m.target) : undefined;
    if (!p || p.dead || zoneAt(p.x, p.z).safe || Math.hypot(m.x - m.hx, m.z - m.hz) > LEASH || m.stuck > 3) return this.goHome(m);
    const d = Math.hypot(p.x - m.x, p.z - m.z), reach = 1.3 + m.def.scale * 0.5;
    if (d > reach) { go(p.x, p.z, m.def.speed * 1.35); return; }
    m.dir = angTo(m.x, m.z, p.x, p.z);
    if (this.now >= m.atkAt) {
      m.atkAt = this.now + (m.def.boss ? 1.4 : 1.7); p.fightAt = this.now; const h = monsterHit(m.def, p.d, this.rng);
      this.events.push({ t: 'dmg', on: 'p', id: p.id, by: m.id, n: h.n, crit: false, miss: h.miss }); p.ch.hp -= h.n;
      if (p.ch.hp <= 0) { p.ch.hp = 0; p.dead = true; p.target = null; p.mx = p.mz = 0; p.ch.exp = Math.max(0, p.ch.exp - Math.floor(expNeed(p.ch.lv) * 0.03)); this.events.push({ t: 'dead', id: p.id }); this.goHome(m); }
    }
  }
}
