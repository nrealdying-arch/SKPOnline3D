import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { EMOTES, QUICK } from '../shared/protocol/index.ts';
import { GFX, pickPreset, pixelRatio } from '../src/game/core/gfx.ts';
import { QUESTS, REFINE } from '../src/game/data/index.ts';
import { isProfane } from '../shared/protocol/index.ts';
import { stepGoal, stepText } from '../src/game/ui/questPanel.ts';
import { PRIVATE, smoke } from '../scripts/smoke-pages.mjs';
const PUB = 'src/game/public/';
it('pixelRatio ไม่เกิน 1.5 ทุกโหมด และ Low เบากว่า Medium ทุกค่า', () => {
  for (const d of [0, 1, 1.25, 2, 3, 4]) for (const g of Object.values(GFX)) { expect(pixelRatio(d, g)).toBeLessThanOrEqual(1.5); expect(pixelRatio(d, g)).toBeGreaterThan(0); } expect(pixelRatio(3, { ...GFX.medium, ratio: 9 })).toBe(1.5);
  for (const k of ['ratio', 'load', 'drop', 'shots', 'fields', 'floats', 'mobs'] as const) expect(GFX.low[k]).toBeLessThan(GFX.medium[k]); for (const g of Object.values(GFX)) expect(g.drop).toBeGreaterThan(g.load);
  expect([pickPreset(null), pickPreset(null, 2), pickPreset('medium', 2), pickPreset('ultra', 8)]).toEqual(['medium', 'low', 'medium', 'medium']);
});
it('manifest อ้างไอคอนที่มีจริงและขนาดตรง', () => {
  const m = JSON.parse(readFileSync(PUB + 'manifest.webmanifest', 'utf8')); expect([m.start_url, m.scope, m.display]).toEqual(['./', './', 'standalone']); expect(m.icons.map((i: any) => i.purpose)).toContain('maskable');
  for (const i of m.icons) { const b = readFileSync(PUB + i.src); expect(`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`).toBe(i.sizes); expect(b.length).toBeLessThan(80_000); } expect(existsSync(PUB + 'icons/apple-touch-icon.png')).toBe(true);
});
it('ทุกขั้นของภารกิจมีข้อความ และนำทางได้ยกเว้นล่ามอนใดก็ได้', () => { for (const q of Object.values(QUESTS)) for (const s of q.steps) { expect(stepText(s)).not.toMatch(/undefined|qs_/); expect(!!stepGoal(s)).toBe(s.kill !== '*'); } });
it('ข้อความด่วนไม่มีคำหยาบ และตารางตีบวกยังครบ 10 ขั้น', () => { for (const q of Object.values(QUICK)) for (const s of q) expect(isProfane(s)).toBe(false); expect(Object.keys(EMOTES).length).toBe(8); expect(REFINE.levels.length).toBe(10); });
const site = (over: Record<string, [number, string]> = {}) => async (u: string) => { const p = new URL(u).pathname.replace('/g/', ''), f: Record<string, [number, string]> = { '': [200, '<meta name="build" content="sha1"><script src="/g/assets/a.js"></script>'], 'assets/a.js': [200, 'let a=1'], 'manifest.webmanifest': [200, '{"icons":[{"src":"i.png"}]}'], 'i.png': [200, 'x'], 'world/index.json': [200, '{}'], 'world/grid.skp': [200, 'x'], ...over }; const [s, b] = f[p] ?? [404, 'no']; return new Response(b, { status: s }); };
const run = (over?: Record<string, [number, string]>, commit = 'sha1') => smoke('https://x.test/g/', { commit, tries: 2, wait: 1, get: site(over) as any, log: () => {} });
it('ตรวจหลัง deploy: ผ่านเมื่อครบ และจับไฟล์ลับ ไฟล์หาย และ build เก่าได้', async () => {
  expect(await run()).toMatchObject({ ok: true, problems: [] }); for (const p of PRIVATE) expect((await run({ [p]: [200, 'x'] })).problems.join(), p).toContain('must not exist'); expect((await run({ 'world/grid.skp': [404, ''] })).ok).toBe(false); expect((await run({ '': [500, ''] })).ok).toBe(false); expect((await run({}, 'sha2')).problems[0]).toContain('sha2');
  expect((await run({ 'assets/a.js': [200, 'x="-----BEGIN ' + 'PRIVATE KEY-----"'] })).problems.join()).toContain('private key');
});
