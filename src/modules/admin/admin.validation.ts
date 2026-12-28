import { ApiError } from "../../utils/api-error.js";
import type {
  ListingCondition,
  ListingStatus,
  OrderStatus,
  PageOptions,
} from "../seller/seller.interface.js";
import { parseOrderStatus, parsePageOptions } from "../seller/seller.validation.js";
import type {
  AdminApplicationListQuery,
  AdminCategoryListQuery,
  AdminListingListQuery,
  AdminListingSort,
  AdminOrderListQuery,
  AdminReviewListQuery,
  AdminSellerListQuery,
  AdminTransactionListQuery,
  AdminUserListQuery,
  ApplicationReviewInput,
  BanUserInput,
  CategoryInput,
  CategoryUpdateInput,
  ListingFeatureInput,
  ListingRejectInput,
  OrderPaymentStatus,
  PaymentRecordStatus,
  PromoteUserInput,
  SellerApplicationStatus,
  SellerStatusFilter,
  SellerStatusUpdateInput,
  UserStatusFilter,
} from "./admin.interface.js";

const USER_ROLES = ["user", "buyer", "customer", "seller", "admin"] as const;
const USER_STATUSES: readonly UserStatusFilter[] = ["active", "banned"];
const APPLICATION_STATUSES: readonly SellerApplicationStatus[] = [
  "pending",
  "approved",
  "rejected",
];
const SELLER_STATUSES: readonly SellerStatusFilter[] = ["pending", "approved", "rejected"];
const ORDER_PAYMENT_STATUSES: readonly OrderPaymentStatus[] = [
  "unpaid",
  "paid",
  "failed",
  "refunded",
];
const PAYMENT_RECORD_STATUSES: readonly PaymentRecordStatus[] = [
  "pending",
  "paid",
  "failed",
  "refunded",
];
const LISTING_STATUSES: readonly ListingStatus[] = [
  "pending",
  "approved",
  "active",
  "rejected",
  "sold",
];
const LISTING_SORTS: readonly AdminListingSort[] = [
  "newest",
  "oldest",
  "price_asc",
  "price_desc",
];
const LISTING_CONDITIONS: readonly ListingCondition[] = [
  "new",
  "like-new",
  "used",
  "refurbished",
];

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, "Request body must be a JSON object.");
  }
  return value as Record<string, unknown>;
}

function rejectUnknownFields(record: Record<string, unknown>, allowed: ReadonlySet<string>): void {
  const unknownField = Object.keys(record).find((key) => !allowed.has(key));
  if (unknownField) {
    throw new ApiError(400, `Field '${unknownField}' is not allowed.`);
  }
}

function readString(
  value: unknown,
  field: string,
  minimumLength: number,
  maximumLength: number,
): string {
  if (typeof value !== "string") {
    throw new ApiError(400, `${field} must be a string.`);
  }
  const normalized = value.trim();
  if (normalized.length < minimumLength || normalized.length > maximumLength) {
    throw new ApiError(
      400,
      `${field} must be between ${minimumLength} and ${maximumLength} characters.`,
    );
  }
  return normalized;
}

function readHttpUrl(value: unknown, field: string): string {
  const url = readString(value, field, 1, 2048);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Unsupported protocol.");
    }
  } catch {
    throw new ApiError(400, `${field} must be a valid HTTP(S) URL.`);
  }
  return url;
}

function readMongoId(value: unknown, field: string): string {
  const id = readString(value, field, 24, 24);
  if (!/^[\da-f]{24}$/i.test(id)) {
    throw new ApiError(400, `${field} must be a valid MongoDB id.`);
  }
  return id;
}

function readQueryString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new ApiError(400, `${field} must be a single string value.`);
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function readEnumQuery<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T | undefined {
  const text = readQueryString(value, field);
  if (text === undefined || text === "all") return undefined;
  if (!allowed.includes(text as T)) {
    throw new ApiError(400, `${field} is not supported.`);
  }
  return text as T;
}

function readSearchQuery(value: unknown, field: string, maximumLength: number): string | undefined {
  const text = readQueryString(value, field);
  if (text === undefined) return undefined;
  if (text.length > maximumLength) {
    throw new ApiError(400, `${field} must be ${maximumLength} characters or fewer.`);
  }
  return text;
}

function readDateQuery(value: unknown, field: string, endOfDay: boolean): Date | undefined {
  const text = readQueryString(value, field);
  if (text === undefined) return undefined;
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

export function parseAdminQueryObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }
  return value as Record<string, unknown>;
}

