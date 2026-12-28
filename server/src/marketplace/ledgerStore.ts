import type { Listing, PurchaseReceipt } from "../../../shared/marketplace.ts";

export type { CurrencyCode, Listing, PurchaseReceipt } from "../../../shared/marketplace.ts";

export class RateLimitError extends Error {
  readonly code = "RATE_LIMITED";
  constructor(message = "Too many requests") {
    super(message);
  }
}

export class IdempotencyKeyReuseError extends Error {
  readonly code = "IDEMPOTENCY_KEY_REUSED";
  constructor(message = "Idempotency key was already used for another listing") {
    super(message);
  }
}

export class LockTimeoutError extends Error {
  readonly code = "LOCK_TIMEOUT";
  constructor(message = "The listing is busy, try again") {
    super(message);
  }
}

/** Where coins and items really live. The game plugs in its characters here. */
export interface LedgerAccounts {
  getBalance(playerId: string): number;
  setBalance(playerId: string, amount: number): void;
  hasItem(playerId: string, itemInstanceId: string): boolean;
  /** False when the player's bag cannot take the item. */
  canReceive(playerId: string, itemInstanceId: string): boolean;
  transfer(fromId: string, toId: string, itemInstanceId: string): void;
  /** Returns a function that puts these players back exactly as they are now. */
  snapshot(playerIds: string[]): () => void;
  totalBalance(): number;
}

export class MemoryAccounts implements LedgerAccounts {
  private readonly balances = new Map<string, number>();
  private readonly inventories = new Map<string, Set<string>>();
  getBalance(playerId: string): number {
    return this.balances.get(playerId) ?? 0;
  }
  setBalance(playerId: string, amount: number): void {
    this.balances.set(playerId, amount);
  }
  hasItem(playerId: string, itemInstanceId: string): boolean {
    return this.inventories.get(playerId)?.has(itemInstanceId) ?? false;
  }
  canReceive(): boolean {
    return true;
  }
  grant(playerId: string, itemInstanceId: string): void {
    const bag = this.inventories.get(playerId) ?? new Set<string>();
    bag.add(itemInstanceId);
    this.inventories.set(playerId, bag);
  }
  transfer(fromId: string, toId: string, itemInstanceId: string): void {
    this.inventories.get(fromId)?.delete(itemInstanceId);
    this.grant(toId, itemInstanceId);
  }
  snapshot(playerIds: string[]): () => void {
    const old = playerIds.map((id) => [id, this.balances.get(id), new Set(this.inventories.get(id))] as const);
    return () => {
      for (const [id, balance, bag] of old) {
        if (balance === undefined) this.balances.delete(id);
        else this.balances.set(id, balance);
        this.inventories.set(id, bag);
      }
    };
  }
  totalBalance(): number {
    let sum = 0;
    for (const v of this.balances.values()) sum += v;
    return sum;
  }
}

export interface LedgerOptions {
  accounts?: LedgerAccounts;
  /** Fee in SKP_COIN taken from the price. It leaves the economy. */
  feeOf?: (listing: Listing) => number;
  /** Keep the seller's coins with the listing until claimProceeds() is called. */
  holdProceeds?: boolean;
  /**
   * Writes the finished change to the database, in one transaction.
   * If it throws, the ledger goes back to the state before the change.
   */
  commit?: (change: { listings: Listing[]; players: string[]; receipt?: PurchaseReceipt; meta?: unknown }) => void;
  lockTimeoutMs?: number;
}

const RECEIPT_CAP = 20_000;

/**
 * Marketplace ledger for one server process. The lock works inside one process only.
 * To run several processes, use a database transaction with row locks (FOR UPDATE)
 * and a unique constraint on (buyer_id, idempotency_key) instead of withListingLock.
 */
export class MarketplaceLedger {
  private readonly accounts: LedgerAccounts;
  private readonly listings = new Map<string, Listing>();
  private readonly receipts = new Map<string, PurchaseReceipt>();
  private readonly listingLocks = new Map<string, Promise<unknown>>();
  private readonly rateBuckets = new Map<string, number[]>();
  private fees = 0;

