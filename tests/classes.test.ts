import { describe, expect, it } from 'vitest';
import { CLASSES, ITEMS, MONSTERS, SKILLS, WORLD } from '../src/game/data/index.ts';
import { feeOf } from '../src/game/services/marketCore.ts';
import { fillBar } from '../src/game/systems/classSystem.ts';
import { makeGear, makeItem } from '../src/game/systems/inventory.ts';
import { GameSim } from '../src/game/systems/simulation.ts';
import { REFINE_CAP, derive } from '../src/game/systems/stats.ts';
import { migrate, newCharacter } from '../src/game/systems/storage.ts';
import type { GameEvent } from '../src/game/types.ts';
import { botRun, grid, rng } from './helpers.ts';
const NEW: Record<string, [string[], string]> = { gifted: [['gif_focus', 'gif_overclock'], 'gif_pattern'], sci_math: [['sci_vector', 'sci_matrix'], 'sci_axiom'], health_sci: [['hea_pulse', 'hea_antidote'], 'hea_triage'], ind_tech: [['ind_slam', 'ind_shield'], 'ind_calib'], m_ep: [['mep_dual', 'mep_call'], 'mep_edge'] };
/** ผู้เล่น Lv.40 ยืนข้างมอนหนึ่งตัวในสนาม */
const fight = (cls: string, kind = 'exam_paper', seed = 3) => {
  const sim = new GameSim(grid, rng(seed)), c = newCharacter(cls); Object.assign(c, { cls, lv: 40, jobLv: 20 }); Object.assign(c.stats, { str: 40, int: 40, dex: 30, vit: 30 }); fillBar(c);
  const m = [...sim.mobs.values()].find(q => q.kind === kind)!, at = grid.nearestFree(m.x + 2, m.z)!; c.x = at.x; c.z = at.z; const p = sim.addPlayer(c); c.hp = p.d.maxHp; c.sp = 999; m.hp = m.maxHp = 1e6; p.target = m.id;
  const cast = (id: string) => { c.sp = 999; delete p.cds[id]; return sim.command(c.id, { c: 'skill', slot: c.bar.indexOf(id) }) as any; }, run = (sec: number) => { for (let i = 0; i < sec * 20; i++) sim.tick(0.05); }; return { sim, c, p, m, cast, run };
};
describe('ข้อมูล 5 สายใหม่', () => {
  it('ครบ 9 สาย มี Active 2 Passive 1 ตามสเปก มีชื่อสองภาษา และมีอาวุธเฉพาะสายใช้', () => {
    expect(Object.keys(CLASSES).length).toBe(10); for (const [k, [act, pas]] of Object.entries(NEW)) { const own = Object.keys(SKILLS).filter(q => SKILLS[q].cls === k); expect(own.sort()).toEqual([...act, pas].sort()); expect(SKILLS[pas].kind).toBe('passive'); for (const q of [CLASSES[k], ...own.map(i => SKILLS[i])]) { expect(q.name.th && q.name.en && q.desc.th && q.desc.en).toBeTruthy(); } expect(Object.values(ITEMS).some(i => i.cls?.includes(k))).toBe(true); }
  });
  it('ไม่มีสายใหม่ไหนเพิ่มเงิน และโบนัสตีบวกรวมทุกแหล่งไม่เกินเพดาน', () => {
    for (const k in NEW) { const c = newCharacter('t'); c.cls = k; c.jobLv = 50; const d = derive(c, Object.values(SKILLS).filter(s => s.cls === k && s.kind !== 'passive').map(s => s.mods ?? {})); expect(d.coinRate, k).toBe(1); expect(d.refine).toBeLessThanOrEqual(0.02); }
    const c = newCharacter('t'); c.cls = 'ind_tech'; c.jobLv = 50; expect(derive(c).refine).toBeCloseTo(0.02); expect(derive(c, [{ refine: 5 }]).refine).toBe(REFINE_CAP); c.cls = 'merchant'; expect(derive(c, [SKILLS.mer_forge.mods!]).refine).toBeCloseTo(0.08);
    c.cls = 'm_ep'; const fee = feeOf(1000, 0.05 * (1 - derive(c).feeCut)); expect(fee).toBeLessThanOrEqual(41); expect(fee).toBeGreaterThanOrEqual(40);
  });
});
describe('เซฟเก่า', () => {
  it('ตัวละครสายเดิมไม่เปลี่ยน และเปลี่ยนเป็นสายใหม่แล้วของกับเงินอยู่ครบ', () => {
    for (const k of Object.keys(CLASSES)) { const c = newCharacter('เก่า'); Object.assign(c, { cls: k, jobLv: 10, coin: 4321 }); fillBar(c); c.inv.push(makeGear('uniform', 3, rng())); c.storage.push(makeItem('refine_stone', 7)); const j = JSON.parse(JSON.stringify(c)); expect(migrate(j)).toEqual(j); }
    for (const k in NEW) { const sim = new GameSim(grid, rng()), n = WORLD.npcs.find(q => q.id === 'class')!, c = migrate({ ...newCharacter('เก่า'), x: n.x, z: n.z + 1, jobLv: 10, coin: 4321 })!, items = JSON.stringify([c.inv, c.equip, c.storage]); sim.allowTestJob = false; sim.addPlayer(c);
      expect(sim.command(c.id, { c: 'job', cls: k, test: true }).ok).toBe(false); expect(sim.command(c.id, { c: 'job', cls: k }).ok).toBe(true); expect([c.cls, c.coin, c.bar[0], JSON.stringify([c.inv, c.equip, c.storage])]).toEqual([k, 4321, NEW[k][0][0], items]); expect(migrate(JSON.parse(JSON.stringify(c)))!.cls).toBe(k); }
  });
  it('เลือก "status" เป็นสายอาชีพ หรือร่ายสถานะผิดปกติเป็นสกิลไม่ได้', () => { const { sim, c } = fight('gifted'); expect(sim.command(c.id, { c: 'job', cls: 'status', test: true }).ok).toBe(false); expect(sim.command(c.id, { c: 'bar', slot: 2, skill: 'st_burn' }).ok).toBe(false); c.bar[2] = 'st_burn'; expect(sim.command(c.id, { c: 'skill', slot: 2 }).ok).toBe(false); });
});
describe('ผลของสกิล', () => {
  const dmg = (e: GameEvent[]) => e.flatMap(q => q.t === 'dmg' && q.on === 'm' && !q.miss ? [q.n] : []);
  it('คูลดาวน์และ SP ถูกตรวจทุกสกิล', () => { for (const k in NEW) for (const id of NEW[k][0]) { const { sim, c, p, cast } = fight(k); expect(cast(id).ok, id).toBe(true); const slot = c.bar.indexOf(id); c.sp = 999; expect(sim.command(c.id, { c: 'skill', slot })).toEqual({ ok: false, err: 'cooldown' }); p.cds = {}; c.sp = 1; expect(sim.command(c.id, { c: 'skill', slot })).toEqual({ ok: false, err: 'no_sp' }); } });
  it('gifted: ดาเมจแกว่งในช่วงที่บอก, ตีเป้าเดิมแรงขึ้น, สตันมอนแต่ล็อกตลอดไม่ได้', () => {
    const { sim, p, m, cast, run } = fight('gifted'); p.d.crit = 0; p.d.streak = 0; const n: number[] = []; for (let i = 0; i < 300; i++) { sim.events = []; cast('gif_focus'); n.push(...dmg(sim.events)); } expect(Math.max(...n) / Math.min(...n)).toBeGreaterThan(2); expect(Math.max(...n) / Math.min(...n)).toBeLessThan(3.8 / 1.5 * 1.23);
    p.d.streak = 0.03; for (let i = 0; i < 9; i++) cast('gif_focus'); expect(p.streak.n).toBe(5);
    expect(cast('gif_overclock').ok).toBe(true); expect(m.stun).toBeGreaterThan(sim.now); const hp = p.ch.hp, x = m.x; m.state = 'chase'; m.target = p.id; run(2.3); expect(m.x).toBe(x); expect(p.ch.hp).toBeGreaterThanOrEqual(hp); const till = m.stun; cast('gif_overclock'); expect(m.stun).toBe(till);
  });
  it('sci_math: ยิ่งไกลยิ่งแรง, สนามตีครบ 5 ครั้งแล้วหาย, INT เพิ่มพลังโจมตี', () => {
    const a = fight('sci_math'); a.p.d.crit = 0; const avg = (far: number) => { a.p.x = a.m.x + far; a.p.z = a.m.z; a.sim.sees = () => true; a.sim.events = []; for (let i = 0; i < 200; i++) a.cast('sci_vector'); const n = dmg(a.sim.events); return n.reduce((x, y) => x + y, 0) / n.length; }; const near = avg(1); expect(avg(9) / near).toBeCloseTo((2 + 0.72) / (2 + 0.08), 1);
    a.sim.events = []; a.cast('sci_matrix'); a.p.target = null; a.m.stun = 1e9; a.run(8); expect(a.sim.events.filter(e => e.t === 'dmg' && e.on === 'm' && e.id === a.m.id).length).toBe(5);
    const c = newCharacter('t'); c.cls = 'sci_math'; c.jobLv = 10; const b = derive(c).atk; c.stats.int += 10; expect(derive(c).atk - b).toBeCloseTo(9 * 1.04);
  });
  it('health_sci: ล้างสถานะ กันติดซ้ำ และฮีลคนเจ็บหนักแรงกว่า', () => {
    const { sim, p, m, cast, run } = fight('health_sci', 'lab_flask'); p.buffs.st_poison = sim.now + 50; sim.refresh(p); p.target = null; m.stun = 1e9; for (const q of sim.mobs.values()) q.stun = 1e9; p.ch.hp = 5; run(6); expect(p.ch.hp).toBeGreaterThanOrEqual(1); expect(p.dead).toBe(false);
    p.target = m.id; expect(cast('hea_antidote').ok).toBe(true); expect(p.buffs.st_poison).toBeUndefined(); expect(p.d.ward).toBe(true);
    p.d.flee = 0; m.def = { ...m.def, atk: 1, ail: { id: 'st_poison', p: 1, dur: 5 } }; m.stun = 0; m.state = 'chase'; m.target = p.id; run(5); expect(p.buffs.st_poison).toBeUndefined(); run(7); expect(p.buffs.st_poison).toBeGreaterThan(sim.now);
    const heal = (hp: number) => { p.ch.hp = hp; cast('hea_pulse'); return p.ch.hp - hp; }; const lo = heal(p.d.maxHp * 0.2), hi = heal(p.d.maxHp * 0.4); expect(lo / hi).toBeCloseTo(1.45 / 1.15, 1);
  });
  it('ind_tech: ดึงมอน ทำให้ช้า และลดดาเมจที่รับ', () => {
    const { sim, p, m, cast } = fight('ind_tech'); m.state = 'chase'; m.target = 'someone'; expect(cast('ind_slam').ok).toBe(true); expect(m.target).toBe(p.id); expect(m.weak!.slow).toBe(0.35); const g = p.d.guard; cast('ind_shield'); expect(p.d.guard).toBeCloseTo(g + 0.2); expect(derive(p.ch, [{ guard: 9 }]).guard).toBe(0.4); expect(sim.players.size).toBe(1);
  });
  it('m_ep: ยิงสองนัด และบัฟถึงเพื่อนในปาร์ตี้', () => { const { sim, p, cast } = fight('m_ep'); sim.events = []; cast('mep_dual'); expect(sim.events.filter(e => e.t === 'dmg' && e.on === 'm').length).toBe(2); const f = newCharacter('เพื่อน'); f.x = p.x; f.z = p.z; const q = sim.addPlayer(f); sim.allies = () => [p, q]; const a = q.d.atk; cast('mep_call'); expect(q.d.atk).toBeCloseTo(a * 1.12); });
});
it.each(Object.keys(NEW))('บอทใช้ Active ครบทั้งสองของ %s เอง และไม่โดนปฏิเสธเพราะคูลดาวน์', cls => {
  const c = newCharacter(cls); Object.assign(c, { cls, lv: 32, jobLv: 12 }); Object.assign(c.stats, { str: 40, int: 40, dex: 30, vit: 35 }); fillBar(c); c.equip.armor = makeGear('uniform', 3, rng(), []); c.inv = [makeItem('potion_l', 200), makeItem('sp_drink', 200)]; const s = WORLD.spawns.find(q => q.mob === 'lab_flask')!, used = new Map<string, number>(); let last: Record<string, number> = {}, now = 0;
  botRun(c, [(s.rect[0] + s.rect[2]) / 2, (s.rect[1] + s.rect[3]) / 2], 90, e => { if (e.t === 'cast') { used.set(e.skill, (used.get(e.skill) ?? 0) + 1); if (last[e.skill]) expect(now - last[e.skill]).toBeGreaterThanOrEqual(SKILLS[e.skill].cd - 0.1); last[e.skill] = now; } }, 4, sim => { now = sim.now; const p = [...sim.players.values()][0]; if (Math.floor(now) % 20 === 5 && p.ch.hp > p.d.maxHp * 0.55) p.ch.hp = p.d.maxHp * 0.5; });
  for (const id of NEW[cls][0]) expect(used.get(id) ?? 0, id).toBeGreaterThan(1); expect(MONSTERS.lab_flask.ail).toBeTruthy();
});
