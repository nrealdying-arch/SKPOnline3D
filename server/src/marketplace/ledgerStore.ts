import type { Listing, PurchaseReceipt } from "../../../shared/marketplace.js";

export type { CurrencyCode, Listing, PurchaseReceipt } from "../../../shared/marketplace.js";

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

/**
 * In-memory ledger for development and tests. The lock works inside one process only.
 * A real database needs a transaction with row locks (FOR UPDATE) and a unique
 * constraint on (buyer_id, idempotency_key) instead of withListingLock.
 */
export class MarketplaceLedger {
  private readonly balances = new Map<string, number>();
  private readonly inventories = new Map<string, Set<string>>();
  private readonly listings = new Map<string, Listing>();
  private readonly receipts = new Map<string, PurchaseReceipt>();
  private readonly listingLocks = new Map<string, Promise<unknown>>();
  private readonly rateBuckets = new Map<string, number[]>();

  constructor(
    private readonly rateLimitMaxReq = Number(process.env.RATE_LIMIT_MAX_REQ ?? "20"),
    private readonly rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? "1000"),
  ) {}

  setBalance(playerId: string, amount: number): void {
    this.balances.set(playerId, amount);
  }

  getBalance(playerId: string): number {
    return this.balances.get(playerId) ?? 0;
  }

  grantItem(playerId: string, itemInstanceId: string): void {
    const bag = this.inventories.get(playerId) ?? new Set<string>();
    bag.add(itemInstanceId);
    this.inventories.set(playerId, bag);
  }

  hasItem(playerId: string, itemInstanceId: string): boolean {
    return this.inventories.get(playerId)?.has(itemInstanceId) ?? false;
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

  totalSystemCurrency(): number {
    let sum = 0;
    for (const v of this.balances.values()) sum += v;
    return sum;
  }

  private checkRateLimit(actorId: string, nowMs: number): void {
    const cutoff = nowMs - this.rateLimitWindowMs;
    const prev = (this.rateBuckets.get(actorId) ?? []).filter((t) => t > cutoff);
    if (prev.length >= this.rateLimitMaxReq) {
      this.rateBuckets.set(actorId, prev);
      throw new RateLimitError(`Rate limit exceeded for ${actorId}`);
    }
    prev.push(nowMs);
    this.rateBuckets.set(actorId, prev);
  }

  private async withListingLock<T>(listingId: string, fn: () => Promise<T> | T): Promise<T> {
    const prev = this.listingLocks.get(listingId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const next = prev.then(() => gate);
    this.listingLocks.set(listingId, next);

    await prev;
    try {
      return await fn();
    } finally {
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

  async purchaseListing(params: {
    buyerId: string;
    listingId: string;
    idempotencyKey: string;
    nowMs?: number;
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

      const finish = (status: PurchaseReceipt["status"], paidAmount: number): PurchaseReceipt => {
        const receipt: PurchaseReceipt = {
          idempotencyKey,
          listingId,
          buyerId,
          status,
          replayed: false,
          paidAmount,
        };
        this.receipts.set(receiptKey, receipt);
        return { ...receipt };
      };

      const listing = this.listings.get(listingId);
      if (
        !listing ||
        listing.status !== "ACTIVE" ||
        listing.sellerId === buyerId ||
        !this.hasItem(listing.sellerId, listing.itemInstanceId)
      ) {
        return finish("CONFLICT", 0);
      }

      const buyerBalance = this.getBalance(buyerId);
      if (buyerBalance < listing.price) return finish("INSUFFICIENT_FUNDS", 0);

      this.balances.set(buyerId, buyerBalance - listing.price);
      this.balances.set(listing.sellerId, this.getBalance(listing.sellerId) + listing.price);
      this.inventories.get(listing.sellerId)?.delete(listing.itemInstanceId);
      this.grantItem(buyerId, listing.itemInstanceId);
      this.listings.set(listingId, { ...listing, status: "SOLD", buyerId });
      return finish("COMMITTED", listing.price);
    });
  }
}
