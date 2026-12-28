import type { RequestHandler } from "express";
import { ApiError } from "../utils/api-error.js";

export const requireAdmin: RequestHandler = (request, _response, next) => {
  const user = request.authenticatedUser;
  if (!user) {
    next(new ApiError(401, "Authentication is required."));
    return;
  }

  if (user.role !== "admin") {
    next(new ApiError(403, "An administrator account is required."));
    return;
  }

  next();
};
