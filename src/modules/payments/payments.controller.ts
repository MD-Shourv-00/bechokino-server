import type { Request, RequestHandler, Response } from "express";
import type Stripe from "stripe";
import { getStripeClient, getStripeWebhookSecret } from "../../config/stripe.js";
import type { AuthenticatedPrincipal } from "../../types/auth.js";
import { ApiError } from "../../utils/api-error.js";
import * as paymentsService from "./payments.service.js";

function currentBuyer(request: Request): AuthenticatedPrincipal {
  if (!request.authenticatedUser) {
    throw new ApiError(401, "Authentication is required.");
  }
  return request.authenticatedUser;
}

function sendSuccess(response: Response, message: string, data: unknown): void {
  response.json({ success: true, message, data });
}

/**
 * Stripe webhook. The raw request body is mounted in `app.ts` before the JSON
 * parser so the signature is checked against the exact bytes Stripe signed.
 */
export const handleWebhook: RequestHandler = async (request, response) => {
  const signature = request.headers["stripe-signature"];
  if (typeof signature !== "string" || signature.trim().length === 0) {
    throw new ApiError(400, "Missing Stripe signature.");
  }

  const rawBody: unknown = request.body;
  if (!Buffer.isBuffer(rawBody)) {
    throw new ApiError(400, "Webhook body must be raw JSON.");
  }

  const webhookSecret = getStripeWebhookSecret();
  let event: Stripe.Event;
  try {
    event = getStripeClient().webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Invalid Stripe webhook signature.");
  }

  await paymentsService.handleStripeEvent(event);
  response.json({ received: true });
};

export const verifyCheckoutSession: RequestHandler = async (request, response) => {
  const rawSessionId: unknown = request.params.sessionId;
  if (typeof rawSessionId !== "string" || rawSessionId.length === 0) {
    throw new ApiError(400, "sessionId is required.");
  }
  const result = await paymentsService.verifyCheckoutSession(
    currentBuyer(request),
    rawSessionId,
  );
  sendSuccess(
    response,
    result.verified
      ? "Payment verified and order confirmed."
      : "Payment has not been completed yet.",
    result,
  );
};
