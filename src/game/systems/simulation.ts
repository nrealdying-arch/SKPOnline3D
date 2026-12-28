/** แกนจำลองเกมแบบไม่มีภาพ: เป็นผู้ตัดสินดาเมจ ดรอป EXP คูลดาวน์ และคำสั่งทั้งหมด (ออฟไลน์รันในเบราว์เซอร์) */
import { ITEMS, LANDMARKS, MONSTERS, SKILLS, WORLD, type QuestStep } from '../data/index.ts';
import { STAT_KEYS, type Character, type Cmd, type Derived, type GameEvent, type Item, type Mods, type MonsterDef, type Rect, type Result } from '../types.ts';
import type { Grid } from '../world/collision.ts';
import { inRect, zoneAt } from '../world/zones.ts';
import { addExp, levelFactor, monsterHit, playerHit, rollLoot, type Hit, type Rng } from './combat.ts';
import { changeJob, fillBar, setBar, unlocked } from './classSystem.ts';
import { fuse } from './fusionSystem.ts';
import { INV_MAX, STORE_MAX, addItem, equip, makeItem, moveItem, sellPrice, takeItem, unequip } from './inventory.ts';
import { bumpQuests, claimQuest, questDay, syncQuests } from './questSystem.ts';
import { refine } from './refineSystem.ts';
import { derive, expNeed } from './stats.ts';

export interface PlayerEnt {
  id: string; ch: Character; d: Derived; x: number; z: number; dir: number; mx: number; mz: number; moving: boolean; dead: boolean;
  target: string | null; atkAt: number; cds: Record<string, number>; fightAt: number; regenAt: number; useAt: number;
  buffs: Record<string, number>; droneAt: number; moveAt: number; streak: { id: string; n: number };
}
/** สนามดาเมจที่วางไว้บนพื้น */
interface Field { p: PlayerEnt; skill: string; x: number; z: number; left: number; next: number }
export interface Mob {
  id: string; kind: string; def: MonsterDef; x: number; z: number; hx: number; hz: number; home: { x: number; z: number }; dir: number; hp: number; maxHp: number; area: Rect; respawn: number;
  state: 'idle' | 'chase' | 'return' | 'dead'; target: string | null; atkAt: number; until: number; gx: number; gz: number; moving: boolean; dmg: Map<string, number>; stuck: number; weak: { atkPct: number; defPct: number; slow: number; until: number } | null; stun: number; stunOk: number;
}
const LEASH = 20, STREAK_MAX = 5, STUN_REST = 6;
const angTo = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, bz - az);

