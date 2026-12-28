import { afterEach, describe, expect, it } from 'vitest';
import { CLASSES, LOOKS, SKILLS, STARTERS, WORLD } from '../src/game/data/index.ts';
import { classLook, geos } from '../src/game/entities/player.ts';
import { LocalMarketplace } from '../src/game/services/marketplaceService.ts';
import { MARKET_KEY, SAVE_KEY, SLOT_COUNT, createLocal, deleteSlot, localSlots, migrate, newCharacter, ownsTab, useSlot } from '../src/game/systems/storage.ts';
import { botRun } from './helpers.ts';
const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); return true; }, removeItem: (k: string) => { m.delete(k); } }; };
const look = { top: 2, hair: 1, hat: 3, pin: 1 };
afterEach(() => useSlot(1));
describe('ช่องตัวละครออฟไลน์', () => {
  it('เซฟเดิมเป็นตัวละครแรกโดยไม่ถูกแก้ ช่องอื่นว่าง', () => {
    const kv = mem(), old = newCharacter('รุ่นพี่'); old.coin = 555; const txt = JSON.stringify(old); kv.setItem('skp-online-save', txt);
    const s = localSlots(kv); expect(s.map(c => c?.name ?? null)).toEqual(['รุ่นพี่', null, null, null]); expect(s.length).toBe(SLOT_COUNT); expect(s[0]!.coin).toBe(555); expect(kv.getItem('skp-online-save')).toBe(txt);
  });
  it('แต่ละช่องแยกเซฟและตลาด ลบช่องหนึ่งไม่กระทบช่องอื่น', () => {
    const kv = mem(); createLocal(1, 'หนึ่ง', 'novice', look, kv); createLocal(2, 'สอง', 'm_ep', look, kv); useSlot(2); expect([SAVE_KEY, MARKET_KEY]).toEqual(['skp-online-s2-save', 'skp-online-s2-market']);
    const two = localSlots(kv)[1]!; useSlot(2); new LocalMarketplace(two, () => 0, () => {}, { kv }); expect(kv.getItem('skp-online-s2-market')).toBeTruthy(); expect(kv.getItem('skp-online-market')).toBeNull();
    deleteSlot(2, kv); expect([...kv.m.keys()].filter(k => k.includes('s2'))).toEqual([]); expect(localSlots(kv)[0]!.name).toBe('หนึ่ง'); expect(ownsTab(kv)).toBe(true);
  });
});
it('หน้าตาอยู่รอดการโหลด ค่าผิดถูกแก้ เซฟที่ไม่มีหน้าตายังใช้ได้', () => {
  expect(migrate(JSON.parse(JSON.stringify(newCharacter('a', 'gifted', look))))!.look).toEqual(look); expect(migrate({ ...newCharacter('a'), look: { top: 99, hair: -4, hat: 'x' } })!.look).toEqual({ top: LOOKS.top.length - 1, hair: 0, hat: 0, pin: 0 }); expect(migrate(newCharacter('a'))!.look).toBeUndefined();
});
it('ทุกสายสร้างโมเดลได้ และตัวเลือกเปลี่ยนสีจริง', () => {
  for (const c of Object.keys(CLASSES)) { const a = classLook(c, look); expect([a.top, a.hair, a.hat, a.pin]).toEqual([LOOKS.top[2], LOOKS.hair[1], LOOKS.hat[3], LOOKS.pin[1]]); expect(geos(a).length).toBe(5); } expect(classLook('gifted', { top: 0, hair: 0, hat: 0, pin: 0 }).top).toBe(classLook('gifted').top);
  const n = (h: number) => geos(classLook('novice', { ...look, hat: h }))[1].attributes.position.count; expect(n(1)).toBeLessThan(n(0));
});
it('สายเริ่มต้นมีสกิลตั้งแต่แรก และบอทฟาร์มได้จาก Lv.1 โดยไม่ทิ้งห่างนักเรียนใหม่เกินไป', () => {
  const r = WORLD.spawns.find(s => s.mob === 'ink_slime')!.rect, got: Record<string, number> = {};
  for (const k of STARTERS) { const c = newCharacter(k, k, look); if (k !== 'novice') expect(SKILLS[c.bar[0]!].cls).toBe(k); let dead = 0, kills = 0; botRun(c, [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], 240, e => { if (e.t === 'dead') dead++; if (e.t === 'gain') kills++; }, 3); got[k] = kills; expect(dead, k).toBeLessThanOrEqual(2); expect(kills, k).toBeGreaterThan(8); }
  console.log(got); for (const k of STARTERS) expect(got[k] / got.novice, k).toBeLessThan(3);
});
