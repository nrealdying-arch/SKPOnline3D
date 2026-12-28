import { ITEMS, SKILLS } from '../data/index.ts';
import type { Cmd, SkillDef } from '../types.ts';
import type { MobView, Session } from './session.ts';
/** บอทในตัว: ออกคำสั่งชุดเดียวกับผู้เล่น ในจังหวะปกติ (ตัดสินใจทุก 0.25 วิ) จึงผ่านคูลดาวน์เดียวกันเสมอ */
export interface BotStep { walk?: { x: number; z: number; range: number } | null; cmds: Cmd[] }
export class AutoBot {
  on = false; ax = 0; az = 0; private next = 0; private skip = new Map<string, number>(); private last = { id: '', hp: 0, at: 0 };
  start(x: number, z: number) { this.on = true; this.ax = x; this.az = z; this.next = 0; this.skip.clear(); this.last.id = ''; }
  stop() { this.on = false; }
  step(s: Session): BotStep | null {
    if (!this.on || s.now < this.next) return null; this.next = s.now + 0.25;
    const me = s.me, cfg = me.ch.bot, cmds: Cmd[] = [];
    if (me.dead) { this.stop(); return { walk: null, cmds }; }
    const pot = (k: 'heal' | 'sp') => me.ch.inv.filter(i => ITEMS[i.id].type === 'use' && ITEMS[i.id][k]).sort((a, b) => ITEMS[a.id][k]! - ITEMS[b.id][k]!)[0];
    const hp = me.ch.hp / me.d.maxHp * 100, sp = me.ch.sp / me.d.maxSp * 100;
    const drink = hp < cfg.hpPct ? pot('heal') : undefined, tea = !drink && sp < cfg.spPct ? pot('sp') : undefined;
    if (drink ?? tea) cmds.push({ c: 'use', uid: (drink ?? tea)!.uid });
    let t = s.mob(me.target); if (t && (t.dead || Math.hypot(t.x - this.ax, t.z - this.az) > cfg.radius + 10)) t = undefined;
    if (t) { if (this.last.id !== t.id || this.last.hp !== t.hp) this.last = { id: t.id, hp: t.hp, at: s.now }; else if (s.now - this.last.at > 9) { this.skip.set(t.id, s.now + 20); t = undefined; } }   // ตีไม่ถึง 9 วิ -> เปลี่ยนเป้า
    if (!t) { t = this.pick(s, cfg.radius); cmds.push({ c: 'target', id: t?.id ?? null }); }
    if (!t) return { walk: Math.hypot(me.x - this.ax, me.z - this.az) > 2 ? { x: this.ax, z: this.az, range: 1 } : null, cmds };
    const d = Math.hypot(t.x - me.x, t.z - me.z), ail = Object.keys(me.buffs).some(k => SKILLS[k].kind === 'status' && me.buffs[k] > s.now);
    const use = (id: string, k: SkillDef) => {   // เงื่อนไขมาจากข้อมูลสกิล สายใหม่จึงใช้ได้เองโดยไม่ต้องแก้บอท
      const foes = !k.foeR || d <= k.foeR; if (k.kind === 'heal') return (k.target === 'party' ? Math.min(hp, s.teamHp()) : hp) < Math.max(60, cfg.hpPct) || (!!k.cleanse && ail) || (!!k.mult && foes);
      if (k.kind === 'buff') return d < 14 && foes && (me.buffs[id] ?? 0) < s.now + 1; if (k.kind === 'debuff') return d <= k.range! && !((t.weak?.until ?? 0) > s.now); return d <= (k.target === 'aoe' ? k.radius! : k.range!);
    };
    for (const slot of cfg.order) { const id = me.ch.bar[slot], k = id ? SKILLS[id] : undefined; if (!id || !k || !cfg.useSkill[slot] || me.ch.sp < k.sp || s.now < (me.cds[id] ?? 0)) continue;
      if (use(id, k)) { cmds.push({ c: 'skill', slot }); break; } }
    return { walk: { x: t.x, z: t.z, range: s.grid.clearLine(me.x, me.z, t.x, t.z) ? me.d.range * 0.85 : 1.2 }, cmds };
  }
  private pick(s: Session, r: number): MobView | undefined {
    let best: MobView | undefined, bd = Infinity; for (const m of s.mobs()) { if (m.dead || (this.skip.get(m.id) ?? 0) > s.now || Math.hypot(m.x - this.ax, m.z - this.az) > r) continue; const d = Math.hypot(m.x - s.me.x, m.z - s.me.z); if (d < bd) { bd = d; best = m; } } return best;
  }
}
