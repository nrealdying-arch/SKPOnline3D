import { expect, it } from 'vitest';
import { MONSTERS, WORLD } from '../src/game/data/index.ts';
import { fillBar } from '../src/game/systems/classSystem.ts';
import { makeGear, makeItem, sellPrice } from '../src/game/systems/inventory.ts';
import { autoStats, expNeed } from '../src/game/systems/stats.ts';
import { newCharacter } from '../src/game/systems/storage.ts';
import { botRun, rng } from './helpers.ts';
const W: Record<string, string> = { tech: 'laser_pointer', athlete: 'racket', scholar: 'microphone', merchant: 'frying_pan', gifted: 'microphone', sci_math: 'laser_pointer', health_sci: 'microphone', ind_tech: 'frying_pan', m_ep: 'laser_pointer' };
/** บอทแต่ละสายฟาร์ม 5 นาทีในโซนที่เหมาะกับเลเวล: ต้องอยู่รอดได้ และไม่มีสายไหนทิ้งห่างเกินไป */
it.each([[18, 'calc_bug', 2], [24, 'chili', 2], [33, 'lab_flask', 3], [42, 'site_robot', 4]] as const)('Lv.%i ที่ %s', (lv, mob, tier) => {
  const rate: Record<string, number> = {}, s = WORLD.spawns.find(q => q.mob === mob)!; for (const cls in W) {
    const c = newCharacter(cls); Object.assign(c, { cls, lv, jobLv: Math.max(10, lv - 8), pts: (lv - 1) * 4 + 4 }); for (const [k, v] of Object.entries(autoStats(c))) c.stats[k as 'str'] += v!; c.pts = 0; fillBar(c);
    for (const [slot, id] of [['weapon', W[cls]], ['armor', 'uniform'], ['hat', 'scout_hat'], ['shoes', 'canvas_shoes']] as const) { const g = makeGear(id, tier, rng(), []); g.refine = 3; c.equip[slot] = g; } c.inv = [makeItem('potion_m', 200), makeItem('potion_l', 60), makeItem('sp_drink', 60)];
    let exp = 0, coin = 0, sell = 0, dead = 0, kills = 0; const { p } = botRun(c, [(s.rect[0] + s.rect[2]) / 2, (s.rect[1] + s.rect[3]) / 2], 300, e => { if (e.t === 'gain') { exp += e.exp; coin += e.coin; kills++; for (const i of e.items) sell += sellPrice(i) * i.qty; } if (e.t === 'dead') dead++; }, 7);
    const used = 200 - (p.ch.inv.find(i => i.id === 'potion_m')?.qty ?? 0); rate[cls] = kills; console.log(`Lv${lv} ${mob} ${cls}: ฆ่า ${kills} ตาย ${dead} exp/ชม ${(exp * 12 / expNeed(lv)).toFixed(1)} เลเวล เงิน/ชม ${coin * 12}+ขาย ${sell * 12} นม ${used}`); expect(dead, cls).toBeLessThanOrEqual(3); expect(kills, cls).toBeGreaterThan(8);
  } const v = Object.values(rate); expect(Math.max(...v) / Math.min(...v)).toBeLessThan(3); expect(MONSTERS[mob]).toBeTruthy();
});
