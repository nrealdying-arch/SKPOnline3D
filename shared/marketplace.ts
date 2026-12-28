// Marketplace types used by both the client and the server.
// shared/ must not import npm packages: the server CI job installs only server/.
export type CurrencyCode = "SKP_COIN";

export interface Listing {
  id: string;
  sellerId: string;
  itemInstanceId: string;
  price: number;
  /** CLAIMED: sold, and the seller has collected the coins. */
  status: "ACTIVE" | "SOLD" | "CANCELLED" | "CLAIMED";
  buyerId?: string;
  /** Marketplace fee taken from the price when the listing was sold. */
  fee?: number;
  /** Set by the price guard. The listing cannot be bought before holdUntil (ms). */
  flag?: string;
  holdUntil?: number;
}

export interface PurchaseReceipt {
  idempotencyKey: string;
  listingId: string;
  buyerId: string;
  status: "COMMITTED" | "CONFLICT" | "INSUFFICIENT_FUNDS" | "BAG_FULL" | "HELD";
  replayed: boolean;
  paidAmount: number;
}
