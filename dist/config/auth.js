import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { getDatabase } from "./db.js";
import { ApiError } from "../utils/api-error.js";
function normalizeOrigin(value) {
    const candidate = value?.trim();
    if (!candidate)
        return null;
    try {
        const url = new URL(candidate);
        if (url.protocol !== "https:" && url.protocol !== "http:")
            return null;
        return url.origin;
    }
    catch {
        return null;
    }
}
function getTrustedOrigins() {
    const origins = new Set();
    const baseURL = normalizeOrigin(process.env.BETTER_AUTH_URL);
    if (baseURL)
        origins.add(baseURL);
    for (const entry of (process.env.CLIENT_URL ?? "").split(",")) {
        const origin = normalizeOrigin(entry);
        if (origin)
            origins.add(origin);
    }
    for (const entry of (process.env.TRUSTED_ORIGINS ?? "").split(",")) {
        const origin = normalizeOrigin(entry);
        if (origin)
            origins.add(origin);
    }
    return [...origins];
}
function getCookieSameSite() {
    const value = process.env.AUTH_COOKIE_SAME_SITE?.trim().toLowerCase();
    if (value === "strict" || value === "none")
        return value;
    return "lax";
}
function createAuthInstance() {
    const baseURL = process.env.BETTER_AUTH_URL?.trim();
    const secret = process.env.BETTER_AUTH_SECRET?.trim();
    if (!baseURL || !secret) {
        throw new ApiError(503, "Authentication service is not configured.");
    }
    let parsedBaseUrl;
    try {
        parsedBaseUrl = new URL(baseURL);
    }
    catch {
        throw new ApiError(503, "Authentication service is not configured.");
    }
    if (parsedBaseUrl.protocol !== "https:" && parsedBaseUrl.protocol !== "http:") {
        throw new ApiError(503, "Authentication service is not configured.");
    }
    const sameSite = getCookieSameSite();
    const useSecureCookies = parsedBaseUrl.protocol === "https:" || sameSite === "none";
    const cookieDomain = process.env.AUTH_COOKIE_DOMAIN?.trim();
    // This mirrors bechokino-client/lib/auth.ts so the Express API reads the
    // same Better Auth session cookie/token from the shared MongoDB database.
    // Only auth.api.getSession is used here; auth routes stay hosted in Next.js.
    return betterAuth({
        baseURL: parsedBaseUrl.origin,
        secret,
        trustedOrigins: getTrustedOrigins(),
        emailAndPassword: {
            enabled: true,
            minPasswordLength: 6,
        },
        database: mongodbAdapter(getDatabase(), {
            usePlural: true,
            transaction: false,
        }),
        user: {
            additionalFields: {
                role: {
                    type: "string",
                    input: true,
                    required: false,
                    defaultValue: "buyer",
                },
                sellerStatus: {
                    type: "string",
                    input: false,
                    required: false,
                    defaultValue: "unavailable",
                },
                isBan: {
                    type: "boolean",
                    input: false,
                    required: false,
                    defaultValue: false,
                },
            },
        },
        session: {
            expiresIn: 60 * 60 * 24 * 7,
            updateAge: 60 * 60 * 24,
            disableSessionRefresh: true,
            cookieCache: {
                enabled: false,
            },
        },
        advanced: {
            useSecureCookies,
            ...(cookieDomain
                ? { crossSubDomainCookies: { enabled: true, domain: cookieDomain } }
                : {}),
            defaultCookieAttributes: {
                httpOnly: true,
                sameSite,
                path: "/",
            },
        },
    });
}
let authInstance = null;
/** Lazily build the Better Auth instance after MongoDB is connected. */
export function getAuth() {
    if (!authInstance) {
        authInstance = createAuthInstance();
    }
    return authInstance;
}
