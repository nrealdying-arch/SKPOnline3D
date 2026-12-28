import { describe, expect, it, vi } from 'vitest';
import { BootError, loadBytes } from '../src/game/core/load.ts';
import { SafeStore } from '../src/game/core/store.ts';
import { LocalMarketplace } from '../src/game/services/marketplaceService.ts';
import { makeGear } from '../src/game/systems/inventory.ts';
import { MARKET_KEY, SAVE_KEY, TX_KEY, commitTrade, loadSave, migrate, newCharacter } from '../src/game/systems/storage.ts';

const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); return true; }, removeItem: (k: string) => { m.delete(k); } }; };
const gear = (tier = 2) => makeGear('steel_pen', tier, Math.random, [{ k: 'str', v: 3 }]);

describe('loadBytes', () => {
  const body = new Uint8Array([1, 2, 3]);
  it('retries after a stall and a server error, then succeeds', async () => {
    const seen: number[] = []; let n = 0;
    const fetcher = ((_: string, o: RequestInit) => ++n === 1 ? new Promise((_r, no) => o.signal!.addEventListener('abort', () => no(new Error('aborted')))) : Promise.resolve(n === 2 ? new Response('', { status: 503 }) : new Response(body))) as typeof fetch;
    const b = await loadBytes('x', { stall: 20, wait: 1, fetcher, onRetry: (k) => seen.push(k) });
    expect([...new Uint8Array(b)]).toEqual([1, 2, 3]);
    expect(seen).toEqual([2, 3]);
  });
  it('gives up with a reason instead of waiting for ever, also when the body stops half way', async () => {
    const half = (() => Promise.resolve(new Response(new ReadableStream({ start(c) { c.enqueue(body); } })))) as unknown as typeof fetch;
    const abortable = ((_: string, o: RequestInit) => half('x').then((r) => { const s = r.body!.getReader(); return new Response(new ReadableStream({ async pull(c) { const v = await Promise.race([s.read(), new Promise<never>((_r, no) => o.signal!.addEventListener('abort', () => no(new Error('aborted'))))]); c.enqueue(v.value!); } })); })) as typeof fetch;
    await expect(loadBytes('x', { stall: 20, wait: 1, tries: 2, fetcher: abortable })).rejects.toMatchObject({ code: 'net' });
    await expect(loadBytes('x', { wait: 1, fetcher: (async () => new Response('', { status: 404 })) as typeof fetch })).rejects.toBeInstanceOf(BootError);
  });
});

describe('SafeStore', () => {
  it('works in memory when the browser blocks storage or it is full', () => {
    const blocked = new SafeStore(() => { throw new Error('SecurityError'); });
    expect(blocked.setItem('a', '1')).toBe(false);
    expect(blocked.getItem('a')).toBe('1');
    const real = mem(); let full = false;
    const s = new SafeStore(() => ({ ...real, setItem: (k: string, v: string) => { if (full) throw new Error('Quota'); real.m.set(k, v); } }) as unknown as Storage);
    expect(s.setItem('a', 'old')).toBe(true); full = true;
    expect(s.setItem('a', 'new')).toBe(false);
    expect(s.getItem('a')).toBe('new');
  });
});

describe('Save integrity', () => {
  it('a v1 save keeps class, skills, worn gear, upgrade level and coins', () => {
    const v1 = { v: 1, id: 'p', name: 'เก่า', cls: 'novice', lv: 9, exp: 5, jobLv: 7, jobExp: 1, pts: 2, stats: { str: 9, agi: 3, vit: 3, dex: 3, int: 3, luk: 3 }, hp: 50, sp: 9, coin: 777, inv: [{ uid: 'a', id: 'steel_pen', qty: 1, up: 2 }], equip: { weapon: { uid: 'w', id: 'wood_ruler', qty: 1, up: 4 } }, bar: ['water_break', null, null], x: 1, z: 2, bot: { radius: 9, hpPct: 30, spPct: 10, order: [2, 1, 0], useSkill: [true, false, true] } };
    const c = migrate(v1)!;
    expect([c.coin, c.lv, c.bar[0], c.bot.radius]).toEqual([777, 9, 'water_break', 9]);
    expect(c.equip.weapon).toMatchObject({ uid: 'w', refine: 4, tier: 1, opts: [] });
    expect(c.inv[0]).toMatchObject({ uid: 'a', refine: 2 });
  });
  it('ten reloads change nothing', () => {
    const c = newCharacter('a'); c.equip.weapon = { ...gear(4), refine: 7 }; c.inv.push(gear(3)); c.storage.push(gear(5)); c.coin = 12345;
    let j = JSON.stringify(c); const first = j;
    for (let i = 0; i < 10; i++) j = JSON.stringify(migrate(JSON.parse(j)));
    expect(JSON.parse(j)).toEqual(JSON.parse(first));
  });
  it('a copy of a worn item is removed from the bag, the worn one stays, and the original file is kept', () => {
    const c = newCharacter('a'), g = gear(); c.equip.weapon = g; c.inv.push({ ...g }); c.storage.push({ ...g });
    const kv = mem(); kv.setItem(SAVE_KEY, JSON.stringify(c)); vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = loadSave(kv)!;
    expect(r.equip.weapon!.uid).toBe(g.uid);
    expect([...r.inv, ...r.storage].some((i) => i.uid === g.uid)).toBe(false);
    expect(kv.getItem(SAVE_KEY + '-backup')).toBeTruthy();
  });
  it('a damaged save still opens: missing parts get defaults, gear in a wrong slot returns to the bag', () => {
    const c = migrate({ v: 2, name: 'x', inv: [null, { id: 'nope' }, { uid: 'q', id: 'steel_pen', qty: 1, tier: 99, opts: 'bad' }], equip: { hat: { uid: 'h', id: 'wood_ruler', qty: 1 } }, coin: 'NaN', x: null })!;
    expect(c.inv.map((i) => i.uid)).toEqual(['q', 'h']);
    expect(c.inv[0].tier).toBe(5);
    expect([c.coin, c.cls, Number.isFinite(c.x), c.stats.str]).toEqual([0, 'novice', true, 3]);
  });
  it('a page closed in the middle of a trade is finished on the next load', () => {
    const kv = mem(), before = newCharacter('a'), g = gear(); before.inv.push(g); kv.setItem(SAVE_KEY, JSON.stringify(before)); kv.setItem(MARKET_KEY, 'old');
    const after = structuredClone(before); after.inv = after.inv.filter((i) => i.uid !== g.uid);
    for (const stopAt of [1, 2, 3]) {
      const k2 = mem(); for (const [a, b] of kv.m) k2.m.set(a, b); let n = 0;
      const cut = { ...k2, setItem: (a: string, b: string) => { if (++n > stopAt) throw new Error('closed'); return k2.setItem(a, b); }, removeItem: () => { throw new Error('closed'); } };
      expect(() => commitTrade(after, 'new', cut)).toThrow();
      expect(loadSave(k2)!.inv.some((i) => i.uid === g.uid)).toBe(false);
      expect([k2.getItem(MARKET_KEY), k2.getItem(TX_KEY)]).toEqual(['new', null]);
    }
  });
  it('an item that is both in the bag and listed is taken off the offline market', async () => {
    const c = newCharacter('a'), g = gear(), kv = mem(); c.inv.push(g);
    const a = new LocalMarketplace(c, () => 0, () => {}, { kv }); expect((await a.sell(g.uid, 1, 1_000_000, 'k1')).ok).toBe(true);
    c.inv.push({ ...g });
    expect(await new LocalMarketplace(c, () => 0, () => {}, { kv }).mine()).toEqual([]);
  });
});
