import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_MOVES, type ClientMsg, type ServerMsg, type Snap } from '../shared/protocol/index.ts';
import { SnapshotInterpolator } from '../src/game/network/interpolator.ts';
import type { TransportAdapter } from '../src/game/network/transport.ts';
import { newCharacter } from '../src/game/systems/character.ts';
import { Grid } from '../src/game/world/collision.ts';

const dir = new URL('../src/game/public/world/', import.meta.url);
const ix = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
const grid = new Grid(ix.grid, ix.world, new Uint8Array(gunzipSync(readFileSync(new URL('grid.skp', dir)))));

describe('SnapshotInterpolator', () => {
  it('draws between two snapshots, turns the short way, and stands still until a late start', () => {
    const ip = new SnapshotInterpolator(), o = { x: 0, z: 0, dir: 0 };
    ip.push('a', 1, { x: 0, z: 0, dir: 3 });
    ip.push('a', 1.1, { x: 1, z: 0, dir: -3 });
    ip.sample('a', 1.05 + ip.delay, o);
    expect(o.x).toBeCloseTo(0.5);
    expect(Math.abs(o.dir)).toBeGreaterThan(3);
    ip.push('a', 3, { x: 2, z: 0, dir: 0 });
    ip.sample('a', 2.5 + ip.delay, o);
    expect(o.x).toBeCloseTo(1);
    ip.push('a', 2, { x: 99, z: 0, dir: 0 });
    ip.sample('a', 9, o);
    expect(o.x).toBe(2);
  });
});

class Fake implements TransportAdapter {
  onMessage: (m: ServerMsg) => void = () => {};
  onClose: (code: number, why: string) => void = () => {};
  sent: ClientMsg[] = [];
  up = true;
  async connect() { if (!this.up) throw new Error('down'); }
  send(m: ClientMsg) { this.sent.push(m); if (m.t === 'hello') queueMicrotask(() => this.onMessage({ t: 'welcome', id: 'me', ch, at: 10, channel: 1, channels: [], testJob: false, market: 'open' })); return true; }
  close() {}
}
const spot = grid.nearestFree(30, 10)!;
const ch = { ...newCharacter('t'), x: spot.x, z: spot.z };

describe('NetSession', () => {
  beforeEach(() => { vi.stubGlobal('window', globalThis); });
  const start = async () => {
    const { NetSession } = await import('../src/game/network/netSession.ts');
    const tr = new Fake(), s = new NetSession(grid, { token: 'x', login: async () => {} } as never, tr);
    await s.start('t');
    return { s, tr };
  };
  const snap = (a: number, x: number, z: number, tp = 0): Snap => ({ t: 'snap', at: 10, a, me: { x, z, hp: 50, sp: 5, tp, tg: null, dead: false } });

  it('predicts its own walk, sends input only, and lands exactly on the server result', async () => {
    const { s, tr } = await start();
    s.input(1, 0);
    for (let i = 0; i < 30; i++) s.update(1 / 60);
    const mv = tr.sent.filter((m) => m.t === 'mv');
    expect(mv.length).toBeGreaterThan(0);
    for (const m of mv) { expect(Object.keys(m).sort()).toEqual(['m', 's', 't']); expect(m.m.length).toBeLessThanOrEqual(MAX_MOVES); }
    const x = s.me.x;
    expect(x).toBeGreaterThan(spot.x + 1);
    tr.onMessage(snap(0, spot.x, spot.z)); // nothing acknowledged yet: replay keeps the position
    expect(s.me.x).toBeCloseTo(x, 5);
    s.input(0, 0);
    tr.onMessage(snap(1e6, spot.x + 0.5, spot.z)); // the server refused most of it
    for (let i = 0; i < 90; i++) s.update(1 / 60);
    expect(s.me.x).toBeCloseTo(spot.x + 0.5, 2);
  });
  it('a teleport snaps at once, and server values replace local ones', async () => {
    const { s, tr } = await start();
    s.me.ch.coin = 999_999;
    tr.onMessage({ t: 'self', ch: { coin: 7 } });
    tr.onMessage(snap(0, 0, 80, 1));
    s.update(0.016);
    expect([s.me.x, s.me.z, s.me.ch.coin, s.me.ch.hp]).toEqual([0, 80, 7, 50]);
  });
  it('answers open requests when the connection drops, and a kick stops reconnecting', async () => {
    const { s, tr } = await start();
    const r = s.cmd({ c: 'respawn' });
    tr.up = false;
    tr.onClose(1006, '');
    expect(await r).toEqual({ ok: false, err: 'net' });
    expect(s.status).toBe('reconnecting');
    tr.onMessage({ t: 'kick', why: 'other_session' });
    tr.onClose(4001, 'other_session');
    expect(s.status).toBe('stopped');
  });
});
