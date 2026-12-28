import { describe, expect, it } from 'vitest';
import { ITEMS, REFINE, SKILLS, WORLD } from '../src/game/data/index.ts';
import { LocalMarketplace, feeOf } from '../src/game/services/marketplaceService.ts';
import { JOB_REQ } from '../src/game/systems/classSystem.ts';
import { fairValue, makeGear, makeItem } from '../src/game/systems/inventory.ts';
import { refineInfo } from '../src/game/systems/refineSystem.ts';
import { GameSim } from '../src/game/systems/simulation.ts';
import { derive } from '../src/game/systems/stats.ts';
import { migrate, newCharacter } from '../src/game/systems/storage.ts';
import type { Character } from '../src/game/types.ts';
import { grid, rng } from './helpers.ts';
const setup = (npc: string, r = rng(5)) => { const sim = new GameSim(grid, r), c = newCharacter('t'), n = WORLD.npcs.find(q => q.id === npc)!; c.x = n.x; c.z = n.z + 1; c.lv = 40; c.coin = 1e6; const p = sim.addPlayer(c); return { sim, c, p, go: (x: any) => sim.command(c.id, x) as any }; };
const count = (c: Character, id: string) => c.inv.filter(i => i.id === id).reduce((n, i) => n + i.qty, 0);
describe('ย้ายเซฟเฟส 1', () => {
  it('ของ เงิน ระดับอัปเกรด และสเตตัสอยู่ครบ', () => {
    const v1 = { v: 1, id: 'a', name: 'เก่า', cls: 'novice', lv: 9, exp: 5, jobLv: 7, jobExp: 1, pts: 2, stats: { str: 9, agi: 3, vit: 3, dex: 3, int: 3, luk: 3 }, hp: 100, sp: 50, coin: 777, inv: [{ uid: 'p', id: 'potion_s', qty: 4 }, { uid: 'q', id: 'pe_shirt', qty: 1 }], equip: { weapon: { uid: 'w', id: 'wood_ruler', qty: 1, up: 3 } }, bar: ['pen_strike', 'book_spin', 'water_break'], x: 1, z: 2, bot: { radius: 18, hpPct: 45, spPct: 20, order: [0, 1, 2], useSkill: [true, true, true] } };
    const c = migrate(v1)!; expect(c.v).toBe(2); expect(c.coin).toBe(777); expect(c.stats.str).toBe(9); expect(c.equip.weapon).toEqual({ uid: 'w', id: 'wood_ruler', qty: 1, tier: 1, refine: 3, opts: [] }); expect(c.inv[1].tier).toBe(1); expect(c.storage).toEqual([]); expect(derive(c).atk).toBeGreaterThan(0); expect(migrate(c)).toEqual(c);
  });
});
describe('สายอาชีพ', () => {
  it('เปลี่ยนสายจริงต้องถึง Job Lv. และอยู่ใกล้ครู ส่วนปุ่มทดสอบปิดได้', () => {
    const { c, go, sim } = setup('class'); expect(go({ c: 'job', cls: 'tech' }).err).toBe('job_level'); c.jobLv = JOB_REQ; expect(go({ c: 'job', cls: 'constructor' }).ok).toBe(false); expect(go({ c: 'job', cls: 'tech' }).ok).toBe(true); expect(c.bar[0]).toBe('tech_beam'); expect(go({ c: 'job', cls: 'athlete' }).err).toBe('job_done');
    sim.allowTestJob = false; expect(go({ c: 'job', cls: 'athlete', test: true }).ok).toBe(false); sim.allowTestJob = true; for (const k of ['athlete', 'scholar', 'merchant', 'novice', 'tech']) expect(go({ c: 'job', cls: k, test: true }).ok).toBe(true);
  });
  it('ใช้สกิลข้ามสายหรือสกิลที่ยังไม่ปลดไม่ได้ และอาวุธเฉพาะสายหลุดเมื่อเปลี่ยนสาย', () => {
    const { c, go } = setup('class'); go({ c: 'job', cls: 'tech', test: true }); expect(go({ c: 'bar', slot: 1, skill: 'tech_clock' }).ok).toBe(false); expect(go({ c: 'bar', slot: 1, skill: 'mer_pan' }).ok).toBe(false); const g = makeGear('laser_pointer', 1, rng()); c.inv.push(g); expect(go({ c: 'equip', uid: g.uid }).ok).toBe(true); go({ c: 'job', cls: 'merchant', test: true }); expect(c.equip.weapon).toBeUndefined(); expect(go({ c: 'equip', uid: g.uid }).err).toBe('wrong_class');
  });
  it('บัฟเพิ่มค่าจริงแล้วหมดเวลา', () => { const { c, go, p, sim } = setup('class'); c.jobLv = 20; go({ c: 'job', cls: 'tech', test: true }); go({ c: 'bar', slot: 0, skill: 'tech_clock' }); const a = p.d.atk; c.sp = 999; sim.refresh(p); expect(go({ c: 'skill', slot: 0 }).ok).toBe(true); expect(p.d.atk).toBeGreaterThan(a * 1.15); for (let i = 0; i < 42; i++) sim.tick(0.5); expect(p.d.atk).toBeCloseTo(a); });
});
describe('ตีบวก', () => {
  it('อัตราสำเร็จ/ลดระดับ/แตก ที่สุ่มจริงตรงกับตัวเลขที่โชว์', () => {
    const { c, go } = setup('smith', rng(11)); const N = 4000, r = 8, g = makeGear('steel_pen', 1, rng()); const want = refineInfo({ ...g, refine: r }, 0), got: Record<string, number> = {}; c.inv = [{ ...makeItem('refine_stone'), qty: 9e9 }]; c.coin = 9e12;
    for (let i = 0; i < N; i++) { const it = { ...g, uid: 'g', refine: r }; c.inv[1] = it; const o = go({ c: 'refine', uid: 'g', protect: false }); got[o.outcome] = (got[o.outcome] ?? 0) + 1; if (o.outcome === 'break') expect(c.inv.length).toBe(1); else expect(c.inv[1].refine).toBe({ success: 9, keep: 8, down: 7 }[o.outcome as string]); c.inv.length = 1; }
    expect(got.success / N).toBeCloseTo(want.rate, 1); expect(got.down / N).toBeCloseTo(want.down, 1); expect(got.break / N).toBeCloseTo(want.brk, 1);
  });
  it('ใบประกันกันแตกและลดระดับ ใช้เฉพาะเมื่อช่วยได้ และของที่สวมอยู่แตกแล้วหายจากตัว', () => {
    const { c, go } = setup('smith', () => 0.999 * 0 + 0.3); const g = makeGear('steel_pen', 1, rng()); g.refine = 9; c.inv = [g, makeItem('refine_stone', 100), makeItem('protect_ticket', 1)];
    const a = go({ c: 'refine', uid: g.uid, protect: true }); expect(a).toMatchObject({ outcome: 'keep', saved: true }); expect(g.refine).toBe(9); expect(count(c, 'protect_ticket')).toBe(0); expect(go({ c: 'refine', uid: g.uid, protect: true }).err).toBe('no_ticket');
    go({ c: 'equip', uid: g.uid }); expect(go({ c: 'refine', uid: g.uid, protect: false }).outcome).toBe('break'); expect(c.equip.weapon).toBeUndefined();
  });
  it('ผลบวกเข้าดาเมจ/ป้องกันจริง และ +1 ถึง +4 ไม่มีความเสี่ยง', () => { const c = newCharacter('t'); c.equip.weapon = makeGear('steel_pen', 3, rng(), []); c.equip.armor = makeGear('uniform', 3, rng(), []); const a = derive(c); c.equip.weapon.refine = 10; c.equip.armor.refine = 10; const b = derive(c); expect(b.atk).toBeGreaterThan(a.atk + 20); expect(b.def).toBeGreaterThan(a.def + 15); REFINE.levels.slice(0, 4).forEach(l => expect(l.down ?? l.break).toBeUndefined()); expect(REFINE.levels[4].down).toBeGreaterThan(0); });
});
describe('หลอมไอเทม', () => {
  it('Tier-up: ของสวม/ล็อก/คนละ Tier/ซ้ำชิ้น ใช้ไม่ได้ สำเร็จแล้วหาย 3 ได้ 1', () => {
    const { c, go } = setup('fusion'); const g = [1, 1, 1, 2].map((t, i) => makeGear('pe_shirt', t, rng(i + 1))); c.inv = [...g]; const F = (u: string[], x = {}) => go({ c: 'fuse', recipe: 'tierup', uids: u, ...x }), id = g.map(q => q.uid);
    expect(F([id[0], id[1], id[3]]).err).toBe('same_tier'); expect(F([id[0], id[0], id[1]]).err).toBe('no_item'); expect(F([id[0], id[1], c.equip.weapon!.uid]).err).toBe('equipped'); go({ c: 'lock', uid: id[0] }); expect(F(id.slice(0, 3)).err).toBe('locked'); go({ c: 'lock', uid: id[0] });
    const o = F(id.slice(0, 3), { slot: 'hat' }); expect(o.outcome).toBe('success'); expect(o.item.tier).toBe(2); expect(ITEMS[o.item.id].slot).toBe('hat'); expect(c.inv.length).toBe(2);
  });
  it('รีโรลเก็บออปชันที่ล็อกไว้ และคราฟต์หักวัตถุดิบพอดี', () => { const { c, go } = setup('fusion'); const a = makeGear('pe_shirt', 3, rng(), [{ k: 'str', v: 6 }, { k: 'hp', v: 50 }]), b = makeGear('uniform', 3, rng()); c.inv = [a, b, makeItem('refine_stone', 2), makeItem('ink_drop', 5), makeItem('paper_scrap', 4)]; expect(go({ c: 'fuse', recipe: 'reroll', uids: [a.uid, b.uid], keep: 0 }).ok).toBe(true); expect(a.opts![0]).toEqual({ k: 'str', v: 6 }); expect(c.inv.includes(b)).toBe(false); expect(go({ c: 'fuse', recipe: 'stone', uids: [] }).ok).toBe(true); expect(count(c, 'refine_stone')).toBe(1); expect(count(c, 'ink_drop')).toBe(0); expect(go({ c: 'fuse', recipe: 'stone', uids: [] }).err).toBe('no_mats'); });
});
describe('คลังเก็บของ', () => { it('ฝากถอนครบจำนวน ไม่เพิ่มไม่หาย', () => { const { c, go } = setup('storage'); const u = c.inv[0].uid; expect(go({ c: 'deposit', uid: u, qty: 99 }).ok).toBe(false); expect(go({ c: 'deposit', uid: u, qty: 4 }).ok).toBe(true); expect([c.inv[0].qty, c.storage[0].qty]).toEqual([6, 4]); expect(go({ c: 'withdraw', uid: c.storage[0].uid, qty: 4 }).ok).toBe(true); expect([c.inv[0].qty, c.storage.length]).toEqual([10, 0]); }); });
describe('ตลาดจำลอง', () => {
  const mk = () => { const c = newCharacter('t'); c.coin = 1e7; let now = 1e12, saves = 0; const m = new Map<string, string>(), kv = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; const open = () => new LocalMarketplace(c, () => derive(c).feeCut, () => saves++, { rng: rng(9), now: () => now, kv }); return { c, mk: open(), open, later: (min: number) => { now += min * 60000; } }; };
  it('ซื้อแล้วหักเงินครั้งเดียวแม้ส่ง key ซ้ำ และซื้อรายการเดิมอีกไม่ได้', async () => { const { c, mk: s } = mk(), l = (await s.search({ type: 'weapon' })).rows[0], n = c.inv.length; expect((await s.buy(l.id, 'k1')).ok).toBe(true); expect((await s.buy(l.id, 'k1')).ok).toBe(true); expect(c.coin).toBe(1e7 - l.price); expect(c.inv.length).toBe(n + 1); expect(await s.buy(l.id, 'k2')).toMatchObject({ err: 'already_sold' }); });
  it('ลงขาย → ขายออก → รับเงินหลังหักค่าธรรมเนียม และสาย Merchant จ่ายน้อยกว่า', async () => {
    const { c, mk: s, open, later } = mk(); const g = makeGear('steel_pen', 2, rng(), []); c.inv.push(g); expect((await s.sell(c.equip.weapon!.uid, 1, 10, 'e')) as any).toMatchObject({ err: 'equipped' }); for (const bad of [0, -5, 1.5, NaN, 1e12]) expect((await s.sell(g.uid, 1, bad, 'b' + bad)).ok).toBe(false);
    expect((await s.sell(g.uid, 1, 300, 's')).ok).toBe(true); expect(c.inv.includes(g)).toBe(false); later(120); const again = open(); expect((await again.mine())[0].status).toBe('SOLD'); const r: any = await again.claim('c'); expect(r.coin).toBe(300 - feeOf(300, 0.05)); expect(c.coin).toBe(1e7 + r.coin); expect((await again.claim('c2')).ok).toBe(false); const f = again.feeRate(); c.cls = 'merchant'; c.jobLv = 10; expect(again.feeRate()).toBeLessThan(f * 0.5);
  });
  it('ยกเลิกแล้วได้ของคืนชิ้นเดิม กรองและเรียงถูกต้อง', async () => { const { c, mk: s } = mk(), u = c.inv[0].uid, r: any = await s.sell(u, 3, 9999, 's'); expect(c.inv[0].qty).toBe(7); expect((await s.cancel(r.id, 'x')).ok).toBe(true); expect(c.inv[0].qty).toBe(10); const p = await s.search({ type: 'armor', tier: 1, sort: 'price' }); expect(p.rows.every(l => ITEMS[l.item.id].slot === 'armor' && l.item.tier === 1)).toBe(true); expect(p.rows.every((l, i) => !i || l.price >= p.rows[i - 1].price)).toBe(true); const q = await s.search({ cls: 'tech' }); expect(q.rows.every(l => !ITEMS[l.item.id].cls || ITEMS[l.item.id].cls!.includes('tech'))).toBe(true); });
});
it('ข้อมูลสกิลครบทุกสาย', () => { for (const k of ['tech', 'athlete', 'scholar', 'merchant']) { const s = Object.values(SKILLS).filter(q => q.cls === k); expect(s.filter(q => q.kind !== 'passive').length).toBeGreaterThanOrEqual(4); expect(s.some(q => q.kind === 'passive')).toBe(true); } });
it('ตลาดจำลองปั๊มเงินไม่ได้: ซื้อถูกสุดมาตีบวก +4 แล้วขายราคากลาง ขาดทุนเสมอ และ NPC มีงบจำกัด', async () => {
  for (let t = 1; t <= 5; t++) for (const id of ['steel_pen', 'pe_shirt']) { const g = makeGear(id, t, rng(t)), buy = fairValue(g) * 1.02; let cost = buy; for (let r = 0; r < 4; r++) { g.refine = r; const i = refineInfo(g, 0.1); cost += (i.coin + i.stone * ITEMS.refine_stone.price) / i.rate; } g.refine = 4; expect(fairValue(g) * (1 - 0.05 * 0.3), `${id} T${t}`).toBeLessThan(cost); }
  const c = newCharacter('t'); let now = 1e12; const m = new Map<string, string>(), s = new LocalMarketplace(c, () => 0, () => {}, { rng: rng(2), now: () => now, kv: { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } } });
  for (let i = 0; i < 20; i++) { const g = makeGear('steel_pen', 5, rng(i), []); c.inv.push(g); await s.sell(g.uid, 1, Math.floor(fairValue(g) * 0.9), 'k' + i); } now += 3600e3; await s.mine(); const sum = (await s.mine()).filter(l => l.status === 'SOLD').reduce((n, l) => n + l.price, 0); expect(sum).toBeGreaterThan(0); expect(sum).toBeLessThanOrEqual(60_000);
});