export class GameSim {
  grid: Grid; rng: Rng; now = 0; players = new Map<string, PlayerEnt>(); mobs = new Map<string, Mob>(); events: GameEvent[] = []; private fields: Field[] = [];
  /** อนุญาตปุ่มทดสอบเปลี่ยนสายโดยไม่ต้องถึง Job Lv. */
  allowTestJob = true;
  /** คนที่ได้รับบัฟ/ฮีลแบบปาร์ตี้ และวิธีแบ่ง EXP — เฟส 3 เปลี่ยนให้รู้จักปาร์ตี้จริง */
  allies: (p: PlayerEnt) => PlayerEnt[] = p => [p];
  /** ปาร์ตี้ในระยะแชร์ (รวมตัวเอง) และกติกาแบ่ง — เซิร์ฟเวอร์กำหนด */
  partyOf: (p: PlayerEnt) => PlayerEnt[] = p => [p]; share = { exp: true, bonus: 0.1, loot: 'round' as 'round' | 'killer' }; private turn = 0;
  /** ตัวคูณเงินจากมอน (เซิร์ฟเวอร์ใช้ลดเมื่อฟาร์มเกินเพดานรายวัน) */
  coinScale: (p: PlayerEnt) => number = () => 1; onGain: (p: PlayerEnt, exp: number, coin: number) => void = () => {};
  /** วันของภารกิจ (เทสต์เปลี่ยนได้) */
  today: () => string = questDay;
  constructor(grid: Grid, rng: Rng = Math.random) {
    this.grid = grid; this.rng = rng; let n = 0;
    for (const s of WORLD.spawns) for (let i = 0; i < s.n; i++) {
      const p = this.spot(s.rect), def = MONSTERS[s.mob], id = 'm' + n++;
      this.mobs.set(id, { id, kind: s.mob, def, x: p.x, z: p.z, hx: p.x, hz: p.z, home: p, dir: rng() * 6.28, hp: def.hp, maxHp: def.hp, area: s.rect, respawn: s.respawn, state: 'idle', target: null, atkAt: 0, until: rng() * 4, gx: p.x, gz: p.z, moving: false, dmg: new Map(), stuck: 0, weak: null, stun: 0, stunOk: 0 });
    }
  }
  private spot(r: Rect) { for (let i = 0; i < 80; i++) { const x = r[0] + this.rng() * (r[2] - r[0]), z = r[1] + this.rng() * (r[3] - r[1]); if (this.grid.free(x, z, undefined, 0.6) && this.grid.connected(x, z, ...WORLD.spawn)) return { x, z }; } return this.grid.nearestFree((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, 30) ?? { x: r[0], z: r[1] }; }
  addPlayer(ch: Character): PlayerEnt {
    const q = this.grid.nearestFree(ch.x, ch.z) ?? { x: WORLD.spawn[0], z: WORLD.spawn[1] };
    const p: PlayerEnt = { id: ch.id, ch, d: derive(ch), x: q.x, z: q.z, dir: 0, mx: 0, mz: 0, moving: false, dead: ch.hp <= 0, target: null, atkAt: 0, cds: {}, fightAt: -99, regenAt: 0, useAt: 0, buffs: {}, droneAt: 0, moveAt: -1, streak: { id: '', n: 0 } };
    this.players.set(ch.id, p); this.refresh(p); syncQuests(ch, this.today()); return p;
  }
  removePlayer(id: string) { this.players.delete(id); this.fields = this.fields.filter(f => f.p.id !== id); for (const m of this.mobs.values()) { m.dmg.delete(id); if (m.target === id) this.goHome(m); } }
  refresh(p: PlayerEnt) { p.d = derive(p.ch, Object.keys(p.buffs).filter(k => p.buffs[k] > this.now).map(k => SKILLS[k].mods as Mods)); p.ch.hp = Math.min(p.ch.hp, p.d.maxHp); p.ch.sp = Math.min(p.ch.sp, p.d.maxSp); }
  input(id: string, mx: number, mz: number) { const p = this.players.get(id); if (!p) return; const l = Math.hypot(mx, mz), k = l > 1 ? 1 / l : 1; p.mx = mx * k; p.mz = mz * k; }

  // ---------- คำสั่งจากผู้เล่น ----------
  command(id: string, cmd: Cmd): Result {
    const p = this.players.get(id); if (!p) return { ok: false, err: 'no_player' };
    const c = p.ch, no = (err: string): Result => ({ ok: false, err });
    if (cmd.c === 'respawn') { if (!p.dead) return no('alive'); p.dead = false; [p.x, p.z] = WORLD.spawn; c.x = p.x; c.z = p.z; c.hp = Math.ceil(p.d.maxHp * 0.6); c.sp = Math.max(c.sp, p.d.maxSp * 0.4); p.buffs = {}; this.refresh(p); return { ok: true }; }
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
      case 'job': { if (cmd.test ? !this.allowTestJob : !this.nearNpc(p, 'class')) return no(cmd.test ? 'bad_input' : 'too_far'); const r = changeJob(c, cmd.cls, !!cmd.test); if (r.ok) { p.buffs = {}; p.cds = {}; this.fields = this.fields.filter(f => f.p !== p); this.refresh(p); } return r; }
      case 'bar': return setBar(c, cmd.slot, cmd.skill);
      case 'lock': { const it = c.inv.find(q => q.uid === cmd.uid) ?? Object.values(c.equip).find(q => q?.uid === cmd.uid); if (!it) return no('no_item'); if (it.lock) delete it.lock; else it.lock = true; return { ok: true }; }
      case 'deposit': return this.nearNpc(p, 'storage') ? moveItem(c.inv, c.storage, cmd.uid, cmd.qty, STORE_MAX) : no('too_far');
      case 'withdraw': return this.nearNpc(p, 'storage') ? moveItem(c.storage, c.inv, cmd.uid, cmd.qty, INV_MAX) : no('too_far');
      case 'refine': { if (!this.nearNpc(p, 'smith')) return no('too_far'); const r = refine(c, cmd.uid, !!cmd.protect, p.d.refine, this.rng); this.refresh(p); if (r.ok) this.quest(p, s => s.do === 'refine'); return r; }
      case 'fuse': { if (!this.nearNpc(p, 'fusion')) return no('too_far'); const r = fuse(c, cmd.recipe, cmd.uids, cmd.slot ?? null, cmd.keep ?? null, p.d.refine, this.rng); if (r.ok) this.quest(p, s => s.do === 'fuse'); return r; }
      case 'quest': {
        const job = c.jobLv, r = claimQuest(c, cmd.id, this.coinScale(p)); if (!r.ok) return r; this.onGain(p, r.exp as number, r.coin as number); if (c.jobLv > job) fillBar(c); if (r.up) this.levelled(p); else this.refresh(p); return r;
      }
      default: return no('bad_input');
    }
  }
  private quest(p: PlayerEnt, hit: (s: QuestStep) => boolean) { for (const q of bumpQuests(p.ch, hit)) this.events.push({ t: 'quest', id: p.id, q: q.id, done: q.done }); }
  private levelled(p: PlayerEnt) { this.refresh(p); p.ch.hp = p.d.maxHp; p.ch.sp = p.d.maxSp; syncQuests(p.ch, this.today()); this.events.push({ t: 'level', id: p.id, lv: p.ch.lv }); }
  nearNpc(p: PlayerEnt, id: string) { const n = WORLD.npcs.find(q => q.id === id)!; return Math.hypot(n.x - p.x, n.z - p.z) < 7; }
  private heal(p: PlayerEnt, n: number, k: 'hp' | 'sp') { const mx = k === 'hp' ? p.d.maxHp : p.d.maxSp, v = Math.round(Math.min(n, mx - p.ch[k])); p.ch[k] += v; if (v > 0) this.events.push({ t: 'heal', id: p.id, n: v, k }); }
  private hits(p: { x: number; z: number }, x: number, z: number, r: number) { return [...this.mobs.values()].filter(m => m.state !== 'dead' && Math.hypot(m.x - x, m.z - z) <= r + m.def.scale * 0.5 && this.sees(p, m)); }
  /** โจมตีไกลต้องไม่มีกำแพงคั่น */
  sees(p: { x: number; z: number }, m: { x: number; z: number }) { return Math.hypot(m.x - p.x, m.z - p.z) < 3 || this.grid.clearLine(p.x, p.z, m.x, m.z); }
  private castSkill(p: PlayerEnt, id: string): Result {
    const s = Object.hasOwn(SKILLS, id) ? SKILLS[id] : undefined, c = p.ch; if (!s || s.kind === 'passive' || s.kind === 'status' || !unlocked(c, id)) return { ok: false, err: 'no_skill' };
    if (this.now < (p.cds[id] ?? 0)) return { ok: false, err: 'cooldown' }; if (c.sp < s.sp) return { ok: false, err: 'no_sp' };
    let hits: Mob[] = [];
    if (s.target === 'enemy' || s.target === 'splash') { const m = p.target && this.mobs.get(p.target); if (!m || m.state === 'dead') return { ok: false, err: 'no_target' }; if (Math.hypot(m.x - p.x, m.z - p.z) > (s.range ?? 2.5) + m.def.scale * 0.5 || !this.sees(p, m)) return { ok: false, err: 'range' }; hits = s.target === 'enemy' ? [m] : [m, ...this.hits(p, m.x, m.z, s.radius ?? 3).filter(q => q !== m)]; }
    if (s.target === 'aoe') { hits = this.hits(p, p.x, p.z, s.radius ?? 3); if (!hits.length) return { ok: false, err: 'no_target' }; }
    c.sp -= s.sp; p.cds[id] = this.now + s.cd; this.events.push({ t: 'cast', id: p.id, skill: id, x: hits[0]?.x ?? p.x, z: hits[0]?.z ?? p.z });
    const team = s.target === 'party' ? this.allies(p).filter(q => !q.dead && Math.hypot(q.x - p.x, q.z - p.z) <= (s.radius ?? 10)) : [p];
    if (s.kind === 'heal') for (const q of team) this.heal(q, (q.d.maxHp * (s.pct ?? 0.2) + p.d.matk * 0.5 * (s.target === 'party' ? 1 : 0)) * (1 + p.d.healPct + (q.ch.hp < q.d.maxHp * 0.35 ? p.d.triage : 0)), 'hp');
    if (s.cleanse) for (const q of team) for (const k in q.buffs) if (SKILLS[k].kind === 'status') delete q.buffs[k];
    if (s.dur && s.mods) for (const q of team) { q.buffs[id] = this.now + s.dur!; this.refresh(q); }
    if (s.kind === 'field') this.fields.push({ p, skill: id, x: hits[0].x, z: hits[0].z, left: s.ticks!, next: this.now + 0.3 });
    if (s.foeR) hits = this.hits(p, p.x, p.z, s.foeR);
    for (const m of hits) {
      if (m.state === 'return') { if (s.mult) this.hurt(m, p, { n: 0, crit: false, miss: true }); continue; }
      if (s.debuff) m.weak = { atkPct: s.debuff.atkPct ?? 0, defPct: s.debuff.defPct ?? 0, slow: s.debuff.slow ?? 0, until: this.now + s.dur! };
      if (s.stun && this.now >= m.stunOk) { m.stun = this.now + s.stun * (m.def.boss ? 0.4 : 1); m.stunOk = m.stun + STUN_REST; }   // พักก่อนโดนซ้ำ กันล็อกมอนตลอดเวลา
      if (s.taunt) { m.state = 'chase'; m.target = p.id; }
      const far = (s.perM ?? 0) * Math.hypot(m.x - p.x, m.z - p.z), mult = (n: number) => n + far + (s.multMax ? this.rng() * (s.multMax - n) : 0);
      if (s.mult) for (let i = 0; i < (s.hits ?? 1) && m.hp > 0; i++) this.hurt(m, p, this.roll(p, m, mult(s.mult), (i % 2 ? s.stat2 : undefined) ?? s.stat ?? 'atk'));
    }
    return { ok: true };
  }
  private roll(p: PlayerEnt, m: Mob, mult: number, stat: 'atk' | 'matk') {
    if (p.d.streak) { if (p.streak.id !== m.id) p.streak = { id: m.id, n: 0 }; mult *= 1 + p.d.streak * p.streak.n; p.streak.n = Math.min(STREAK_MAX, p.streak.n + 1); }
    return playerHit(p.d, m.def, mult, stat, this.rng, m.weak && m.weak.until > this.now ? m.weak.defPct : 0);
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
    let top = by, best = 0; const exps = new Map<PlayerEnt, number>(); for (const [id, n] of m.dmg) { const q = this.players.get(id); if (!q || q.dead) continue; if (n > best) { best = n; top = q; } const team = this.share.exp ? this.partyOf(q).filter(a => !a.dead) : [q], each = m.def.exp * n / m.maxHp * (1 + this.share.bonus * (team.length - 1)) / team.length; for (const a of team) exps.set(a, (exps.get(a) ?? 0) + each); }
    const team = this.partyOf(top).filter(a => !a.dead), loot = rollLoot(m.kind, this.rng, top.d.dropRate, top.d.coinRate), owner = team.length > 1 && this.share.loot === 'round' ? team[this.turn++ % team.length] : top, cut = Math.floor(loot.coin / Math.max(1, team.length));
    const zone = 'zone:' + zoneAt(m.home.x, m.home.z).id; for (const [p, raw] of exps) {
      const exp = Math.max(1, Math.round(raw * levelFactor(p.ch.lv, m.def.lv))); let coin = team.includes(p) ? cut + (p === top ? loot.coin - cut * team.length : 0) : 0, items: Item[] = []; coin = Math.floor(coin * this.coinScale(p));
      if (p === owner) items = loot.items.map(it => ({ ...it })).filter(it => addItem(p.ch.inv, it) || (this.events.push({ t: 'note', id: p.id, key: 'bag_full' }), false)); p.ch.coin += coin; this.onGain(p, exp, coin);
      const job = p.ch.jobLv, up = addExp(p.ch, exp); if (p.ch.jobLv > job) { fillBar(p.ch); this.refresh(p); } this.events.push({ t: 'gain', id: p.id, exp, coin, items, from: m.kind });
      if (up) this.levelled(p); this.quest(p, s => s.kill === '*' || s.kill === m.kind || s.kill === zone);
    }
    m.dmg.clear(); for (const p of this.players.values()) if (p.target === m.id) p.target = null;
  }
  private goHome(m: Mob) { m.state = 'return'; m.target = null; m.dmg.clear(); m.hp = m.maxHp; m.stuck = 0; m.weak = null; m.stun = 0; }

