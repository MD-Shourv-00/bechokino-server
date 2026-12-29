function normalizeOrigin(value) {
    const candidate = value.trim();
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
/**
 * Allowed browser origins for credentialed API requests. Configure
 * `CLIENT_URL` (comma-separated allowed) in production; localhost dev origins
 * are included only outside production.
 */
export function getAllowedOrigins() {
    const origins = new Set();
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
    if (process.env.NODE_ENV !== "production") {
        origins.add("http://localhost:3000");
        origins.add("http://127.0.0.1:3000");
    }
    return [...origins];
}
