import type { RequestHandler } from "express";
import { ApiError } from "../utils/api-error.js";

/**
 * Require an approved seller. Must run after `authenticate` and
 * `authorize("seller")`.
 */
export const requireApprovedSeller: RequestHandler = (request, _response, next) => {
  const user = request.authenticatedUser;
  if (!user) {
    next(new ApiError(401, "Authentication is required."));
    return;
  }

  if (user.role !== "seller" || user.sellerStatus !== "approved") {
    next(new ApiError(403, "An approved seller account is required."));
    return;
  }

  next();
};
