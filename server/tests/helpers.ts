import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { WebSocket } from "ws";
import { PROTOCOL_V, type ServerMsg, type Snap } from "../../shared/protocol/messages.ts";
import { makeGear } from "../../src/game/systems/inventory.ts";
import type { Character, Item, Result } from "../../src/game/types.ts";
import { startServer } from "../src/app.ts";
import { readConfig, type Config } from "../src/config.ts";
import type { Mailer } from "../src/mailer.ts";

export const LOOK = { top: 0, hair: 0, hat: 0, pin: 0 };
export type App = Awaited<ReturnType<typeof startServer>>;
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const key = () => "k_" + randomBytes(12).toString("hex");

export function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "skp-test-"));
  const dbPath = join(dir, "test.sqlite");
  return {
    start: (over: Partial<Config> = {}, mailer?: Mailer) =>
      startServer({ ...readConfig(), port: 0, dbPath, graceMs: 600, rateMax: 50, loginsPerMin: 10_000, ...over }, mailer),
    clean: () => rmSync(dir, { recursive: true, force: true }),
  };
}

export const gear = (id = "steel_pen", tier = 1): Item => makeGear(id, tier, Math.random, []);

/** A scripted player: real HTTP and a real WebSocket. */
export class Client {
  ws!: WebSocket;
  /** user = account session, token = play session of one character */
  user = "";
  token = "";
  id = "";
  welcome!: Extract<ServerMsg, { t: "welcome" }>;
  msgs: ServerMsg[] = [];
  snap: Snap | null = null;
  closed: { code: number; why: string } | null = null;
  others = new Map<string, unknown>();
  private n = 0;
  seq = 0;
  constructor(
    readonly app: App,
    readonly name: string,
    readonly secret = randomBytes(32).toString("base64url"),
  ) {}
  get url() {
    return `127.0.0.1:${this.app.port}`;
  }
  get ch(): Character {
    return this.app.acc.get(this.id)!.ch;
  }
  async login() {
    this.user = (await this.api("/api/auth/login", { provider: "device", credential: this.secret })).token;
    const list = await this.api("/api/characters", undefined, "GET");
    const id = list.rows[0]?.id ?? (await this.api("/api/characters", { name: this.name, cls: "novice", look: LOOK })).id;
    await this.play(id);
    return this;
  }
  /** Account-level call with the user token. */
  async api(path: string, body?: unknown, method = "POST"): Promise<any> {
    const r = await fetch(`http://${this.url}${path}`, { method, headers: { authorization: `Bearer ${this.user}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { ...((await r.json()) as object), http: r.status };
  }
  async play(id: string) {
    const r = await this.api(`/api/characters/${id}/play`);
    if (!r.ok) throw new Error("play failed: " + r.err);
    this.token = r.token;
  }
  async connect() {
    const ws = (this.ws = new WebSocket(`ws://${this.url}/ws`));
    this.closed = null;
    this.msgs = [];
    this.others.clear();
    ws.on("message", (d) => {
      const m = JSON.parse(String(d)) as ServerMsg;
      if (this.ws !== ws) return;
      if (m.t === "snap") {
        this.snap = m;
        for (const p of m.p ?? []) this.others.set(p[0], p);
        for (const g of m.g ?? []) this.others.delete(g);
      } else this.msgs.push(m);
    });
    ws.on("close", (code, why) => {
      if (this.ws === ws) this.closed = { code, why: String(why) };
    });
    ws.on("error", () => {});
    await new Promise<void>((ok, no) => {
      ws.once("open", () => ok());
      ws.once("error", no);
    });
    ws.send(JSON.stringify({ t: "hello", v: PROTOCOL_V, token: this.token }));
    this.welcome = (await this.wait((m) => m.t === "welcome")) as Extract<ServerMsg, { t: "welcome" }>;
    this.id = this.welcome.id;
    this.seq = 0;
    return this;
  }
  async join() {
    await this.login();
    return this.connect();
  }
  async wait(f: (m: ServerMsg) => boolean, ms = 3000): Promise<ServerMsg> {
    const end = Date.now() + ms;
    for (;;) {
      const m = this.msgs.find(f);
      if (m) return m;
      if (this.closed && !f({ t: "kick", why: this.closed.why })) throw new Error("closed: " + JSON.stringify(this.closed));
      if (Date.now() > end) throw new Error("timeout waiting for a message: " + f);
      await sleep(5);
    }
  }
  send(m: unknown) {
    this.ws.send(typeof m === "string" ? m : JSON.stringify(m));
  }
  async ask(m: Record<string, unknown>): Promise<Result> {
    const n = ++this.n;
    this.send({ ...m, n });
    return ((await this.wait((q) => q.t === "res" && q.n === n)) as Extract<ServerMsg, { t: "res" }>).r;
  }
  cmd(c: Record<string, unknown>) {
    return this.ask({ t: "cmd", c });
  }
  move(mx: number, mz: number, dt: number, count = 1) {
    this.send({ t: "mv", s: this.seq + 1, m: Array.from({ length: count }, () => [mx, mz, dt]) });
    this.seq += count;
  }
  async http(method: string, path: string, body?: unknown, idem = key()) {
    const r = await fetch(`http://${this.url}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.token}`, ...(method === "POST" ? { "idempotency-key": idem } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const j = (await r.json()) as Record<string, any>;
    return { ...j, state: j.status, status: r.status } as { status: number; [k: string]: any };
  }
  sell(uid: string, price: number, qty = 1, idem = key()) {
    return this.http("POST", "/api/market/listings", { uid, qty, price }, idem);
  }
  buy(listing: string, idem = key()) {
    return this.http("POST", `/api/market/listings/${listing}/buy`, undefined, idem);
  }
}
