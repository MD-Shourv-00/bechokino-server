import type { ObjectId } from "mongodb";

export type PaymentRecordStatus = "pending" | "paid" | "failed";

/**
 * A verified Stripe payment record. One document per Checkout Session
 * (`stripeSessionId` is unique) so webhook retries and verify polls never
 * create duplicate records.
 */
export interface PaymentDocument {
  _id: ObjectId;
  orderId: ObjectId | string;
  buyerId: ObjectId | string;
  sellerId: ObjectId | string;
  /** Provider transaction reference (PaymentIntent id when available, else session id). */
  transactionId: string;
  /** Whole-unit amount in the order currency (same unit as `orders.amount`). */
  amount: number;
  currency: string;
  paymentMethod: string;
  /** Admin transaction views read this legacy alias of `paymentMethod`. */
  method: string;
  stripeSessionId: string;
  stripePaymentIntentId?: string;
  status: PaymentRecordStatus;
  gatewayResponse?: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentVerificationResult {
  verified: boolean;
  sessionId: string;
  orderId: string;
  payment: Record<string, unknown> | null;
  order: Record<string, unknown>;
}
