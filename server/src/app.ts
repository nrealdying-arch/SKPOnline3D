import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gunzipSync } from 'node:zlib';
import { Grid } from '../../src/game/world/collision.ts';
import { Accounts } from './accounts.ts';
import { Users } from './auth.ts';
import type { Config } from './config.ts';
import { Db } from './db.ts';
import { Gateway } from './gateway.ts';
import { createHandler } from './http.ts';
import { makeMailer, type Mailer } from './mailer.ts';
import { MarketService } from './marketplace/marketService.ts';
let cached: Grid | null = null;
export function loadGrid(): Grid { if (cached) return cached; const dir = new URL('../../src/game/public/world/', import.meta.url), ix = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')), raw = readFileSync(new URL('grid.skp', dir)); return cached = new Grid(ix.grid, ix.world, new Uint8Array(gunzipSync(raw))); }
export async function startServer(cfg: Config, mailer: Mailer | null = makeMailer(cfg)) {
  const db = new Db(cfg.dbPath), acc = new Accounts(db, cfg.sessionMs), users = new Users(db, cfg, mailer), market = new MarketService(db, acc, cfg); db.prune();
  const ipOf = (r: IncomingMessage) => (cfg.trustProxy && String(r.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim()) || r.socket.remoteAddress || '?', originOk = (o?: string) => !o || cfg.origins.includes(o);
  let gate: Gateway; const http = createServer(createHandler({ cfg, acc, users, db, market, removable: id => gate.removable(id), removed: id => gate.removed(id), ipOf, originOk, status: () => ({ channels: gate.info(), market: market.mode, tickMs: Math.round(gate.tickMs * 100) / 100 }) })); http.requestTimeout = 15_000;
  gate = new Gateway(http, loadGrid(), { acc, db, cfg, market, ipOf, originOk }); await new Promise<void>((ok, no) => { http.once('error', no); http.listen(cfg.port, ok); });
  return { port: (http.address() as AddressInfo).port, db, acc, users, market, gate, cfg, close: async () => { await gate.close(); http.closeAllConnections(); await new Promise(r => http.close(r)); db.close(); } };
}
