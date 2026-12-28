import { randomBytes } from 'node:crypto';
import { NOTICE_MAX, clean, cleanName, isProfane, maskProfanity } from '../../../shared/protocol/chat.ts';
import type { GuildAct, GuildState, Rank } from '../../../shared/protocol/messages.ts';
import type { Result } from '../../../src/game/types.ts';
import type { Accounts } from '../accounts.ts';
import type { Db } from '../db.ts';
export const GUILD_COST = 5000, GUILD_LV = 10;
export const guildNeed = (lv: number) => Math.floor(4000 * lv ** 2.1);
export const guildLv = (exp: number) => { let lv = 1; while (lv < 20 && exp >= guildNeed(lv)) lv++; return lv; };
interface G { id: string; name: string; notice: string; exp: number; dirty: boolean; m: Map<string, { rank: Rank; name: string; lv: number }> }
export class Guilds {
  private all = new Map<string, G>(); private of = new Map<string, G>(); private invites = new Map<string, number>(); private db: Db; private acc: Accounts;
  changed: (ids: string[]) => void = () => {}; invited: (to: string, guild: string, from: string, name: string) => void = () => {}; isOnline: (id: string) => boolean = () => false; paid: (id: string) => void = () => {};
  constructor(db: Db, acc: Accounts) { this.db = db; this.acc = acc; for (const g of db.guilds()) this.all.set(g.id, { ...g, dirty: false, m: new Map() }); for (const m of db.members()) { const g = this.all.get(m.guild); if (g) { g.m.set(m.account, { rank: m.rank, name: m.name, lv: m.lv }); this.of.set(m.account, g); } } }
  nameOf(id: string) { return this.of.get(id)?.name ?? ''; }
  members(id: string) { return [...(this.of.get(id)?.m.keys() ?? [])]; }
  state(id: string): GuildState | null { const g = this.of.get(id); if (!g) return null; const lv = guildLv(g.exp), w = { leader: 0, officer: 1, member: 2 }; return { id: g.id, name: g.name, notice: g.notice, lv, exp: Math.floor(g.exp), need: guildNeed(lv), cap: this.cap(g), members: [...g.m].map(([k, m]) => ({ id: k, ...m, on: this.isOnline(k) })).sort((a, b) => w[a.rank] - w[b.rank] || +b.on - +a.on) }; }
  private cap(g: G) { return 20 + 5 * (guildLv(g.exp) - 1); }
  addExp(id: string, exp: number, lv: number) { const g = this.of.get(id); if (!g) return; const a = guildLv(g.exp); g.exp += exp * 0.02; g.dirty = true; g.m.get(id)!.lv = lv; if (guildLv(g.exp) > a) this.changed([...g.m.keys()]); }
  flush() { for (const g of this.all.values()) if (g.dirty) { g.dirty = false; this.db.saveGuild(g); } }
  act(me: string, act: GuildAct, find: (name: string) => string | undefined): Result {
    const g = this.of.get(me), my = g?.m.get(me)?.rank, no = (err: string): Result => ({ ok: false, err }), staff = my === 'leader' || my === 'officer';
    switch (act.a) {
      case 'create': {
        if (g) return no('in_guild'); const name = cleanName(act.name), a = this.acc.get(me)!; if ([...name].length < 2 || isProfane(name)) return no('bad_name'); if ([...this.all.values()].some(q => q.name.toLowerCase() === name.toLowerCase())) return no('name_taken'); if (a.ch.lv < GUILD_LV) return no('low_level'); if (a.ch.coin < GUILD_COST) return no('no_coin');
        const n: G = { id: randomBytes(8).toString('base64url'), name, notice: '', exp: 0, dirty: false, m: new Map([[me, { rank: 'leader', name: a.ch.name, lv: a.ch.lv }]]) }; a.ch.coin -= GUILD_COST;
        try { this.db.tx(() => { this.acc.save(a); this.db.createGuild(n); this.db.setMember(me, n.id, 'leader'); this.db.audit({ at: Date.now(), actor: me, action: 'GUILD_CREATE', price: GUILD_COST, detail: name }); }); } catch (e) { a.ch.coin += GUILD_COST; throw e; } this.all.set(n.id, n); this.of.set(me, n); this.paid(me); this.changed([me]); return { ok: true };
      }
      case 'invite': { if (!g) return no('no_guild'); if (!staff) return no('no_rank'); const to = find(act.name); if (!to || !this.isOnline(to)) return no('not_online'); if (this.of.has(to)) return no('in_guild'); if (g.m.size >= this.cap(g)) return no('guild_full'); const k = g.id + '>' + to, now = Date.now(); if (now - (this.invites.get(k) ?? 0) < 10_000) return no('chat_slow'); this.invites.set(k, now); this.invited(to, g.id, me, g.name); return { ok: true }; }
      case 'accept': { const k = act.id + '>' + me, q = this.all.get(act.id); if (!q || Date.now() - (this.invites.get(k) ?? 0) > 120_000) return no('invite_expired'); if (g) return no('in_guild'); if (q.m.size >= this.cap(q)) return no('guild_full'); const c = this.acc.get(me)!.ch; this.db.setMember(me, q.id, 'member'); this.invites.delete(k); q.m.set(me, { rank: 'member', name: c.name, lv: c.lv }); this.of.set(me, q); this.changed([...q.m.keys()]); return { ok: true }; }
      case 'decline': this.invites.delete(act.id + '>' + me); return { ok: true };
      case 'notice': { if (!g) return no('no_guild'); if (!staff) return no('no_rank'); g.notice = maskProfanity(clean(act.text, NOTICE_MAX)); this.db.saveGuild(g); this.changed([...g.m.keys()]); return { ok: true }; }
      case 'leave': { if (!g) return no('no_guild'); const ids = [...g.m.keys()]; if (my === 'leader' && g.m.size > 1) return no('leader_leave'); if (g.m.size === 1) { this.db.deleteGuild(g.id); this.all.delete(g.id); } else this.db.removeMember(me); g.m.delete(me); this.of.delete(me); this.changed(ids); return { ok: true }; }
      case 'kick': { if (!g) return no('no_guild'); const q = g.m.get(act.id); if (!q || act.id === me) return no('bad_input'); if (!(my === 'leader' || (my === 'officer' && q.rank === 'member'))) return no('no_rank'); const ids = [...g.m.keys()]; this.db.removeMember(act.id); g.m.delete(act.id); this.of.delete(act.id); this.changed(ids); return { ok: true }; }
      case 'rank': case 'lead': { if (!g) return no('no_guild'); const rank = act.a === 'rank' ? act.rank : 'leader', q = g.m.get(act.id); if (my !== 'leader') return no('no_rank'); if (!q || act.id === me) return no('bad_input'); this.db.tx(() => { if (act.a === 'lead') { this.db.setMember(me, g.id, 'officer'); this.db.setMember(act.id, g.id, 'leader'); } else this.db.setMember(act.id, g.id, rank); }); if (act.a === 'lead') { g.m.get(me)!.rank = 'officer'; q.rank = 'leader'; } else q.rank = rank; this.changed([...g.m.keys()]); return { ok: true }; }
    }
  }
}
