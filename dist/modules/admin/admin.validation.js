import { ApiError } from "../../utils/api-error.js";
import { parseOrderStatus, parsePageOptions } from "../seller/seller.validation.js";
const USER_ROLES = ["buyer", "seller", "admin"];
const USER_STATUSES = ["active", "banned"];
const APPLICATION_STATUSES = [
    "pending",
    "approved",
    "rejected",
];
const SELLER_STATUSES = ["pending", "approved", "rejected"];
const ORDER_PAYMENT_STATUSES = [
    "unpaid",
    "paid",
    "failed",
];
const PAYMENT_RECORD_STATUSES = [
    "pending",
    "paid",
    "failed",
];
const LISTING_STATUSES = [
    "pending",
    "approved",
    "active",
    "rejected",
    "sold",
];
const LISTING_SORTS = [
    "newest",
    "oldest",
    "price_asc",
    "price_desc",
];
const LISTING_CONDITIONS = [
    "new",
    "like-new",
    "used",
    "refurbished",
];
function asRecord(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new ApiError(400, "Request body must be a JSON object.");
    }
    return value;
}
function rejectUnknownFields(record, allowed) {
    const unknownField = Object.keys(record).find((key) => !allowed.has(key));
    if (unknownField) {
        throw new ApiError(400, `Field '${unknownField}' is not allowed.`);
    }
}
function readString(value, field, minimumLength, maximumLength) {
    if (typeof value !== "string") {
        throw new ApiError(400, `${field} must be a string.`);
    }
    const normalized = value.trim();
    if (normalized.length < minimumLength || normalized.length > maximumLength) {
        throw new ApiError(400, `${field} must be between ${minimumLength} and ${maximumLength} characters.`);
    }
    return normalized;
}
function readHttpUrl(value, field) {
    const url = readString(value, field, 1, 2048);
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
            throw new Error("Unsupported protocol.");
        }
    }
    catch {
        throw new ApiError(400, `${field} must be a valid HTTP(S) URL.`);
    }
    return url;
}
function readMongoId(value, field) {
    const id = readString(value, field, 24, 24);
    if (!/^[\da-f]{24}$/i.test(id)) {
        throw new ApiError(400, `${field} must be a valid MongoDB id.`);
    }
    return id;
}
function readQueryString(value, field) {
    if (value === undefined)
        return undefined;
    if (typeof value !== "string") {
        throw new ApiError(400, `${field} must be a single string value.`);
    }
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : undefined;
}
function readEnumQuery(value, field, allowed) {
    const text = readQueryString(value, field);
    if (text === undefined || text === "all")
        return undefined;
    if (!allowed.includes(text)) {
        throw new ApiError(400, `${field} is not supported.`);
    }
    return text;
}
function readSearchQuery(value, field, maximumLength) {
    const text = readQueryString(value, field);
    if (text === undefined)
        return undefined;
    if (text.length > maximumLength) {
        throw new ApiError(400, `${field} must be ${maximumLength} characters or fewer.`);
    }
    return text;
}
function readDateQuery(value, field, endOfDay) {
    const text = readQueryString(value, field);
    if (text === undefined)
        return undefined;
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
    const date = new Date(dateOnly ? `${text}T00:00:00.000Z` : text);
    if (Number.isNaN(date.getTime())) {
        throw new ApiError(400, `${field} must be a valid ISO date.`);
    }
    if (dateOnly && endOfDay) {
        date.setUTCHours(23, 59, 59, 999);
    }
    return date;
}
export function parseAdminQueryObject(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return {};
    }
    return value;
}
export function parseAdminIdParam(value, field) {
    if (typeof value !== "string" || value.length === 0) {
        throw new ApiError(400, `${field} is required.`);
    }
    return readMongoId(value, field);
}
export function parseTransactionParam(value) {
    if (typeof value !== "string") {
        throw new ApiError(400, "transactionId is required.");
    }
    const normalized = value.trim();
    if (normalized.length === 0 || normalized.length > 200) {
        throw new ApiError(400, "transactionId must be between 1 and 200 characters.");
    }
    return normalized;
}
export function parseAdminUserListQuery(query) {
    const page = parsePageOptions(query.page, query.limit);
    const search = readSearchQuery(query.search, "search", 120);
    const role = readEnumQuery(query.role, "role", USER_ROLES);
    const status = readEnumQuery(query.status, "status", USER_STATUSES);
    const result = { ...page };
    if (search !== undefined)
        result.search = search;
    if (role !== undefined)
        result.role = role;
    if (status !== undefined)
        result.status = status;
    return result;
}
export function parseBanInput(value) {
    const record = asRecord(value);
    rejectUnknownFields(record, new Set(["isBanned"]));
    if (typeof record.isBanned !== "boolean") {
        throw new ApiError(400, "isBanned must be a boolean.");
    }
    return { isBanned: record.isBanned };
}
export function parsePromoteInput(value) {
    const record = asRecord(value);
    rejectUnknownFields(record, new Set(["role"]));
    if (record.role === undefined) {
        return { role: "seller" };
    }
    if (record.role !== "seller" && record.role !== "admin") {
        throw new ApiError(400, "role must be either 'seller' or 'admin'.");
    }
    return { role: record.role };
}
export function parseApplicationListQuery(query) {
    const page = parsePageOptions(query.page, query.limit);
    const status = readEnumQuery(query.status, "status", APPLICATION_STATUSES);
    const result = { ...page };
    if (status !== undefined)
        result.status = status;
    return result;
}
export function parseApplicationReviewInput(value) {
    const record = asRecord(value);
    rejectUnknownFields(record, new Set(["action", "rejectReason"]));
    if (record.action !== "approve" && record.action !== "reject") {
        throw new ApiError(400, "action must be either 'approve' or 'reject'.");
    }
    if (record.action === "approve") {
        if (record.rejectReason !== undefined) {
            throw new ApiError(400, "rejectReason is only allowed when rejecting an application.");
        }
        return { action: "approve" };
    }
    if (record.rejectReason === undefined) {
        return { action: "reject" };
    }
    return {
        action: "reject",
        rejectReason: readString(record.rejectReason, "rejectReason", 1, 500),
    };
}
export function parseSellerListQuery(query) {
    const page = parsePageOptions(query.page, query.limit);
    const sellerStatus = readEnumQuery(query.sellerStatus, "sellerStatus", SELLER_STATUSES);
    const search = readSearchQuery(query.search, "search", 120);
    const result = { ...page };
    if (sellerStatus !== undefined)
        result.sellerStatus = sellerStatus;
    if (search !== undefined)
        result.search = search;
    return result;
}
export function parseSellerStatusInput(value) {
    const record = asRecord(value);
    rejectUnknownFields(record, new Set(["action"]));
    if (record.action !== "suspend" && record.action !== "reinstate") {
        throw new ApiError(400, "action must be either 'suspend' or 'reinstate'.");
    }
    return { action: record.action };
}
export function parseAdminListingListQuery(query) {
    const page = parsePageOptions(query.page, query.limit);
    const search = readSearchQuery(query.search, "search", 120);
    const status = readEnumQuery(query.status, "status", LISTING_STATUSES);
    const categoryText = readQueryString(query.categoryId, "categoryId");
    const categoryId = categoryText === undefined ? undefined : readMongoId(categoryText, "categoryId");
    const sort = readEnumQuery(query.sort, "sort", LISTING_SORTS) ?? "newest";
    const result = { ...page, sort };
    if (search !== undefined)
        result.search = search;
    if (status !== undefined)
        result.status = status;
    if (categoryId !== undefined)
        result.categoryId = categoryId;
    return result;
}
export function parseListingRejectInput(value) {
    if (value === undefined || value === null) {
        return {};
    }
    const record = asRecord(value);
    rejectUnknownFields(record, new Set(["reason"]));
    if (record.reason === undefined) {
        return {};
    }
    return { reason: readString(record.reason, "reason", 1, 500) };
}
export function parseListingFeatureInput(value) {
    const record = asRecord(value);
    rejectUnknownFields(record, new Set(["isFeatured"]));
    if (typeof record.isFeatured !== "boolean") {
        throw new ApiError(400, "isFeatured must be a boolean.");
    }
    return { isFeatured: record.isFeatured };
}
export function parseAdminCategoryListQuery(query) {
    const page = parsePageOptions(query.page, query.limit);
    const search = readSearchQuery(query.search, "search", 120);
    const isActiveText = readQueryString(query.isActive, "isActive");
    let isActive;
    if (isActiveText !== undefined) {
        if (isActiveText === "true")
            isActive = true;
        else if (isActiveText === "false")
            isActive = false;
        else
            throw new ApiError(400, "isActive must be 'true' or 'false'.");
    }
    const result = { ...page };
    if (search !== undefined)
        result.search = search;
    if (isActive !== undefined)
        result.isActive = isActive;
    return result;
}
function readDescription(value) {
    if (typeof value !== "string") {
        throw new ApiError(400, "description must be a string.");
    }
    const normalized = value.trim();
    if (normalized.length > 1000) {
        throw new ApiError(400, "description must be 1000 characters or fewer.");
    }
    return normalized;
}
function readCategoryImage(value) {
    if (typeof value !== "string") {
        throw new ApiError(400, "image must be a string.");
    }
    const normalized = value.trim();
    if (normalized.length === 0)
        return "";
    return readHttpUrl(normalized, "image");
}
function readSlug(value) {
    const slug = readString(value, "slug", 2, 80).toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw new ApiError(400, "slug must contain lowercase letters, numbers and single hyphens only.");
    }
    return slug;
}
export function parseCreateCategory(value) {
    const record = asRecord(value);
    rejectUnknownFields(record, new Set(["name", "slug", "description", "image", "isActive"]));
    if (!("name" in record)) {
        throw new ApiError(400, "name is required.");
    }
    const name = readString(record.name, "name", 2, 80);
    let slug;
    if ("slug" in record && record.slug !== undefined && record.slug !== null) {
        const slugText = typeof record.slug === "string" ? record.slug.trim() : "";
        slug = slugText.length === 0 ? undefined : readSlug(record.slug);
    }
    const description = "description" in record ? readDescription(record.description) : "";
    const image = "image" in record ? readCategoryImage(record.image) : "";
    let isActive = true;
    if ("isActive" in record) {
        if (typeof record.isActive !== "boolean") {
            throw new ApiError(400, "isActive must be a boolean.");
        }
        isActive = record.isActive;
    }
    return { name, slug, description, image, isActive };
}
export function parseUpdateCategory(value) {
    const record = asRecord(value);
    rejectUnknownFields(record, new Set(["name", "slug", "description", "image", "isActive"]));
    if (Object.keys(record).length === 0) {
        throw new ApiError(400, "Provide at least one category field to update.");
    }
    const update = {};
    if ("name" in record)
        update.name = readString(record.name, "name", 2, 80);
    if ("slug" in record)
        update.slug = readSlug(record.slug);
    if ("description" in record)
        update.description = readDescription(record.description);
    if ("image" in record)
        update.image = readCategoryImage(record.image);
    if ("isActive" in record) {
        if (typeof record.isActive !== "boolean") {
            throw new ApiError(400, "isActive must be a boolean.");
        }
        update.isActive = record.isActive;
    }
    return update;
}
export function parseAdminOrderListQuery(query) {
    const page = parsePageOptions(query.page, query.limit);
    const search = readSearchQuery(query.search, "search", 120);
    const status = parseOrderStatus(query.status);
    const paymentStatus = readEnumQuery(query.paymentStatus, "paymentStatus", ORDER_PAYMENT_STATUSES);
    const from = readDateQuery(query.from, "from", false);
    const to = readDateQuery(query.to, "to", true);
    if (from && to && from.getTime() > to.getTime()) {
        throw new ApiError(400, "from must be on or before to.");
    }
    const result = { ...page };
    if (search !== undefined)
        result.search = search;
    if (status !== undefined)
        result.status = status;
    if (paymentStatus !== undefined)
        result.paymentStatus = paymentStatus;
    if (from !== undefined)
        result.from = from;
    if (to !== undefined)
        result.to = to;
    return result;
}
export function parseTransactionListQuery(query) {
    const page = parsePageOptions(query.page, query.limit);
    const search = readSearchQuery(query.search, "search", 120);
    const status = readEnumQuery(query.status, "status", PAYMENT_RECORD_STATUSES);
    const method = readQueryString(query.method, "method");
    if (method !== undefined && method.length > 40) {
        throw new ApiError(400, "method must be 40 characters or fewer.");
    }
    const result = { ...page };
    if (search !== undefined)
        result.search = search;
    if (status !== undefined)
        result.status = status;
    if (method !== undefined)
        result.method = method;
    return result;
}
export function parseReviewListQuery(query) {
    const page = parsePageOptions(query.page, query.limit);
    const ratingText = readQueryString(query.rating, "rating");
    let rating;
    if (ratingText !== undefined) {
        const parsed = Number(ratingText);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
            throw new ApiError(400, "rating must be an integer from 1 to 5.");
        }
        rating = parsed;
    }
    const listingText = readQueryString(query.listingId, "listingId");
    const listingId = listingText === undefined ? undefined : readMongoId(listingText, "listingId");
    const result = { ...page };
    if (rating !== undefined)
        result.rating = rating;
    if (listingId !== undefined)
        result.listingId = listingId;
    return result;
}
// Re-exported so controllers/services can narrow condition values if needed later.
export { LISTING_CONDITIONS };
