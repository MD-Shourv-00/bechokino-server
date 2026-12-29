import Stripe from "stripe";
import { ApiError } from "../utils/api-error.js";
let stripeClient = null;
/** Lazily create the Stripe client from the server-only test-mode secret key. */
export function getStripeClient() {
    const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secretKey) {
        throw new ApiError(503, "Payment service is not configured.");
    }
    if (!stripeClient) {
        stripeClient = new Stripe(secretKey);
    }
    return stripeClient;
}
/**
 * Presentment currency used for Stripe Checkout. Listings are priced in BDT;
 * the owner can override the currency through `STRIPE_CURRENCY` if their
 * Stripe account does not support BDT as a presentment currency.
 */
export function getStripeCurrency() {
    const configured = process.env.STRIPE_CURRENCY?.trim().toLowerCase();
    return configured || "bdt";
}
/** Server-only Stripe webhook signing secret used to verify raw event payloads. */
export function getStripeWebhookSecret() {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!secret) {
        throw new ApiError(503, "Payment verification is not configured.");
    }
    return secret;
}
/** Client origin used to build Stripe Checkout success/cancel redirect URLs. */
export function getClientBaseUrl() {
    for (const entry of [process.env.CLIENT_URL, process.env.BETTER_AUTH_URL]) {
        for (const piece of (entry ?? "").split(",")) {
            const candidate = piece.trim();
            if (!candidate)
                continue;
            try {
                const url = new URL(candidate);
                if (url.protocol === "https:" || url.protocol === "http:") {
                    return url.origin;
                }
            }
            catch {
                // Ignore malformed entries and try the next configured origin.
            }
        }
    }
    throw new ApiError(503, "Payment redirect URL is not configured.");
}
const ZERO_DECIMAL_CURRENCIES = new Set([
    "bif",
    "clp",
    "djf",
    "gnf",
    "jpy",
    "kmf",
    "krw",
    "mga",
    "pyg",
    "rwf",
    "ugx",
    "vnd",
    "vuv",
    "xaf",
    "xof",
    "xpf",
]);
const THREE_DECIMAL_CURRENCIES = new Set(["bhd", "jod", "kwd", "omr", "tnd"]);
/** Convert a whole-unit listing price into Stripe's smallest currency unit. */
export function toStripeMinorUnits(amount, currency) {
    if (ZERO_DECIMAL_CURRENCIES.has(currency)) {
        return Math.round(amount);
    }
    if (THREE_DECIMAL_CURRENCIES.has(currency)) {
        return Math.round(amount * 1000);
    }
    return Math.round(amount * 100);
}
