// Marketplace types used by both the client and the server.
// shared/ must not import npm packages: the server CI job installs only server/.
export type CurrencyCode = "SKP_COIN";

export interface Listing {
  id: string;
  sellerId: string;
  itemInstanceId: string;
  price: number;
  status: "ACTIVE" | "SOLD" | "CANCELLED";
  buyerId?: string;
}

export interface PurchaseReceipt {
  idempotencyKey: string;
  listingId: string;
  buyerId: string;
  status: "COMMITTED" | "CONFLICT" | "INSUFFICIENT_FUNDS";
  replayed: boolean;
  paidAmount: number;
}
