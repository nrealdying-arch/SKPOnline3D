export interface Config {
  port: number; dbPath: string; channels: number; perChannel: number; origins: string[]; trustProxy: boolean; adminToken: string; testJob: boolean;
  marketMode: 'open' | 'readonly' | 'closed'; dailyCoin: number; graceMs: number; sessionMs: number; rateMax: number; rateMs: number; lockMs: number; expShare: boolean; loot: 'round' | 'killer'; holdMs: number; loginsPerMin: number; loginFails: number; loginLockMs: number; signupsPerHour: number; rememberMs: number;
}
const num = (k: string, d: number) => { const v = process.env[k]; if (v === undefined || v === '') return d; const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error(`${k} must be a number`); return n; };
const pick = <T extends string>(k: string, all: readonly T[], d: T): T => { const v = (process.env[k] || d) as T; if (!all.includes(v)) throw new Error(`${k} must be one of ${all.join(', ')}`); return v; };
export function readConfig(): Config {
  return {
    port: num('PORT', 2567), dbPath: process.env.DB_PATH || 'data/skp.sqlite', channels: num('CHANNELS', 3), perChannel: num('MAX_PER_CHANNEL', 60),
    origins: (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map(s => s.trim()).filter(Boolean),
    trustProxy: process.env.TRUST_PROXY === '1', adminToken: process.env.ADMIN_TOKEN || '', testJob: process.env.ALLOW_TEST_JOB === '1',
    marketMode: pick('MARKET_MODE', ['open', 'readonly', 'closed'] as const, 'open'), dailyCoin: num('DAILY_COIN_SOFT_CAP', 400_000), graceMs: num('RECONNECT_GRACE_MS', 10_000), sessionMs: num('SESSION_TTL_MS', 12 * 3600e3),
    rateMax: num('RATE_LIMIT_MAX_REQ', 20), rateMs: num('RATE_LIMIT_WINDOW_MS', 1000), lockMs: num('MARKETPLACE_LOCK_TIMEOUT_MS', 5000), expShare: process.env.PARTY_EXP_SHARE !== '0', loot: pick('PARTY_LOOT', ['round', 'killer'] as const, 'round'), holdMs: num('PRICE_HOLD_MS', 5 * 60_000), loginsPerMin: num('LOGINS_PER_MINUTE_PER_IP', 60),
    loginFails: num('LOGIN_MAX_FAILS', 5), loginLockMs: num('LOGIN_LOCK_MS', 15 * 60_000), signupsPerHour: num('SIGNUPS_PER_HOUR_PER_IP', 60), rememberMs: num('REMEMBER_ME_MS', 30 * 864e5),
  };
}
