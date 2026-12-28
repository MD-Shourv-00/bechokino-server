import type { RequestHandler } from "express";
import { ApiError } from "../utils/api-error.js";

export const USER_ROLES = ["buyer", "seller", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export function isUserRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}

/**
 * Require the authenticated principal to hold one of the given canonical
 * roles. Must run after `authenticate`.
 */
export function authorize(...roles: UserRole[]): RequestHandler {
  return (request, _response, next) => {
    const user = request.authenticatedUser;
    if (!user) {
      next(new ApiError(401, "Authentication is required."));
      return;
    }

    if (!roles.includes(user.role as UserRole)) {
      next(new ApiError(403, "You do not have permission to access this resource."));
      return;
    }

    next();
  };
}
