import fs from 'node:fs'; import zlib from 'node:zlib';
import { AutoBot } from '../src/game/systems/autoBot.ts';
import type { Session } from '../src/game/systems/session.ts';
import { GameSim } from '../src/game/systems/simulation.ts';
import type { Character, Cmd, GameEvent } from '../src/game/types.ts';
import { Grid } from '../src/game/world/collision.ts';
const dir = new URL('../src/game/public/world/', import.meta.url), ix = JSON.parse(fs.readFileSync(new URL('index.json', dir), 'utf8')), raw = zlib.gunzipSync(fs.readFileSync(new URL('grid.skp', dir)));
export const grid = new Grid(ix.grid, ix.world, new Uint8Array(raw));
export const rng = (seed = 1) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** เล่นด้วยบอทแบบไม่มีจอ: ใช้ AutoBot ตัวจริงกับ GameSim ตัวจริง */
export function botRun(ch: Character, at: [number, number], seconds: number, onEvent: (e: GameEvent) => void = () => {}, seed = 1, each: (s: GameSim) => void = () => {}) {
  const sim = new GameSim(grid, rng(seed)); [ch.x, ch.z] = at; const p = sim.addPlayer(ch), bot = new AutoBot();
  const s = { me: p, grid, teamHp: () => 100, get now() { return sim.now; }, *mobs() { for (const m of sim.mobs.values()) yield Object.assign(m, { dead: m.state === 'dead' }); }, mob: (id: string | null) => { const m = id ? sim.mobs.get(id) : undefined; return m && Object.assign(m, { dead: m.state === 'dead' }); } } as unknown as Session;
  let path: { x: number; z: number }[] = []; bot.start(p.x, p.z);
  for (let t = 0; t < seconds; t += 0.05) {
    if (p.dead) { sim.command(p.id, { c: 'respawn' }); [p.x, p.z] = at; bot.start(p.x, p.z); }
    const b = bot.step(s); if (b) { for (const c of b.cmds as Cmd[]) sim.command(p.id, c); path = b.walk && Math.hypot(b.walk.x - p.x, b.walk.z - p.z) > b.walk.range ? grid.path(p.x, p.z, b.walk.x, b.walk.z) : []; }
    while (path.length && Math.hypot(path[0].x - p.x, path[0].z - p.z) < 0.3) path.shift();
    if (path.length) { const dx = path[0].x - p.x, dz = path[0].z - p.z, l = Math.hypot(dx, dz), k = Math.min(1, l / (p.d.speed * 0.05)); sim.input(p.id, dx / l * k, dz / l * k); } else sim.input(p.id, 0, 0);
    sim.tick(0.05); for (const e of sim.events) onEvent(e); sim.events = []; each(sim);
  }
  return { sim, p };
}
