import type { IncomingMessage, Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { QUICK } from '../../shared/protocol/chat.ts';
import { MAX_MSG_BYTES, PROTOCOL_V, SNAP_MS, type ChannelInfo, type ClientMsg, type PartyState } from '../../shared/protocol/messages.ts';
import { parseClient } from '../../shared/protocol/validate.ts';
import type { Result } from '../../src/game/types.ts';
import type { Grid } from '../../src/game/world/collision.ts';
import { zoneAt } from '../../src/game/world/zones.ts';
import type { Accounts } from './accounts.ts';
import { Channel, Live } from './channel.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import type { MarketService } from './marketplace/marketService.ts';
import { line } from './social/chat.ts';
import { Guilds } from './social/guild.ts';
import { Parties } from './social/party.ts';
const TICK = 50, SHARE_RANGE = 40;
export class Gateway {
  live = new Map<string, Live>(); channels: Channel[]; parties = new Parties(); guilds: Guilds; private wss: WebSocketServer; private timers: NodeJS.Timeout[] = []; private banned = new Map<string, number>(); private guildDirty = new Set<string>(); private lastTick = performance.now(); private acc: Accounts; private db: Db; private cfg: Config; private market: MarketService; tickMs = 0;
  constructor(http: Server, grid: Grid, o: { acc: Accounts; db: Db; cfg: Config; market: MarketService; ipOf: (r: IncomingMessage) => string; originOk: (o?: string) => boolean }) {
    this.acc = o.acc; this.db = o.db; this.cfg = o.cfg; this.market = o.market; const cfg = o.cfg; this.guilds = new Guilds(o.db, o.acc);
    this.channels = Array.from({ length: cfg.channels }, (_, i) => new Channel(i + 1, grid));
    for (const c of this.channels) {
      const s = c.sim; s.allowTestJob = cfg.testJob; s.share.exp = cfg.expShare; s.share.loot = cfg.loot; c.guildOf = id => this.guilds.nameOf(id);
      s.partyOf = p => { const q = this.parties.get(p.id); return q ? q.members.map(id => s.players.get(id)).filter(a => !!a && Math.hypot(a.x - p.x, a.z - p.z) < SHARE_RANGE) as typeof p[] : [p]; }; s.allies = s.partyOf;
      s.coinScale = p => { const a = this.live.get(p.id)?.acc; if (!a) return 1; this.acc.roll(a); return a.dayCoin >= cfg.dailyCoin ? 0.2 : 1; };
      s.onGain = (p, exp, coin) => { const a = this.live.get(p.id)?.acc; if (!a) return; const was = a.dayCoin; a.dayCoin += coin; this.live.get(p.id)!.farmed += coin; if (was < cfg.dailyCoin && a.dayCoin >= cfg.dailyCoin) this.live.get(p.id)!.send({ t: 'chat', l: line('system', 'sys_daily') }); this.guilds.addExp(p.id, exp, p.ch.lv); };
    }
    this.acc.onReplaced = (id, why) => { const l = this.live.get(id); if (l?.ws) this.kick(l.ws, why); };
    this.market.onMode = mode => { for (const l of this.live.values()) l.send({ t: 'market', mode }); };
    this.market.onChanged = id => { const l = this.live.get(id); if (l) { l.dirty = true; l.flush(); } };
    this.market.onSold = l => this.live.get(l.sellerId)?.send({ t: 'chat', l: line('system', 'sys_sold') });
    this.parties.isOnline = this.guilds.isOnline = id => this.live.has(id); this.guilds.paid = id => this.market.onChanged(id);
    this.parties.changed = ids => { for (const id of ids) this.live.get(id)?.send({ t: 'party', p: this.partyState(id) }); };
    this.parties.invited = (to, party, from) => this.live.get(to)?.send({ t: 'invite', kind: 'party', id: party, from: this.live.get(from)!.acc.ch.name, name: '' });
    this.guilds.changed = ids => { for (const id of ids) this.guildDirty.add(id); }; this.guilds.invited = (to, g, from, name) => this.live.get(to)?.send({ t: 'invite', kind: 'guild', id: g, from: this.live.get(from)!.acc.ch.name, name });
    this.wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MSG_BYTES, perMessageDeflate: false, verifyClient: (i: { origin: string }) => o.originOk(i.origin) });
    this.wss.on('connection', (ws, req) => this.open(ws, o.ipOf(req)));
    const every = (ms: number, f: () => void) => { this.timers.push(setInterval(() => { try { f(); } catch (e) { console.error('loop', e); } }, ms)); };
    every(TICK, () => this.tick()); every(SNAP_MS, () => { for (const c of this.channels) c.snapshot(); }); every(500, () => this.social()); every(10_000, () => { this.acc.saveLive(); this.guilds.flush(); }); every(600_000, () => { for (const l of this.live.values()) this.farm(l); }); every(30_000, () => { this.acc.evict(); for (const [k, t] of this.banned) if (t < Date.now()) this.banned.delete(k); for (const w of this.wss.clients) { const q = w as WebSocket & { up?: boolean }; if (q.up === false) w.terminate(); else { q.up = false; w.ping(); } } });
  }
  info(): ChannelInfo[] { return this.channels.map(c => ({ id: c.id, n: c.live.size, max: this.cfg.perChannel })); }
  private kick(ws: WebSocket, why: string) { try { ws.send(JSON.stringify({ t: 'kick', why })); } catch { /* ปิดไปแล้ว */ } ws.close(4001, why); }
  private open(ws: WebSocket, ip: string) {
    let me: Live | null = null; const late = setTimeout(() => ws.close(4002, 'hello'), 5000); (ws as WebSocket & { up?: boolean }).up = true; ws.on('pong', () => { (ws as WebSocket & { up?: boolean }).up = true; }); ws.on('error', () => {});
    ws.on('message', (data, bin) => {
      try {   // ข้อความเสียของคนเดียวต้องไม่ล้มห้องของคนอื่น
        if (me && me.ws !== ws) return; const now = Date.now(); if (me && !me.bucket.take(now)) { if (++me.flooded > 200) { me.flooded = 0; this.strike(me, 5, 'FLOOD'); } return; }
        const m = bin ? null : parseClient(String(data)); if (!m) { if (!me) ws.close(4003, 'schema'); else this.strike(me, 1, 'SCHEMA'); return; }
        if (!me) { if (m.t !== 'hello') return ws.close(4002, 'hello'); clearTimeout(late); me = this.hello(ws, ip, m.v, m.token); return; } if (m.t !== 'hello') this.handle(me, m, now);
      } catch (e) { console.error('message', e); if (me && me.ws === ws && 'n' in (safe(data) ?? {})) me.send({ t: 'res', n: Number(safe(data)!.n), r: { ok: false, err: 'server' } }); }
    });
    ws.on('close', () => { clearTimeout(late); if (me && me.ws === ws) { me.ws = null; me.goneAt = Date.now(); me.p.mx = me.p.mz = 0; this.acc.save(me.acc); } });
  }
  private hello(ws: WebSocket, ip: string, v: number, token: string): Live | null {
    if (v !== PROTOCOL_V) { this.kick(ws, 'version'); return null; } const s = this.acc.session(token); if (!s) { this.kick(ws, 'auth'); return null; } if ((this.banned.get(s.user) ?? 0) > Date.now()) { this.kick(ws, 'cheat'); return null; }
    this.acc.touch(s); let l = this.live.get(s.account);
    if (l) { const old = l.ws; l.ws = ws; l.session = s; l.ip = ip; l.ack = 0; l.forget(); if (old && old !== ws) this.kick(old, 'other_session'); }   // ต่อกลับ: ใช้ตัวละครเดิมในโลก ไม่สร้างใหม่
    else { const acc = this.acc.get(s.account)!; const c = this.room(acc.channel); if (!c) { this.kick(ws, 'full'); return null; } l = new Live(ws, acc, s, ip); acc.live = true; c.add(l); this.live.set(l.id, l); this.guilds.changed(this.guilds.members(l.id)); }
    l.markSent(); l.send({ t: 'welcome', id: l.id, ch: { ...l.acc.ch, x: l.p.x, z: l.p.z }, at: l.ch.sim.now, channel: l.ch.id, channels: this.info(), testJob: this.cfg.testJob, market: this.market.mode }); l.send({ t: 'party', p: this.partyState(l.id) }); l.send({ t: 'guild', g: this.guilds.state(l.id) }); return l;
  }
  /** ลบตัวละครได้เมื่อไม่อยู่ในโลก ไม่มีของหรือเงินค้างในตลาด และไม่ทิ้งกิลด์ไว้โดยไม่มีหัวหน้า */
  removable(id: string): string | null { if (this.live.has(id)) return 'in_game'; if (this.market.mine(id).length) return 'has_listings'; const g = this.guilds.state(id); return g && g.members.length > 1 && g.members.find(m => m.id === id)?.rank === 'leader' ? 'leader_leave' : null; }
  removed(id: string) { this.guilds.act(id, { a: 'leave' }, () => undefined); }
  private room(want: number) { const ok = (c?: Channel) => c && c.live.size < this.cfg.perChannel ? c : undefined; return ok(this.channels[want - 1]) ?? [...this.channels].sort((a, b) => a.live.size - b.live.size).find(c => ok(c)); }
  strike(l: Live, k: number, kind: string) { const out = l.strikes.add(k, Date.now()); if (kind !== 'SCHEMA' || out) this.db.audit({ at: Date.now(), actor: l.id, action: out ? 'KICK' : 'STRIKE', ip: l.ip, session: l.session.key.slice(0, 12), flag: kind }); if (out) { this.banned.set(l.session.user, Date.now() + 5 * 60_000); if (l.ws) this.kick(l.ws, 'cheat'); } }
  private handle(l: Live, m: ClientMsg, now: number) {
    const res = (n: number, r: Result) => { l.dirty = true; l.flush(); l.send({ t: 'res', n, r }); };
    switch (m.t) {
      case 'mv': l.ch.move(l, m.s, m.m, now); if (l.budget.suspicious(now)) this.strike(l, 4, 'SPEED'); return;
      case 'cmd': { const coin = l.acc.ch.coin, r = l.ch.sim.command(l.id, m.c), moved = l.acc.ch.coin - coin; if (r.ok && m.c.c === 'respawn') l.tp++; if (m.c.c === 'target' || m.c.c === 'skill') return l.send({ t: 'res', n: m.n, r }); if (m.c.c === 'quest') l.farmed -= moved;   // onGain นับไปแล้ว ลงเป็นรายการของตัวเองแทน
        if (r.ok && (moved || m.c.c === 'refine' || m.c.c === 'fuse' || m.c.c === 'quest')) this.db.tx(() => { this.acc.save(l.acc); this.db.audit({ at: now, actor: l.id, action: (m.c.c === 'buy' || m.c.c === 'sell' ? 'NPC_' : '') + m.c.c.toUpperCase(), itemUid: 'uid' in m.c ? m.c.uid : undefined, price: moved, ip: l.ip, session: l.session.key.slice(0, 12), detail: m.c.c === 'refine' || m.c.c === 'fuse' ? String(r.outcome) + (r.sure ? ' pity' : '') + (m.c.c === 'fuse' ? ` ${m.c.recipe} ${m.c.uids.join(',')}` : '') : 'id' in m.c ? String(m.c.id) : undefined }); }); return res(m.n, r); }
      case 'ch': {
        const to = this.channels[m.to - 1]; if (!to || to === l.ch) return res(m.n, { ok: false, err: 'bad_input' }); if (to.live.size >= this.cfg.perChannel) return res(m.n, { ok: false, err: 'channel_full' }); if (l.p.dead) return res(m.n, { ok: false, err: 'dead' }); if (l.p.fightAt > l.ch.sim.now - 5) return res(m.n, { ok: false, err: 'in_fight' });
        l.ch.remove(l); to.add(l); l.tp++; this.acc.save(l.acc); l.send({ t: 'moved', channel: to.id, channels: this.info(), at: to.sim.now }); return res(m.n, { ok: true });   // ย้ายในจังหวะเดียว: ไม่มีช่วงที่อยู่สองห้องหรือไม่อยู่ห้องไหน
      }
      case 'emote': { if (!l.chat.emote(now)) return l.send({ t: 'chat', l: line('system', 'chat_slow') }); const out = { t: 'emote' as const, id: l.id, e: m.e }; for (const q of l.ch.live.values()) if (q === l || q.seen.has(l.id)) q.send(out); return; }
      case 'quick': case 'chat': {
        const quick = m.t === 'quick' ? m.q : undefined, g = l.chat.check(m.to, m.t === 'quick' ? QUICK[m.q][0] : m.m, now); if (!g.ok) return l.send({ t: 'chat', l: line('system', g.err) }); const out = { t: 'chat' as const, l: line(m.to, g.m, { id: l.id, name: l.acc.ch.name }, quick) }, z = zoneAt(l.p.x, l.p.z).id;
        const to = m.to === 'global' ? [...this.live.values()] : m.to === 'zone' ? [...l.ch.live.values()].filter(q => zoneAt(q.p.x, q.p.z).id === z) : (m.to === 'party' ? this.parties.get(l.id)?.members ?? [] : this.guilds.members(l.id)).map(id => this.live.get(id)); if (!to.length) return l.send({ t: 'chat', l: line('system', m.to === 'party' ? 'no_party' : 'no_guild') }); for (const q of to) q?.send(out); return;
      }
      case 'party': return res(m.n, this.parties.act(l.id, m.act, n => this.byName(n))); case 'guild': return res(m.n, this.guilds.act(l.id, m.act, n => this.byName(n)));
      case 'ping': return l.send({ t: 'pong', c: m.c, at: l.ch.sim.now });
    }
  }
  private byName(n: string) { const k = n.trim().toLowerCase(); for (const l of this.live.values()) if (l.acc.ch.name.toLowerCase() === k) return l.id; return undefined; }
  private partyState(id: string): PartyState | null { const p = this.parties.get(id); if (!p) return null; return { id: p.id, leader: p.leader, share: { exp: this.cfg.expShare, loot: this.cfg.loot }, members: p.members.map(k => { const l = this.live.get(k), c = l?.acc.ch ?? this.acc.get(k)!.ch; return { id: k, name: c.name, cls: c.cls, lv: c.lv, hp: Math.round(c.hp), maxHp: l?.p.d.maxHp ?? 1, sp: Math.round(c.sp), maxSp: l?.p.d.maxSp ?? 1, x: Math.round(c.x * 10) / 10, z: Math.round(c.z * 10) / 10, ch: l?.ch.id ?? 0, on: !!l?.ws }; }) }; }
  private tick() {
    const t = performance.now(), dt = Math.min(0.25, (t - this.lastTick) / 1000); this.lastTick = t; for (const c of this.channels) c.tick(dt); this.tickMs = this.tickMs * 0.95 + (performance.now() - t) * 0.05;
    const now = Date.now(); for (const l of this.live.values()) if (!l.ws && now - l.goneAt > this.cfg.graceMs) this.leave(l);
  }
  private farm(l: Live) { if (l.farmed > 0) this.db.audit({ at: Date.now(), actor: l.id, action: 'FARM', price: Math.round(l.farmed), ip: l.ip, session: l.session.key.slice(0, 12) }); l.farmed = 0; }
  private leave(l: Live) { this.farm(l); this.acc.save(l.acc); l.ch.remove(l); this.live.delete(l.id); l.acc.live = false; l.acc.used = Date.now(); this.parties.drop(l.id); this.guilds.changed(this.guilds.members(l.id)); }
  private social() { for (const l of this.live.values()) if (l.ws && this.parties.get(l.id)) l.send({ t: 'party', p: this.partyState(l.id) }); for (const id of this.guildDirty) this.live.get(id)?.send({ t: 'guild', g: this.guilds.state(id) }); this.guildDirty.clear(); }
  async close() { this.timers.forEach(clearInterval); for (const l of [...this.live.values()]) { if (l.ws) this.kick(l.ws, 'restart'); this.leave(l); } this.guilds.flush(); for (const w of this.wss.clients) w.terminate(); await new Promise<void>(r => this.wss.close(() => r())); }
}
const safe = (d: unknown): Record<string, unknown> | null => { try { const v = JSON.parse(String(d)); return v && typeof v === 'object' ? v : null; } catch { return null; } };
