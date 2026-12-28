import { expect, it } from 'vitest';
import { LANDMARKS, MONSTERS, QUESTS, REFINE, WORLD } from '../src/game/data/index.ts';
import { migrate, newCharacter } from '../src/game/systems/character.ts';
import { checkFusion, fuse } from '../src/game/systems/fusionSystem.ts';
import { INV_MAX, makeGear, makeItem } from '../src/game/systems/inventory.ts';
import { DAILY_N, REPEAT_PAID, bumpQuests, claimQuest, questReward, syncQuests } from '../src/game/systems/questSystem.ts';
import { pityMax, refine, refineInfo } from '../src/game/systems/refineSystem.ts';
import { GameSim } from '../src/game/systems/simulation.ts';
import { grid, rng } from './helpers.ts';
const lose = () => 0.999999;
it('ทุกเลเวลมีภารกิจครบทั้งสามจุดเท่าที่ปลด และบอร์ดรายวันครบ ทำได้คนเดียว', () => {
  for (let lv = 1; lv <= 50; lv++) { const c = newCharacter('ก'); c.lv = lv; const s = syncQuests(c, '2026-12-28'), k = s.list.map(e => QUESTS[e.id]); expect(k.filter(q => q.kind === 'daily').length).toBe(DAILY_N); expect(k.filter(q => q.kind === 'repeat').length).toBe(1); expect(k.filter(q => q.kind === 'landmark').map(q => q.place)).toEqual(lv < 10 ? ['flag', 'cpk'] : ['flag', 'cpk', 'b21']); expect(new Set(s.list.map(e => e.id)).size).toBe(s.list.length); }
  for (const q of Object.values(QUESTS)) for (const s of q.steps) { if (s.visit) expect(LANDMARKS[s.visit]).toBeTruthy(); if (s.kill && s.kill !== '*') expect(s.kill.startsWith('zone:') ? WORLD.zones.some(z => 'zone:' + z.id === s.kill) : MONSTERS[s.kill] && !MONSTERS[s.kill].boss).toBeTruthy(); }
});
it('จุดแลนด์มาร์กเดินถึงได้จริงจากจุดเกิด และเก็บความคืบหน้าเองเมื่อไปถึง', () => {
  for (const [k, l] of Object.entries(LANDMARKS)) { const g = grid.nearestFree(...l.at)!; expect(Math.hypot(g.x - l.at[0], g.z - l.at[1]), k).toBeLessThan(l.r - 2); expect(grid.connected(g.x, g.z, ...WORLD.spawn as [number, number]), k).toBe(true); }
  const s = new GameSim(grid), c = newCharacter('ก'); s.today = () => '2026-12-28'; const p = s.addPlayer(c); [p.x, p.z] = LANDMARKS.cpk.at; s.tick(0.05); for (let i = 0; i < 30; i++) s.tick(0.05); expect(c.quest!.list.find(e => e.id === 'lm_cpk')!.n[0]).toBe(1);
  s.today = () => '2026-12-29'; for (let i = 0; i < 30; i++) s.tick(0.05); expect(c.quest!.day).toBe('2026-12-29');
});
it('ชุดรายวันคงที่ต่อวัน เปลี่ยนเมื่อขึ้นวันใหม่ และเลเวลขึ้นไม่ทำของเดิมหาย', () => {
  const c = newCharacter('ก'); c.lv = 9; const a = structuredClone(syncQuests(c, 'd1').list); expect(syncQuests(c, 'd1').list).toEqual(a); c.lv = 10; expect(syncQuests(c, 'd1').list.slice(0, a.length)).toEqual(a); expect(c.quest!.list.length).toBe(a.length + 1);
  const seen = new Set<string>(); for (let i = 0; i < 12; i++) seen.add(syncQuests(c, 'x' + i).list.map(e => e.id).join()); expect(seen.size).toBeGreaterThan(2);
});
it('รับรางวัลได้ครั้งเดียว ตามที่แสดง กระเป๋าเต็มไม่เสียสิทธิ์ และสายตรวจทำซ้ำได้โดยจำกัดเงิน', () => {
  const c = newCharacter('ก'); c.lv = 20; syncQuests(c, 'd'); const e = c.quest!.list.find(q => q.id === 'lm_flag')!; expect(claimQuest(c, 'lm_flag').err).toBe('quest_todo'); e.n = QUESTS.lm_flag.steps.map(s => s.n);
  const inv = c.inv; c.inv = Array.from({ length: INV_MAX }, () => makeGear('uniform', 1, rng(), [])); expect(claimQuest(c, 'lm_flag').err).toBe('bag_full'); expect(e.got).toBeFalsy(); c.inv = inv;
  const r = questReward(c, 'lm_flag'), coin = c.coin; expect(claimQuest(c, 'lm_flag')).toMatchObject({ ok: true, coin: r.coin, exp: r.exp }); expect(c.coin).toBe(coin + r.coin); expect(claimQuest(c, 'lm_flag').err).toBe('quest_got');
  for (let i = 0; i < REPEAT_PAID + 2; i++) { const q = c.quest!.list.find(x => x.id === 'rp_patrol')!; for (let k = 0; k < 40; k++) bumpQuests(c, () => true); const got = claimQuest(c, 'rp_patrol'); expect(got.ok).toBe(true); expect((got.coin as number) > 0).toBe(i < REPEAT_PAID); expect(q.n.every(n => n === 0)).toBe(true); }
});
it('รางวัลภารกิจทั้งวันไม่เกินครึ่งหนึ่งของการล่าหนึ่งชั่วโมงที่เลเวลสูง', () => { const c = newCharacter('ก'); c.lv = 45; const s = syncQuests(c, 'd'); const sum = s.list.reduce((n, e) => n + questReward(c, e.id).coin * (QUESTS[e.id].kind === 'repeat' ? REPEAT_PAID : 1), 0); expect(sum).toBeLessThan(8000); });
it('การันตีตีบวก: นับเมื่อพลาด ครบแล้วสำเร็จแน่ สำเร็จแล้วล้าง และเลขที่แสดงตรงกับตัวตัดสิน', () => {
  const c = newCharacter('ก'); c.coin = 1e9; c.inv = [makeItem('refine_stone', 9999), makeItem('protect_ticket', 999)]; const g = makeGear('steel_pen', 1, rng(), []); g.refine = 8; c.inv.push(g);
  const i0 = refineInfo(g, 0, c); expect(i0.pity.max).toBe(pityMax(REFINE.levels[8].rate)); for (let i = 0; i < i0.pity.max; i++) { const now = refineInfo(g, 0, c); expect(now.pity).toMatchObject({ n: i, sure: false }); refine(c, g.uid, true, 0, lose); g.refine = 8; }
  expect(refineInfo(g, 0, c)).toMatchObject({ rate: 1, pity: { sure: true } }); expect(refine(c, g.uid, false, 0, lose)).toMatchObject({ ok: true, outcome: 'success', sure: true }); g.refine = 8; expect(refineInfo(g, 0, c).pity.n).toBe(0);
});
it('การันตีไม่ขยับอัตราเฉลี่ยเกิน 6% ของเดิม', () => { for (const l of REFINE.levels) { if (l.rate >= 1) continue; const m = pityMax(l.rate), tries = (1 - (1 - l.rate) ** (m + 1)) / l.rate; expect(1 / tries / l.rate).toBeLessThan(1.06); } });
it('การันตีหลอมเลื่อน Tier', () => {
  const c = newCharacter('ก'); c.coin = 1e9; c.inv = [makeItem('refine_stone', 9999)]; const put = () => { const a = [0, 1, 2].map(() => makeGear('uniform', 4, rng(), [])); c.inv.push(...a); return a.map(q => q.uid); }; const u = put(), k = checkFusion(c, 'tierup', u, 0); expect(k.err).toBeNull();
  for (let i = 0; i < k.pity!.max; i++) { c.inv = [makeItem('refine_stone', 9999)]; expect(fuse(c, 'tierup', put(), null, null, 0, lose).ok).toBe(true); } c.inv = [makeItem('refine_stone', 9999)]; expect(checkFusion(c, 'tierup', put(), 0)).toMatchObject({ rate: 1, pity: { sure: true } });
});
it('เซฟที่ถูกแก้ถูกล้างค่าแปลก', () => {
  const c = newCharacter('ก'); syncQuests(c, 'd'); const q = migrate(JSON.parse(JSON.stringify({ ...c, pity: { 'r1-9': 4, x: 5, t1: -1, t2: 1e9 }, quest: { day: 'd', rep: -4, list: [{ id: 'lm_flag', n: [99, 'x'] }, { id: 'lm_flag', n: [0, 0] }, { id: '__proto__', n: [] }, null] } })))!; expect(q.pity).toEqual({ 'r1-9': 4 }); expect(q.quest).toEqual({ day: 'd', rep: 0, list: [{ id: 'lm_flag', n: [1, 0] }] });
  const old = JSON.parse(JSON.stringify(c)); delete old.quest; expect(migrate(old)).toBeTruthy();
});
