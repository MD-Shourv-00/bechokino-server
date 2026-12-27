import { createRemoteJWKSet, jwtVerify } from "jose";
import type { RequestHandler } from "express";
import { ObjectId } from "mongodb";
import { getDatabase } from "../config/db.js";
import type { SellerUserDocument } from "../modules/seller/seller.interface.js";
import { ApiError } from "../utils/api-error.js";

let configuredJwksUrl: string | null = null;
let remoteJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getRemoteJwks(): ReturnType<typeof createRemoteJWKSet> {
  const authBaseUrl = process.env.BETTER_AUTH_URL?.trim();
  if (!authBaseUrl) {
    throw new ApiError(503, "Authentication service is not configured.");
  }

  let jwksUrl: URL;
  try {
    jwksUrl = new URL("/api/auth/jwks", authBaseUrl);
  } catch {
    throw new ApiError(503, "Authentication service is not configured.");
  }

  if (jwksUrl.protocol !== "https:" && jwksUrl.protocol !== "http:") {
    throw new ApiError(503, "Authentication service is not configured.");
  }

  if (configuredJwksUrl !== jwksUrl.href || !remoteJwks) {
    configuredJwksUrl = jwksUrl.href;
    remoteJwks = createRemoteJWKSet(jwksUrl);
  }

  return remoteJwks;
}

function idCandidates(id: string): Array<ObjectId | string> {
  if (/^[\da-f]{24}$/i.test(id)) {
    return [new ObjectId(id), id];
  }
  return [id];
}

export const requireAuthenticatedUser: RequestHandler = async (request, _response, next) => {
  try {
    const authorization = request.header("authorization");
    const match = authorization?.match(/^Bearer\s+(\S+)$/i);
    if (!match) {
      throw new ApiError(401, "Authentication is required.");
    }

    let subject: string | undefined;
    try {
      const verified = await jwtVerify(match[1], getRemoteJwks(), {
        requiredClaims: ["exp", "sub"],
      });
      subject = verified.payload.sub;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError(401, "The access token is invalid or expired.");
    }

    if (!subject) {
      throw new ApiError(401, "The access token is invalid or expired.");
    }

    const user = await getDatabase()
      .collection<SellerUserDocument>("users")
      .findOne({ _id: { $in: idCandidates(subject) } });

    if (!user) {
      throw new ApiError(401, "The account for this access token was not found.");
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
