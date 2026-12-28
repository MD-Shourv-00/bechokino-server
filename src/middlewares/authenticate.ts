import type { RequestHandler } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { ObjectId } from "mongodb";
import { getAuth } from "../config/auth.js";
import { getDatabase } from "../config/db.js";
import type { SellerUserDocument } from "../modules/seller/seller.interface.js";
import { ApiError } from "../utils/api-error.js";

function idCandidates(id: string): Array<ObjectId | string> {
  if (/^[\da-f]{24}$/i.test(id)) {
    return [new ObjectId(id), id];
  }
  return [id];
}

/**
 * Validate the Better Auth session cookie with Better Auth's server-side
 * session API, then reload the current user from MongoDB for fresh role,
 * seller approval and ban state. Never trusts client supplied identity.
 */
export const authenticate: RequestHandler = async (request, _response, next) => {
  try {
    let auth: ReturnType<typeof getAuth>;
    try {
      auth = getAuth();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "Authentication service is not configured.");
    }

    let session: Awaited<ReturnType<typeof auth.api.getSession>>;
    try {
      session = await auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
      });
    } catch {
      throw new ApiError(401, "The session is invalid or has expired.");
    }

    if (!session?.user?.id) {
      throw new ApiError(401, "Authentication is required.");
    }

    const user = await getDatabase()
      .collection<SellerUserDocument>("users")
      .findOne({ _id: { $in: idCandidates(session.user.id) } });

    if (!user) {
      throw new ApiError(401, "The account for this session was not found.");
    }

    if (user.isBan === true || user.isBanned === true) {
      throw new ApiError(403, "This account is not permitted to access this resource.");
    }

    request.authenticatedUser = {
      id: String(user._id),
      role: typeof user.role === "string" ? user.role : "",
      sellerStatus: typeof user.sellerStatus === "string" ? user.sellerStatus : null,
    };

    next();
  } catch (error) {
    next(error);
  }
};
