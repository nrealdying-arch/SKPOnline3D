import type { PartyAct } from '../../../shared/protocol/messages.ts';
import type { Result } from '../../../src/game/types.ts';
export const PARTY_MAX = 5;
export interface Party { id: string; leader: string; members: string[]; at: number }
/** ปาร์ตี้อยู่ในหน่วยความจำ: คนที่หลุดยังอยู่ในปาร์ตี้ 5 นาที */
export class Parties {
  private of = new Map<string, Party>(); private invites = new Map<string, { from: string; at: number }>(); private n = 0;
  changed: (ids: string[]) => void = () => {}; invited: (to: string, party: string, from: string) => void = () => {}; isOnline: (id: string) => boolean = () => true;
  get(id: string) { return this.of.get(id); }
  act(me: string, act: PartyAct, find: (name: string) => string | undefined): Result {
    const p = this.of.get(me), no = (err: string): Result => ({ ok: false, err });
    switch (act.a) {
      case 'invite': {
        const to = find(act.name); if (!to || !this.isOnline(to)) return no('not_online'); if (to === me) return no('bad_input'); if (this.of.has(to)) return no('in_party'); if (p && p.leader !== me) return no('not_leader'); if (p && p.members.length >= PARTY_MAX) return no('party_full');
        const k = me + '>' + to, old = this.invites.get(k), now = Date.now(); if (old && now - old.at < 10_000) return no('chat_slow'); if (this.invites.size > 5000) for (const [q, v] of this.invites) if (now - v.at > 60_000) this.invites.delete(q); this.invites.set(k, { from: me, at: now }); this.invited(to, me, me); return { ok: true };
      }
      case 'accept': {
        const k = act.id + '>' + me, inv = this.invites.get(k); if (!inv || Date.now() - inv.at > 60_000) return no('invite_expired'); if (p) return no('in_party'); this.invites.delete(k); let q = this.of.get(act.id);
        if (!q) { if (!this.isOnline(act.id)) return no('not_online'); q = { id: 'pt' + ++this.n, leader: act.id, members: [act.id], at: Date.now() }; this.of.set(act.id, q); } if (q.leader !== act.id) return no('invite_expired'); if (q.members.length >= PARTY_MAX) return no('party_full'); q.members.push(me); this.of.set(me, q); this.changed(q.members); return { ok: true };
      }
      case 'decline': this.invites.delete(act.id + '>' + me); return { ok: true };
      case 'leave': if (!p) return no('no_party'); this.remove(p, me); return { ok: true };
      case 'kick': case 'lead': if (!p) return no('no_party'); if (p.leader !== me) return no('not_leader'); if (act.id === me || !p.members.includes(act.id)) return no('bad_input'); if (act.a === 'kick') this.remove(p, act.id); else { p.leader = act.id; this.changed(p.members); } return { ok: true };
    }
  }
  remove(p: Party, id: string) {
    const all = [...p.members]; p.members = p.members.filter(m => m !== id); this.of.delete(id); if (p.leader === id && p.members.length) p.leader = p.members.find(m => this.isOnline(m)) ?? p.members[0];
    if (p.members.length === 1) { this.of.delete(p.members[0]); p.members = []; } this.changed(all);
  }
  drop(id: string) { const p = this.of.get(id); if (p) this.remove(p, id); }
}