  constructor(
    private readonly rateLimitMaxReq = Number(process.env.RATE_LIMIT_MAX_REQ ?? "20"),
    private readonly rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? "1000"),
    private readonly options: LedgerOptions = {},
  ) {
    this.accounts = options.accounts ?? new MemoryAccounts();
  }

  setBalance(playerId: string, amount: number): void {
    this.accounts.setBalance(playerId, amount);
  }

  getBalance(playerId: string): number {
    return this.accounts.getBalance(playerId);
  }

  grantItem(playerId: string, itemInstanceId: string): void {
    if (!(this.accounts instanceof MemoryAccounts)) throw new Error("grantItem is for the in-memory ledger only");
    this.accounts.grant(playerId, itemInstanceId);
  }

  hasItem(playerId: string, itemInstanceId: string): boolean {
    return this.accounts.hasItem(playerId, itemInstanceId);
  }

  createListing(listing: Listing): void {
    // A negative price would move coins from the seller to the buyer.
    if (!Number.isSafeInteger(listing.price) || listing.price <= 0) {
      throw new RangeError("Listing price must be a positive whole number of SKP_COIN");
    }
    this.listings.set(listing.id, { ...listing });
  }

  getListing(listingId: string): Listing | undefined {
    const l = this.listings.get(listingId);
    return l ? { ...l } : undefined;
  }

  allListings(): Listing[] {
    return [...this.listings.values()].map((l) => ({ ...l }));
  }

  /** Coins held by players, plus sold coins that wait for the seller to collect them. */
  totalSystemCurrency(): number {
    let sum = this.accounts.totalBalance();
    if (this.options.holdProceeds) {
      for (const l of this.listings.values()) if (l.status === "SOLD") sum += l.price - (l.fee ?? 0);
    }
    return sum;
  }

  /** Fees taken since this ledger started. totalSystemCurrency() + feesTaken() stays constant. */
  feesTaken(): number {
    return this.fees;
  }

  /** Puts back a receipt from the database after a restart. */
  loadReceipt(receipt: PurchaseReceipt): void {
    this.receipts.set(JSON.stringify([receipt.buyerId, receipt.idempotencyKey]), { ...receipt, replayed: false });
  }

  getReceipt(buyerId: string, idempotencyKey: string): PurchaseReceipt | undefined {
    const r = this.receipts.get(JSON.stringify([buyerId, idempotencyKey]));
    return r ? { ...r, replayed: true } : undefined;
  }

  checkRateLimit(actorId: string, nowMs: number): void {
    const cutoff = nowMs - this.rateLimitWindowMs;
    const prev = (this.rateBuckets.get(actorId) ?? []).filter((t) => t > cutoff);
    if (prev.length >= this.rateLimitMaxReq) {
      this.rateBuckets.set(actorId, prev);
      throw new RateLimitError(`Rate limit exceeded for ${actorId}`);
    }
    prev.push(nowMs);
    this.rateBuckets.set(actorId, prev);
    if (this.rateBuckets.size > 5000) {
      for (const [k, v] of this.rateBuckets) if ((v.at(-1) ?? 0) <= cutoff) this.rateBuckets.delete(k);
    }
  }

  private async withListingLock<T>(listingId: string, fn: () => Promise<T> | T): Promise<T> {
    const prev = this.listingLocks.get(listingId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const next = prev.then(() => gate);
    this.listingLocks.set(listingId, next);

    let timer: NodeJS.Timeout | undefined;
    const limit = this.options.lockTimeoutMs ?? 5000;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new LockTimeoutError()), limit);
    });
    try {
      await Promise.race([prev, late]);
      return await fn();
    } finally {
      clearTimeout(timer);
      release();
      if (this.listingLocks.get(listingId) === next) {
        this.listingLocks.delete(listingId);
      }
    }
  }

  /** Keys belong to one buyer, so a buyer can never read another buyer's receipt. */
  private replay(receiptKey: string, listingId: string): PurchaseReceipt | undefined {
    const receipt = this.receipts.get(receiptKey);
    if (!receipt) return undefined;
    if (receipt.listingId !== listingId) throw new IdempotencyKeyReuseError();
    return { ...receipt, replayed: true };
  }

  /** Runs a change and its database write as one step: either both happen or neither does. */
  private atomic(listing: Listing, players: string[], receipt: PurchaseReceipt | undefined, meta: unknown, apply: () => void): void {
    const undo = this.accounts.snapshot(players);
    const before = this.listings.get(listing.id);
    const fees = this.fees;
    try {
      apply();
      this.listings.set(listing.id, listing);
      this.options.commit?.({ listings: [listing], players, receipt, meta });
    } catch (error) {
      undo();
      this.fees = fees;
      if (before) this.listings.set(listing.id, before);
      else this.listings.delete(listing.id);
      throw error;
    }
  }

  async purchaseListing(params: {
    buyerId: string;
    listingId: string;
    idempotencyKey: string;
    nowMs?: number;
    /** Passed on to commit(), for example who made the request. */
    meta?: unknown;
  }): Promise<PurchaseReceipt> {
    const { buyerId, listingId, idempotencyKey } = params;
    const nowMs = params.nowMs ?? Date.now();
    this.checkRateLimit(buyerId, nowMs);

    const receiptKey = JSON.stringify([buyerId, idempotencyKey]);
    const existing = this.replay(receiptKey, listingId);
    if (existing) return existing;

    // The callback has no await, so its checks and writes happen as one step.
    return this.withListingLock(listingId, () => {
      const afterLock = this.replay(receiptKey, listingId);
      if (afterLock) return afterLock;

      const make = (status: PurchaseReceipt["status"], paidAmount: number): PurchaseReceipt => ({
        idempotencyKey,
        listingId,
        buyerId,
        status,
        replayed: false,
        paidAmount,
      });
      const finish = (receipt: PurchaseReceipt): PurchaseReceipt => {
        this.receipts.set(receiptKey, receipt);
        if (this.receipts.size > RECEIPT_CAP) this.receipts.delete(this.receipts.keys().next().value!);
        return { ...receipt };
      };

      const listing = this.listings.get(listingId);
      if (
        !listing ||
        listing.status !== "ACTIVE" ||
        listing.sellerId === buyerId ||
        !this.hasItem(listing.sellerId, listing.itemInstanceId)
      ) {
        return finish(make("CONFLICT", 0));
      }
      if (listing.holdUntil && listing.holdUntil > nowMs) return finish(make("HELD", 0));

      const buyerBalance = this.getBalance(buyerId);
      if (buyerBalance < listing.price) return finish(make("INSUFFICIENT_FUNDS", 0));
      if (!this.accounts.canReceive(buyerId, listing.itemInstanceId)) return finish(make("BAG_FULL", 0));

      const receipt = make("COMMITTED", listing.price);
      const fee = Math.max(0, Math.min(listing.price, this.options.feeOf?.(listing) ?? 0));
      const sold: Listing = { ...listing, status: "SOLD", buyerId, ...(fee ? { fee } : {}) };
      const players = this.options.holdProceeds ? [buyerId] : [buyerId, listing.sellerId];
      this.atomic(sold, players, receipt, params.meta, () => {
        this.accounts.setBalance(buyerId, buyerBalance - listing.price);
        if (!this.options.holdProceeds) {
          this.accounts.setBalance(listing.sellerId, this.getBalance(listing.sellerId) + listing.price - fee);
        }
        this.accounts.transfer(listing.sellerId, buyerId, listing.itemInstanceId);
        this.fees += fee;
      });
      return finish(receipt);
    });
  }

  /** Uses the same lock as purchaseListing, so a cancel and a buy cannot both win. */
  async cancelListing(params: { sellerId: string; listingId: string; meta?: unknown }): Promise<"CANCELLED" | "CONFLICT" | "BAG_FULL"> {
    const { sellerId, listingId } = params;
    return this.withListingLock(listingId, () => {
      const listing = this.listings.get(listingId);
      if (!listing || listing.status !== "ACTIVE" || listing.sellerId !== sellerId) return "CONFLICT" as const;
      if (this.options.holdProceeds && !this.accounts.canReceive(sellerId, listing.itemInstanceId)) return "BAG_FULL" as const;
      this.atomic({ ...listing, status: "CANCELLED" }, [sellerId], undefined, params.meta, () => {
        // With escrow the item goes back from the listing to the seller's bag.
        if (this.options.holdProceeds) this.accounts.transfer(sellerId, sellerId, listing.itemInstanceId);
      });
      this.listings.delete(listingId);
      return "CANCELLED" as const;
    });
  }

  /** Pays out every sold listing of this seller. Returns the coins paid. */
  claimProceeds(sellerId: string, meta?: unknown): number {
    const sold = [...this.listings.values()].filter((l) => l.sellerId === sellerId && l.status === "SOLD");
    if (!sold.length || !this.options.holdProceeds) return 0;
    const net = sold.reduce((n, l) => n + l.price - (l.fee ?? 0), 0);
    const undo = this.accounts.snapshot([sellerId]);
    const done = sold.map((l): Listing => ({ ...l, status: "CLAIMED" }));
    try {
      this.accounts.setBalance(sellerId, this.getBalance(sellerId) + net);
      this.options.commit?.({ listings: done, players: [sellerId], meta });
    } catch (error) {
      undo();
      throw error;
    }
    for (const l of sold) this.listings.delete(l.id);
    return net;
  }
}
