import type { RequestHandler } from "express";
import { ApiError } from "../utils/api-error.js";

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const SWEEP_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Small in-memory fixed-window limiter. It is intentionally process-local
 * (sufficient for the single Express process used by this project); a shared
 * store would be needed for horizontally scaled deployments.
 */
export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const buckets = new Map<string, RateLimitBucket>();
  let lastSweepAt = Date.now();

  return (request, response, next) => {
    const now = Date.now();

    if (now - lastSweepAt >= SWEEP_INTERVAL_MS) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) {
          buckets.delete(key);
        }
      }
      lastSweepAt = now;
    }

    const key = request.ip ?? request.socket.remoteAddress ?? "unknown";
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.maxRequests - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    response.setHeader("RateLimit-Limit", String(options.maxRequests));
    response.setHeader("RateLimit-Remaining", String(remaining));
    response.setHeader("RateLimit-Reset", String(resetSeconds));

    if (bucket.count > options.maxRequests) {
      response.setHeader("Retry-After", String(resetSeconds));
      next(
        new ApiError(
          429,
          "Too many AI assistant requests. Please wait a moment and try again.",
        ),
      );
      return;
    }

    next();
  };
}