export function parseAdminIdParam(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(400, `${field} is required.`);
  }
  return readMongoId(value, field);
}

export function parseTransactionParam(value: unknown): string {
  if (typeof value !== "string") {
    throw new ApiError(400, "transactionId is required.");
  }
  const normalized = value.trim();
  if (normalized.length === 0 || normalized.length > 200) {
    throw new ApiError(400, "transactionId must be between 1 and 200 characters.");
  }
  return normalized;
}

export function parseAdminUserListQuery(query: Record<string, unknown>): AdminUserListQuery {
  const page = parsePageOptions(query.page, query.limit);
  const search = readSearchQuery(query.search, "search", 120);
  const role = readEnumQuery(query.role, "role", USER_ROLES);
  const status = readEnumQuery(query.status, "status", USER_STATUSES);
  const result: AdminUserListQuery = { ...page };
  if (search !== undefined) result.search = search;
  if (role !== undefined) result.role = role;
  if (status !== undefined) result.status = status;
  return result;
}

export function parseBanInput(value: unknown): BanUserInput {
  const record = asRecord(value);
  rejectUnknownFields(record, new Set(["isBanned"]));
  if (typeof record.isBanned !== "boolean") {
    throw new ApiError(400, "isBanned must be a boolean.");
  }
  return { isBanned: record.isBanned };
}

