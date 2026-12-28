import type { Listing as LedgerListing } from '../../../shared/marketplace.ts';
import { FEE, MAX_LISTINGS, MAX_PRICE, feeOf, queryListings, type Listing, type MarketQuery } from '../../../src/game/services/marketCore.ts';
import { INV_MAX, addItem, fairValue, newUid, stackable, takeItem } from '../../../src/game/systems/inventory.ts';
import { derive } from '../../../src/game/systems/stats.ts';
import type { Character, Item, Result } from '../../../src/game/types.ts';
import type { Accounts } from '../accounts.ts';
import type { Config } from '../config.ts';
import type { Db } from '../db.ts';
import { IdempotencyKeyReuseError, MarketplaceLedger, RateLimitError, type LedgerAccounts } from './ledgerStore.ts';
export interface Actor { id: string; ip: string; session: string }
/** ผู้สั่ง และผลที่ต้องจำไว้ใน transaction เดียวกับการเปลี่ยนแปลง */
interface Meta { a: Actor; idem?: { key: string; op: string; result: (coin: number) => Result } }
const room = (c: Character, it: Item) => { const s = stackable(it.id) ? c.inv.find(q => q.id === it.id) : undefined; return s ? s.qty + it.qty <= 9999 : c.inv.length < INV_MAX; };
/** ตลาดกลางของเกม: MarketplaceLedger ตัดสินเงินและความเป็นเจ้าของ ส่วนนี้ต่อเข้ากับตัวละคร ฐานข้อมูล ค่าธรรมเนียม และ price guard */
export class MarketService {
  readonly ledger: MarketplaceLedger; mode: Config['marketMode']; private items = new Map<string, Listing>(); private db: Db; private acc: Accounts; private cfg: Config; private recent = new Map<string, number[]>();
  /** แจ้งห้องเกมให้ส่งกระเป๋า/เงินชุดใหม่ให้ผู้เล่น */
  onChanged: (account: string) => void = () => {}; onSold: (l: Listing) => void = () => {}; onMode: (mode: string) => void = () => {};
  /** สวิตช์ของผู้ดูแล: จำไว้ในฐานข้อมูล รีสตาร์ตแล้วตลาดไม่เปิดเองกลางการซ่อม */
  setMode(mode: Config['marketMode']) { this.db.setSetting('market_mode', mode); this.mode = mode; this.onMode(mode); }
  constructor(db: Db, acc: Accounts, cfg: Config) {
    this.db = db; this.acc = acc; this.cfg = cfg; this.mode = (db.setting('market_mode') as Config['marketMode'] | undefined) ?? cfg.marketMode; const ch = (id: string) => acc.get(id)!.ch, escrow = (uid: string) => [...this.items.values()].find(l => l.item.uid === uid && l.status === 'ACTIVE');
    const accounts: LedgerAccounts = {
      getBalance: id => acc.get(id)?.ch.coin ?? 0, setBalance: (id, n) => { ch(id).coin = n; }, totalBalance: () => { acc.saveLive(); return db.totalCoin(); },
      hasItem: (id, uid) => escrow(uid)?.sellerId === id, canReceive: (id, uid) => { const l = escrow(uid); return !!l && !!acc.get(id) && room(ch(id), l.item); },
      transfer: (_from, to, uid) => { if (!addItem(ch(to).inv, structuredClone(escrow(uid)!.item))) throw new Error('bag full'); },
      snapshot: ids => { const old = ids.map(id => { const c = ch(id); return [c, c.coin, structuredClone(c.inv)] as const; }); return () => { for (const [c, coin, inv] of old) { c.coin = coin; c.inv = inv; } }; },
    };
    this.ledger = new MarketplaceLedger(cfg.rateMax, cfg.rateMs, { accounts, holdProceeds: true, lockTimeoutMs: cfg.lockMs, feeOf: l => feeOf(l.price, this.feeRate(l.sellerId)),
      commit: ({ listings, players, receipt, meta }) => db.tx(() => {
        const { a, idem } = meta as Meta; let net = 0;
        for (const id of players) acc.save(acc.get(id)!); if (receipt) db.saveReceipt(receipt);
        for (const q of listings) { const l = { ...this.items.get(q.id)!, status: q.status, fee: q.fee, buyerId: q.buyerId } as Listing; db.saveListing(l); this.log(q.status === 'SOLD' ? 'BUY' : q.status === 'CANCELLED' ? 'CANCEL' : 'CLAIM', l, a, q.status === 'SOLD' ? `seller=${l.sellerId}` : undefined); net += q.price - (q.fee ?? 0); }
        if (idem) db.saveIdem(a.id, idem.key, idem.op, JSON.stringify(idem.result(net)));
      }) });
    for (const l of db.openListings()) { this.items.set(l.id, l); this.ledger.createListing(this.view(l)); } for (const r of db.recentReceipts(864e5)) this.ledger.loadReceipt(r);
  }
  private view(l: Listing): LedgerListing { return { id: l.id, sellerId: l.sellerId, itemInstanceId: l.item.uid, price: l.price, status: l.status, fee: l.fee, flag: l.flag, holdUntil: l.holdUntil }; }
  private log(action: string, l: Listing, a: Actor, detail?: string) { this.db.audit({ at: Date.now(), actor: a.id, action, itemUid: l.item.uid, itemId: l.item.id, listing: l.id, price: l.price, fee: l.fee, ip: a.ip, session: a.session.slice(0, 12), flag: l.flag, detail }); }
  private sync(id: string) { const q = this.ledger.getListing(id), l = this.items.get(id); if (!l) return; if (!q) this.items.delete(id); else Object.assign(l, { status: q.status, fee: q.fee }); }
  feeRate(id: string) { const c = this.acc.get(id)?.ch; return c ? FEE * (1 - derive(c).feeCut) : FEE; }
  search(q: MarketQuery) { return this.mode === 'closed' ? { rows: [], total: 0, page: 0, pages: 1 } : queryListings(this.items.values(), q); }
  mine(id: string) { return [...this.items.values()].filter(l => l.sellerId === id && (l.status === 'ACTIVE' || l.status === 'SOLD')).sort((a, b) => b.at - a.at); }
  private gate(): Result | null { return this.mode === 'open' ? null : { ok: false, err: 'maintenance' }; }
  /** ทำครั้งเดียวต่อ (บัญชี, key): เก็บผลใน transaction เดียวกับการเปลี่ยนแปลง */
  private once(a: Actor, key: string, op: string, f: () => Result): Result {
    const old = this.db.idem(a.id, key); if (old) { if (old.op !== op) throw new IdempotencyKeyReuseError(); return { ...JSON.parse(old.result), replayed: true }; }
    this.ledger.checkRateLimit(a.id, Date.now()); return f();
  }
  sell(a: Actor, uid: string, qty: number, price: number, key: string): Result {
    const g = this.gate(); if (g) return g;
    return this.once(a, key, `sell:${uid}:${qty}:${price}`, () => {
      const acc = this.acc.get(a.id)!, c = acc.ch; if (!Number.isInteger(price) || price < 1 || price > MAX_PRICE) return { ok: false, err: 'bad_price' };
      if (this.mine(a.id).length >= MAX_LISTINGS) return { ok: false, err: 'too_many' };
      if (Object.values(c.equip).some(e => e?.uid === uid)) return { ok: false, err: 'equipped' }; if (this.mine(a.id).some(l => l.item.uid === uid && l.status === 'ACTIVE')) return { ok: false, err: 'pending' };
      const src = c.inv.find(i => i.uid === uid); if (src?.lock) return { ok: false, err: 'locked' };
      const now = Date.now(), times = (this.recent.get(a.id) ?? []).filter(t => t > now - 60_000); if (times.length >= 10) { this.db.audit({ at: now, actor: a.id, action: 'SELL_BLOCKED', itemId: src?.id, price, ip: a.ip, session: a.session.slice(0, 12), flag: 'LISTING_SPAM' }); throw new RateLimitError(); }
      const old = structuredClone(c.inv), item = takeItem(c.inv, uid, qty); if (!item) return { ok: false, err: 'no_item' };
      const ratio = price / Math.max(1, fairValue(item) * item.qty), low = ratio < 0.1 && fairValue(item) * item.qty >= 100, flag = low ? 'PRICE_LOW' : ratio > 20 ? 'PRICE_HIGH' : undefined;
      const l: Listing = { id: newUid(), sellerId: a.id, sellerName: c.name, item, price, at: now, status: 'ACTIVE', ...(flag ? { flag } : {}), ...(low ? { holdUntil: now + this.cfg.holdMs } : {}) }, r: Result = { ok: true, id: l.id, ...(low ? { held: true } : {}) };
      try { this.db.tx(() => { this.acc.save(acc); this.db.saveListing(l); this.db.saveIdem(a.id, key, `sell:${uid}:${qty}:${price}`, JSON.stringify(r)); this.log('SELL', l, a, `fair=${fairValue(item) * item.qty}`); }); } catch (e) { c.inv = old; throw e; }
      this.items.set(l.id, l); this.ledger.createListing(this.view(l)); times.push(now); this.recent.set(a.id, times); this.onChanged(a.id); return r;
    });
  }
  async buy(a: Actor, listingId: string, key: string): Promise<Result> {
    const done = this.ledger.getReceipt(a.id, key); if (!done) { const g = this.gate(); if (g) return g; }
    const r = await this.ledger.purchaseListing({ buyerId: a.id, listingId, idempotencyKey: key, meta: { a } satisfies Meta }); if (r.status === 'COMMITTED') { if (!r.replayed) { this.sync(listingId); this.onChanged(a.id); const l = this.items.get(listingId); if (l) this.onSold(l); } return { ok: true, status: 'COMMITTED', paid: r.paidAmount, replayed: r.replayed }; }
    const own = this.items.get(listingId)?.sellerId === a.id; return { ok: false, err: r.status === 'CONFLICT' ? own ? 'own_listing' : 'already_sold' : r.status === 'INSUFFICIENT_FUNDS' ? 'no_coin' : r.status === 'BAG_FULL' ? 'bag_full' : 'held' };
  }
  async cancel(a: Actor, listingId: string, key: string): Promise<Result> {
    const g = this.gate(); if (g) return g; const op = 'cancel:' + listingId, old = this.db.idem(a.id, key); if (old) { if (old.op !== op) throw new IdempotencyKeyReuseError(); return { ...JSON.parse(old.result), replayed: true }; }
    this.ledger.checkRateLimit(a.id, Date.now()); const s = await this.ledger.cancelListing({ sellerId: a.id, listingId, meta: { a, idem: { key, op, result: () => ({ ok: true }) } } satisfies Meta }); if (s !== 'CANCELLED') return { ok: false, err: s === 'BAG_FULL' ? 'bag_full' : 'already_sold' }; this.sync(listingId); this.onChanged(a.id); return { ok: true };
  }
  claim(a: Actor, key: string): Result {
    const g = this.gate(); if (g) return g;
    return this.once(a, key, 'claim', () => {
      const n = this.ledger.claimProceeds(a.id, { a, idem: { key, op: 'claim', result: coin => ({ ok: true, coin }) } } satisfies Meta); if (!n) return { ok: false, err: 'nothing' };
      for (const l of [...this.items.values()]) if (l.sellerId === a.id && l.status === 'SOLD') this.items.delete(l.id); this.onChanged(a.id); return { ok: true, coin: n };
    });
  }
}
