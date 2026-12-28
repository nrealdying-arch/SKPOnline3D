import { describe, expect, it } from 'vitest';
import { WORLD } from '../src/game/data/index.ts';
import { GameSim } from '../src/game/systems/simulation.ts';
import { autoStats } from '../src/game/systems/stats.ts';
import { migrate, newCharacter } from '../src/game/systems/storage.ts';
import { zoneAt } from '../src/game/world/zones.ts';
import { botRun, grid, rng } from './helpers.ts';
describe('โลกและการชน', () => {
  it('จุดเกิด NPC และโซนมอนสเตอร์เดินถึงได้จากลานเสาธง', () => {
    expect(grid.free(...WORLD.spawn)).toBe(true); expect(zoneAt(...WORLD.spawn).safe).toBe(true);
    const reach = (x: number, z: number, d: number) => { const p = grid.path(...WORLD.spawn, x, z, 400000).at(-1)!; expect(Math.hypot(p.x - x, p.z - z), `${x},${z}`).toBeLessThan(d); };
    for (const n of WORLD.npcs) reach(n.x, n.z, 2); for (const m of new GameSim(grid, rng(3)).mobs.values()) expect(grid.connected(m.x, m.z, ...WORLD.spawn), `${m.kind} ${m.x},${m.z}`).toBe(true);
    for (const [x, z] of [[-70, -80], [0, 88], [10, -240]]) reach(x, z, 7);   // โรงอาหาร, อาคารเฉลิมพระเกียรติ, อาคาร 21
  });
  it('เดินสุ่มชนกำแพงนาน ๆ ไม่เคยหลุดไปยืนในช่องที่เดินไม่ได้', () => {
    const r = rng(7); for (const start of [[-9, 70], [0, 88], [-70, -80], [10, -240]]) { const p = grid.nearestFree(start[0], start[1])!; for (let i = 0; i < 4000; i++) { const a = Math.floor(r() * 8 + i / 200) * 0.785; grid.move(p, Math.cos(a) * 1.5, Math.sin(a) * 1.5); if (Number.isNaN(grid.height(p.x, p.z))) throw new Error(`หลุดที่ ${p.x},${p.z}`); } }
  });
});
describe('กติกา', () => {
  it('ซื้อ/ขาย/อัปสเตตัส ปฏิเสธคำสั่งที่ไม่ถูกต้องและไม่เสกเงิน', () => {
    const sim = new GameSim(grid, rng()), c = newCharacter('t'); [c.x, c.z] = [-16, 68]; sim.addPlayer(c); const go = (x: any) => sim.command(c.id, x);
    c.coin = 100; expect(go({ c: 'buy', id: 'potion_s', qty: -5 }).ok).toBe(false); expect(go({ c: 'buy', id: 'potion_s', qty: 1.5 }).ok).toBe(false); expect(go({ c: 'buy', id: 'potion_s', qty: 7 }).ok).toBe(false); expect(c.coin).toBe(100);
    expect(go({ c: 'buy', id: 'potion_s', qty: 2 }).ok).toBe(true); expect(c.coin).toBe(70); const uid = c.inv[0].uid; expect(go({ c: 'sell', uid, qty: 999 }).ok).toBe(false); expect(go({ c: 'sell', uid, qty: 1 })).toMatchObject({ ok: true, coin: 4 });
    expect(go({ c: 'stats', add: { str: 5 } }).ok).toBe(false); expect(go({ c: 'stats', add: { str: 5, agi: -2 } }).ok).toBe(false); expect(go({ c: 'stats', add: autoStats(c) }).ok).toBe(true); expect(c.pts).toBe(0);
  });
  it('เซฟแล้วโหลดกลับได้เท่าเดิม และเซฟเสียไม่ทำให้พัง', () => { const c = newCharacter('ก'); expect(migrate(JSON.parse(JSON.stringify(c)))).toEqual(c); for (const bad of [null, 1, {}, { v: 99, name: 'x', inv: [] }, { v: 0, name: 'x', inv: [] }]) expect(migrate(bad)).toBeNull(); });
});
describe('บอท', () => {
  it('ฟาร์มสไลม์ 5 นาที: ได้เลเวล ไม่ออกนอกรัศมี และใช้สกิลไม่เร็วกว่าคูลดาวน์', () => {
    const c = newCharacter('bot'), last: Record<string, number> = {}; let deaths = 0, far = 0, bad = 0, clock = 0; const at: [number, number] = [30, 15];
    const { p } = botRun(c, at, 300, e => { if (e.t === 'dead') deaths++; if (e.t === 'cast') { const cd = { pen_strike: 3, book_spin: 7, water_break: 14 }[e.skill]!; if (clock - (last[e.skill] ?? -99) < cd - 0.06) bad++; last[e.skill] = clock; } }, 3, s => { clock = s.now; far = Math.max(far, Math.hypot(p0(s).x - at[0], p0(s).z - at[1])); });
    console.log(`5 นาที: Lv.${p.ch.lv} coin ${p.ch.coin} ตาย ${deaths} ไกลสุด ${far.toFixed(1)}`); expect(p.ch.lv).toBeGreaterThanOrEqual(5); expect(bad).toBe(0); expect(deaths).toBeLessThan(3); expect(far).toBeLessThan(c.bot.radius + 12);
  });
});
const p0 = (s: GameSim) => [...s.players.values()][0];