export function parsePromoteInput(value: unknown): PromoteUserInput {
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

export function parseApplicationListQuery(
  query: Record<string, unknown>,
): AdminApplicationListQuery {
  const page = parsePageOptions(query.page, query.limit);
  const status = readEnumQuery(query.status, "status", APPLICATION_STATUSES);
  const result: AdminApplicationListQuery = { ...page };
  if (status !== undefined) result.status = status;
  return result;
}

export function parseApplicationReviewInput(value: unknown): ApplicationReviewInput {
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

export function parseSellerListQuery(query: Record<string, unknown>): AdminSellerListQuery {
  const page = parsePageOptions(query.page, query.limit);
  const sellerStatus = readEnumQuery(query.sellerStatus, "sellerStatus", SELLER_STATUSES);
  const search = readSearchQuery(query.search, "search", 120);
  const result: AdminSellerListQuery = { ...page };
  if (sellerStatus !== undefined) result.sellerStatus = sellerStatus;
  if (search !== undefined) result.search = search;
  return result;
}

export function parseSellerStatusInput(value: unknown): SellerStatusUpdateInput {
  const record = asRecord(value);
  rejectUnknownFields(record, new Set(["action"]));
  if (record.action !== "suspend" && record.action !== "reinstate") {
    throw new ApiError(400, "action must be either 'suspend' or 'reinstate'.");
  }
  return { action: record.action };
}

export function parseAdminListingListQuery(
  query: Record<string, unknown>,
): AdminListingListQuery {
  const page: PageOptions = parsePageOptions(query.page, query.limit);
  const search = readSearchQuery(query.search, "search", 120);
  const status = readEnumQuery(query.status, "status", LISTING_STATUSES);
  const categoryText = readQueryString(query.categoryId, "categoryId");
  const categoryId =
    categoryText === undefined ? undefined : readMongoId(categoryText, "categoryId");
  const sort = readEnumQuery(query.sort, "sort", LISTING_SORTS) ?? "newest";
  const result: AdminListingListQuery = { ...page, sort };
  if (search !== undefined) result.search = search;
  if (status !== undefined) result.status = status;
  if (categoryId !== undefined) result.categoryId = categoryId;
  return result;
}

export function parseListingRejectInput(value: unknown): ListingRejectInput {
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

export function parseListingFeatureInput(value: unknown): ListingFeatureInput {
  const record = asRecord(value);
  rejectUnknownFields(record, new Set(["isFeatured"]));
  if (typeof record.isFeatured !== "boolean") {
    throw new ApiError(400, "isFeatured must be a boolean.");
  }
  return { isFeatured: record.isFeatured };
}

export function parseAdminCategoryListQuery(
  query: Record<string, unknown>,
): AdminCategoryListQuery {
  const page = parsePageOptions(query.page, query.limit);
  const search = readSearchQuery(query.search, "search", 120);
  const isActiveText = readQueryString(query.isActive, "isActive");
  let isActive: boolean | undefined;
  if (isActiveText !== undefined) {
    if (isActiveText === "true") isActive = true;
    else if (isActiveText === "false") isActive = false;
    else throw new ApiError(400, "isActive must be 'true' or 'false'.");
  }
  const result: AdminCategoryListQuery = { ...page };
  if (search !== undefined) result.search = search;
  if (isActive !== undefined) result.isActive = isActive;
  return result;
}

function readDescription(value: unknown): string {
  if (typeof value !== "string") {
    throw new ApiError(400, "description must be a string.");
  }
  const normalized = value.trim();
  if (normalized.length > 1000) {
    throw new ApiError(400, "description must be 1000 characters or fewer.");
  }
  return normalized;
}

function readCategoryImage(value: unknown): string {
  if (typeof value !== "string") {
    throw new ApiError(400, "image must be a string.");
  }
  const normalized = value.trim();
  if (normalized.length === 0) return "";
  return readHttpUrl(normalized, "image");
}

function readSlug(value: unknown): string {
  const slug = readString(value, "slug", 2, 80).toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new ApiError(
      400,
      "slug must contain lowercase letters, numbers and single hyphens only.",
    );
  }
  return slug;
}

export function parseCreateCategory(value: unknown): CategoryInput {
  const record = asRecord(value);
  rejectUnknownFields(record, new Set(["name", "slug", "description", "image", "isActive"]));

  if (!("name" in record)) {
    throw new ApiError(400, "name is required.");
  }
  const name = readString(record.name, "name", 2, 80);

  let slug: string | undefined;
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

export function parseUpdateCategory(value: unknown): CategoryUpdateInput {
  const record = asRecord(value);
  rejectUnknownFields(record, new Set(["name", "slug", "description", "image", "isActive"]));
  if (Object.keys(record).length === 0) {
    throw new ApiError(400, "Provide at least one category field to update.");
  }

  const update: CategoryUpdateInput = {};
  if ("name" in record) update.name = readString(record.name, "name", 2, 80);
  if ("slug" in record) update.slug = readSlug(record.slug);
  if ("description" in record) update.description = readDescription(record.description);
  if ("image" in record) update.image = readCategoryImage(record.image);
  if ("isActive" in record) {
    if (typeof record.isActive !== "boolean") {
      throw new ApiError(400, "isActive must be a boolean.");
    }
    update.isActive = record.isActive;
  }
  return update;
}

export function parseAdminOrderListQuery(query: Record<string, unknown>): AdminOrderListQuery {
  const page = parsePageOptions(query.page, query.limit);
  const search = readSearchQuery(query.search, "search", 120);
  const status: OrderStatus | undefined = parseOrderStatus(query.status);
  const paymentStatus = readEnumQuery(
    query.paymentStatus,
    "paymentStatus",
    ORDER_PAYMENT_STATUSES,
  );
  const from = readDateQuery(query.from, "from", false);
  const to = readDateQuery(query.to, "to", true);
  if (from && to && from.getTime() > to.getTime()) {
    throw new ApiError(400, "from must be on or before to.");
  }
  const result: AdminOrderListQuery = { ...page };
  if (search !== undefined) result.search = search;
  if (status !== undefined) result.status = status;
  if (paymentStatus !== undefined) result.paymentStatus = paymentStatus;
  if (from !== undefined) result.from = from;
  if (to !== undefined) result.to = to;
  return result;
}

export function parseTransactionListQuery(
  query: Record<string, unknown>,
): AdminTransactionListQuery {
  const page = parsePageOptions(query.page, query.limit);
  const search = readSearchQuery(query.search, "search", 120);
  const status = readEnumQuery(query.status, "status", PAYMENT_RECORD_STATUSES);
  const method = readQueryString(query.method, "method");
  if (method !== undefined && method.length > 40) {
    throw new ApiError(400, "method must be 40 characters or fewer.");
  }
  const result: AdminTransactionListQuery = { ...page };
  if (search !== undefined) result.search = search;
  if (status !== undefined) result.status = status;
  if (method !== undefined) result.method = method;
  return result;
}

export function parseReviewListQuery(query: Record<string, unknown>): AdminReviewListQuery {
  const page = parsePageOptions(query.page, query.limit);
  const ratingText = readQueryString(query.rating, "rating");
  let rating: number | undefined;
  if (ratingText !== undefined) {
    const parsed = Number(ratingText);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
      throw new ApiError(400, "rating must be an integer from 1 to 5.");
    }
    rating = parsed;
  }
  const listingText = readQueryString(query.listingId, "listingId");
  const listingId =
    listingText === undefined ? undefined : readMongoId(listingText, "listingId");
  const result: AdminReviewListQuery = { ...page };
  if (rating !== undefined) result.rating = rating;
  if (listingId !== undefined) result.listingId = listingId;
  return result;
}

// Re-exported so controllers/services can narrow condition values if needed later.
export { LISTING_CONDITIONS };