  // ---------- เดินเวลา ----------
  tick(dt: number) {
    this.now += dt;
    for (const p of this.players.values()) this.tickPlayer(p, dt);
    this.fields = this.fields.filter(f => this.tickField(f)); for (const m of this.mobs.values()) this.tickMob(m, dt);
  }
  private tickField(f: Field) {
    if (f.p.dead) return false; if (this.now < f.next) return true; const s = SKILLS[f.skill]; f.next += 1; f.left--;
    for (const m of this.hits(f, f.x, f.z, s.radius!)) this.hurt(m, f.p, this.roll(f.p, m, s.tick!, s.stat ?? 'atk')); return f.left > 0;
  }
  /** เดินหนึ่งก้าว: ใช้สูตรเดียวกันทั้งเครื่องผู้เล่น (ทำนาย) และเซิร์ฟเวอร์ (ตัดสิน) */
  step(p: PlayerEnt, mx: number, mz: number, dt: number) { if (p.dead || (!mx && !mz)) return; if (this.grid.move(p, mx * p.d.speed * dt, mz * p.d.speed * dt)) p.moveAt = this.now + 0.12; p.dir = Math.atan2(mx, mz); p.ch.x = p.x; p.ch.z = p.z; }
  private tickPlayer(p: PlayerEnt, dt: number) {
    if (p.dead) { p.moving = false; return; }
    if (p.mx || p.mz) this.step(p, p.mx, p.mz, dt); p.moving = this.now <= p.moveAt;
    for (const k in p.buffs) if (p.buffs[k] <= this.now) { delete p.buffs[k]; this.refresh(p); }
    if (this.now >= p.regenAt) { p.regenAt = this.now + 1; const day = this.today(); if (p.ch.quest?.day !== day) syncQuests(p.ch, day); this.quest(p, s => { const l = s.visit && LANDMARKS[s.visit]; return !!l && Math.hypot(l.at[0] - p.x, l.at[1] - p.z) <= l.r; }); const calm = this.now - p.fightAt > 5, safe = zoneAt(p.x, p.z).safe; const k = safe ? 0.08 : calm ? 0.03 : 0.004; p.ch.hp = Math.min(p.d.maxHp, p.ch.hp + p.d.maxHp * k); p.ch.sp = Math.min(p.d.maxSp, p.ch.sp + p.d.maxSp * ((safe ? 0.1 : calm ? 0.04 : 0.015) + p.d.spRegen));
      let dot = 0; for (const k in p.buffs) dot += SKILLS[k].dot ?? 0; if (dot) { const n = Math.min(Math.ceil(p.d.maxHp * dot), Math.floor(p.ch.hp) - 1); if (n > 0) { p.ch.hp -= n; this.events.push({ t: 'dmg', on: 'p', id: p.id, by: '', n, crit: false, miss: false }); } } }   // สถานะผิดปกติไม่ทำให้ตาย
    const m = p.target && this.mobs.get(p.target); if (!m || m.state === 'dead') { p.target = null; return; }
    const drone = p.buffs.tech_drone > this.now ? SKILLS.tech_drone.drone! : 0, dist = Math.hypot(m.x - p.x, m.z - p.z) - m.def.scale * 0.5;
    if (drone && this.now >= p.droneAt && dist <= 10 && this.sees(p, m)) { p.droneAt = this.now + 0.9; this.events.push({ t: 'shot', id: p.id, to: m.id, drone: true }); this.hurt(m, p, this.roll(p, m, drone, 'atk')); if (m.hp <= 0) return; }
    if (dist > p.d.range || (this.now >= p.atkAt && !this.sees(p, m))) return;
    if (!p.moving) p.dir = angTo(p.x, p.z, m.x, m.z);
    if (this.now >= p.atkAt) { p.atkAt = this.now + 1 / p.d.aspd; this.events.push(p.d.range > 5 ? { t: 'shot', id: p.id, to: m.id } : { t: 'swing', id: p.id }); this.hurt(m, p, this.roll(p, m, 1, p.d.basic)); }
  }
  private tickMob(m: Mob, dt: number) {
    m.moving = false;
    if (m.state === 'dead') { if (this.now >= m.until) { const h = m.home, q = this.spot([h.x - 4, h.z - 4, h.x + 4, h.z + 4]); Object.assign(m, { x: q.x, z: q.z, hx: q.x, hz: q.z, gx: q.x, gz: q.z, hp: m.maxHp, state: 'idle', target: null, weak: null, stun: 0, stunOk: 0, until: this.now + 2, stuck: 0 }); m.dmg.clear(); } return; }
    const slow = m.weak && m.weak.until > this.now ? 1 - m.weak.slow : 1, go = (x: number, z: number, v: number) => { const sp = v * slow, d = Math.hypot(x - m.x, z - m.z); if (d < 0.15) return true; const s = Math.min(d, sp * dt), ox = m.x, oz = m.z; m.dir = angTo(m.x, m.z, x, z); m.moving = this.grid.move(m, (x - m.x) / d * s, (z - m.z) / d * s); m.stuck = Math.hypot(m.x - ox, m.z - oz) < s * 0.3 ? m.stuck + dt : 0; return false; };
    if (m.state === 'return') { if (go(m.hx, m.hz, m.def.speed * 2.2) || m.stuck > 2) { if (m.stuck > 2) { m.x = m.hx; m.z = m.hz; } m.state = 'idle'; m.stuck = 0; m.until = this.now + 1; } return; }
    if (m.stun > this.now) return;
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
      m.atkAt = this.now + (m.def.boss ? 1.4 : 1.7); p.fightAt = this.now; const h = monsterHit(m.def, p.d, this.rng, m.weak && m.weak.until > this.now ? m.weak.atkPct : 0);
      this.events.push({ t: 'dmg', on: 'p', id: p.id, by: m.id, n: h.n, crit: false, miss: h.miss }); p.ch.hp -= h.n;
      const a = m.def.ail; if (a && !h.miss && !p.d.ward && this.rng() < a.p) { p.buffs[a.id] = this.now + a.dur; this.refresh(p); }
      if (p.ch.hp <= 0) { p.ch.hp = 0; p.dead = true; p.target = null; p.mx = p.mz = 0; p.ch.exp = Math.max(0, p.ch.exp - Math.floor(expNeed(p.ch.lv) * 0.03)); this.events.push({ t: 'dead', id: p.id }); this.goHome(m); }
    }
  }
}
