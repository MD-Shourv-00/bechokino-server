import Stripe from "stripe";
import { MongoServerError, ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import { getStripeClient, toStripeMinorUnits } from "../../config/stripe.js";
import type { AuthenticatedPrincipal } from "../../types/auth.js";
import { ApiError } from "../../utils/api-error.js";
import { getBuyerOrder } from "../buyer/buyer.service.js";
import type { SellerOrderDocument } from "../seller/seller.interface.js";
import type { PaymentDocument, PaymentRecordStatus, PaymentVerificationResult } from "./payments.interface.js";

const SESSION_ID_PATTERN = /^cs_(test|live)_[A-Za-z0-9]+$/;

let paymentIndexPromise: Promise<string[]> | null = null;

function idCandidates(id: string): Array<ObjectId | string> {
  return /^[\da-f]{24}$/i.test(id) ? [new ObjectId(id), id] : [id];
}

function idString(id: ObjectId | string): string {
  return id instanceof ObjectId ? id.toHexString() : id;
}

function toIso(value: Date | undefined): string | null {
  return value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null;
}

function isDuplicateKey(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

/** Ensure one payment record per Checkout Session, even under concurrent webhooks. */
async function ensurePaymentIndexes(): Promise<void> {
  if (!paymentIndexPromise) {
    const payments = getDatabase().collection<PaymentDocument>("payments");
    paymentIndexPromise = Promise.all([
      payments.createIndex(
        { stripeSessionId: 1 },
        {
          unique: true,
          name: "payments_stripe_session_unique",
          partialFilterExpression: { stripeSessionId: { $type: "string" } },
        },
      ),
      payments.createIndex({ transactionId: 1 }, { name: "payments_transaction_id" }),
      payments.createIndex({ orderId: 1, status: 1 }, { name: "payments_order_status" }),
    ]).catch((error: unknown) => {
      paymentIndexPromise = null;
      throw error;
    });
  }
  await paymentIndexPromise;
}

export function paymentDto(payment: PaymentDocument): Record<string, unknown> {
  return {
    id: idString(payment._id),
    orderId: idString(payment.orderId),
    transactionId: payment.transactionId,
    amount: payment.amount,
    currency: payment.currency,
    paymentMethod: payment.paymentMethod,
    status: payment.status,
    stripeSessionId: payment.stripeSessionId,
    stripePaymentIntentId: payment.stripePaymentIntentId ?? null,
    createdAt: toIso(payment.createdAt),
    updatedAt: toIso(payment.updatedAt),
  };
}

function paymentIntentId(session: Stripe.Checkout.Session): string | undefined {
  const intent = session.payment_intent;
  if (typeof intent === "string" && intent.length > 0) return intent;
  if (intent && typeof intent === "object" && typeof intent.id === "string") return intent.id;
  return undefined;
}

function paymentMethod(session: Stripe.Checkout.Session): string {
  const types = Array.isArray(session.payment_method_types) ? session.payment_method_types : [];
  return types[0] ?? "card";
}

type ReconcileOutcome =
  | { ignored: true; reason: string }
  | { ignored: false; paid: boolean; orderId: string; payment: PaymentDocument };

/**
 * Verify a Stripe Checkout Session against the order in MongoDB and persist
 * the outcome. Safe to call repeatedly from both the webhook and the buyer's
 * verify poll: payment records are upserted per session and the order is only
 * promoted from `pending` to `confirmed` + `paid` by a conditional update.
 */
async function reconcileCheckoutSession(
  session: Stripe.Checkout.Session,
): Promise<ReconcileOutcome> {
  if (!session.id) {
    return { ignored: true, reason: "Checkout session has no id." };
  }

  const orderId = session.metadata?.orderId ?? session.client_reference_id ?? "";
  if (!/^[\da-f]{24}$/i.test(orderId)) {
    return { ignored: true, reason: "Checkout session is not linked to a valid order." };
  }

  const db = getDatabase();
  const order = await db
    .collection<SellerOrderDocument>("orders")
    .findOne({ _id: { $in: idCandidates(orderId) } });
  if (!order) {
    return { ignored: true, reason: "Order referenced by the checkout session was not found." };
  }

  const metadataBuyerId = session.metadata?.buyerId;
  const metadataSellerId = session.metadata?.sellerId;
  if (metadataBuyerId && metadataBuyerId !== idString(order.buyerId)) {
    return { ignored: true, reason: "Checkout session buyer does not match the order." };
  }
  if (metadataSellerId && metadataSellerId !== idString(order.sellerId)) {
    return { ignored: true, reason: "Checkout session seller does not match the order." };
  }

  const currency = (session.currency ?? "").toLowerCase();
  const amountTotal = typeof session.amount_total === "number" ? session.amount_total : null;
  const paid = session.payment_status === "paid";
  const amountMatches =
    currency.length > 0 &&
    amountTotal !== null &&
    amountTotal === toStripeMinorUnits(order.amount, currency);

  const sessionStatus = session.status;
  let recordStatus: PaymentRecordStatus;
  if (paid && amountMatches) {
    recordStatus = "paid";
  } else if (paid && !amountMatches) {
    // Never mark an order paid when Stripe's captured amount/currency differs.
    recordStatus = "failed";
  } else if (sessionStatus === "expired") {
    recordStatus = "failed";
  } else {
    recordStatus = "pending";
  }

  const now = new Date();
  const intentId = paymentIntentId(session);
  const method = paymentMethod(session);
  const transactionId = intentId ?? session.id;
  const gatewayResponse = {
    sessionStatus,
    paymentStatus: session.payment_status,
    amountTotal,
    currency,
    livemode: session.livemode === true,
  };

  const payments = db.collection<PaymentDocument>("payments");
  await ensurePaymentIndexes();

  let existing = await payments.findOne({ stripeSessionId: session.id });
  if (!existing) {
    const document: PaymentDocument = {
      _id: new ObjectId(),
      orderId: order._id,
      buyerId: order.buyerId,
      sellerId: order.sellerId,
      transactionId,
      amount: order.amount,
      currency: currency || "usd",
      paymentMethod: method,
      method,
      stripeSessionId: session.id,
      ...(intentId ? { stripePaymentIntentId: intentId } : {}),
      status: recordStatus,
      gatewayResponse,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await payments.insertOne(document);
      existing = document;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      // Another webhook/verify request inserted first; load and update it.
      existing = await payments.findOne({ stripeSessionId: session.id });
      if (!existing) throw error;
    }
  }

  if (existing) {
    // A paid record is terminal here: late failed/expired events must never downgrade it.
    const nextStatus: PaymentRecordStatus =
      existing.status === "paid" ? "paid" : recordStatus;
    const setFields: Partial<PaymentDocument> = {
      status: nextStatus,
      transactionId,
      paymentMethod: method,
      method,
      gatewayResponse,
      updatedAt: now,
      ...(intentId ? { stripePaymentIntentId: intentId } : {}),
    };
    await payments.updateOne(
      { _id: existing._id },
      { $set: setFields },
    );
    existing = { ...existing, ...setFields } as PaymentDocument;
  }

  const payment = existing;
  const verifiedPaid = recordStatus === "paid";

  if (verifiedPaid) {
    // Only the server-verified Stripe outcome can promote an unpaid order.
    await db.collection<SellerOrderDocument>("orders").updateOne(
      {
        _id: order._id,
        status: "pending",
        paymentStatus: { $in: ["unpaid", "failed"] },
      },
      {
        $set: {
          status: "confirmed",
          paymentStatus: "paid",
          updatedAt: now,
        },
      },
    );
  } else if (recordStatus === "failed") {
    await db.collection<SellerOrderDocument>("orders").updateOne(
      {
        _id: order._id,
        status: "pending",
        paymentStatus: "unpaid",
      },
      { $set: { paymentStatus: "failed", updatedAt: now } },
    );
  }

  return { ignored: false, paid: verifiedPaid, orderId: idString(order._id), payment };
}

/** Process a signature-verified Stripe webhook event. */
export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  const sessionEvents = new Set([
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed",
    "checkout.session.expired",
  ]);
  if (!sessionEvents.has(event.type)) return;

  const session = event.data.object as Stripe.Checkout.Session;
  const outcome = await reconcileCheckoutSession(session);
  if (outcome.ignored) {
    console.warn(`Stripe webhook ${event.type} ignored: ${outcome.reason}`);
  }
}

/**
 * Reconcile a Checkout Session on behalf of its buyer by asking Stripe for the
 * authoritative session state. The browser only supplies the session id; the
 * order is updated exclusively from Stripe's response.
 */
export async function verifyCheckoutSession(
  buyer: AuthenticatedPrincipal,
  sessionId: string,
): Promise<PaymentVerificationResult> {
  const trimmed = sessionId.trim();
  if (!SESSION_ID_PATTERN.test(trimmed) || trimmed.length > 255) {
    throw new ApiError(400, "sessionId is not a valid Stripe Checkout Session id.");
  }

  const stripe = getStripeClient();
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(trimmed);
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) {
      throw new ApiError(404, "Checkout session not found.");
    }
    if (error instanceof ApiError) throw error;
    console.error("Stripe Checkout Session retrieval failed.");
    throw new ApiError(502, "Could not verify the payment with Stripe. Please try again.");
  }

  const orderId = session.metadata?.orderId ?? session.client_reference_id ?? "";
  if (!/^[\da-f]{24}$/i.test(orderId)) {
    throw new ApiError(404, "Checkout session is not linked to an order.");
  }

  const order = await getDatabase()
    .collection<SellerOrderDocument>("orders")
    .findOne({
      _id: { $in: idCandidates(orderId) },
      buyerId: { $in: idCandidates(buyer.id) },
    });
  if (!order) {
    throw new ApiError(404, "Order not found.");
  }

  const outcome = await reconcileCheckoutSession(session);
  if (outcome.ignored) {
    throw new ApiError(409, outcome.reason);
  }

  const orderDto = await getBuyerOrder(buyer, outcome.orderId);
  return {
    verified: outcome.paid,
    sessionId: session.id,
    orderId: outcome.orderId,
    payment: paymentDto(outcome.payment),
    order: orderDto,
  };
}
