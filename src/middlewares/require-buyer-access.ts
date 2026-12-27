import type { RequestHandler } from "express";
import { ApiError } from "../utils/api-error.js";

// `buyer` and `customer` are accepted for accounts created by the current
// signup UI and older data; `user`/`seller` are the canonical documented roles.
const BUYER_CAPABLE_ROLES = new Set(["user", "buyer", "customer", "seller"]);

export const requireBuyerAccess: RequestHandler = (request, _response, next) => {
  const user = request.authenticatedUser;
  if (!user) {
    next(new ApiError(401, "Authentication is required."));
    return;
  }

  if (!BUYER_CAPABLE_ROLES.has(user.role)) {
    next(new ApiError(403, "A buyer-capable account is required."));
    return;
  }

  next();
};
