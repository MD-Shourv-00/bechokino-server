import { ApiError } from "../../utils/api-error.js";
import type {
  ListingCondition,
  ListingInput,
  ListingStatus,
  ListingUpdateInput,
  OrderStatus,
  PageOptions,
  SellerProfileUpdateInput,
} from "./seller.interface.js";

const LISTING_CONDITIONS: readonly ListingCondition[] = [
  "new",
  "like-new",
  "used",
  "refurbished",
];

const LISTING_STATUSES: readonly ListingStatus[] = [
  "pending",
  "approved",
  "active",
  "rejected",
  "sold",
];

const ORDER_STATUSES: readonly OrderStatus[] = [
  "pending",
  "confirmed",
  "processing",
  "shipped",
  "delivered",
  "cancelled",
];

const LISTING_FIELDS = new Set([
  "title",
  "description",
  "images",
  "price",
  "categoryId",
  "condition",
  "location",
]);

const PROFILE_FIELDS = new Set([
  "businessName",
  "businessDescription",
  "phone",
  "address",
]);

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ApiError(400, "Request body must be a JSON object.");
  }
  return value as Record<string, unknown>;
}

function rejectUnknownFields(record: Record<string, unknown>, allowed: Set<string>): void {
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

function readPrice(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new ApiError(400, "price must be a positive whole number.");
  }
  return value;
}

function readCondition(value: unknown): ListingCondition {
  if (
    typeof value !== "string" ||
    !LISTING_CONDITIONS.includes(value as ListingCondition)
  ) {
    throw new ApiError(400, "condition is not supported.");
  }
  return value as ListingCondition;
}

function readCategoryId(value: unknown): string {
  const categoryId = readString(value, "categoryId", 24, 24);
  if (!/^[\da-f]{24}$/i.test(categoryId)) {
    throw new ApiError(400, "categoryId must be a valid MongoDB id.");
  }
  return categoryId;
}

function readImages(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 6) {
    throw new ApiError(400, "images must contain between 1 and 6 URLs.");
  }

  return value.map((image, index) => {
    const url = readString(image, `images[${index}]`, 1, 2048);
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        throw new Error("Unsupported URL protocol.");
      }
    } catch {
      throw new ApiError(400, `images[${index}] must be a valid HTTP(S) URL.`);
    }
    return url;
  });
}

function readListingFields(
  record: Record<string, unknown>,
  partial: boolean,
): ListingUpdateInput {
  rejectUnknownFields(record, LISTING_FIELDS);

  const result: ListingUpdateInput = {};
  if (!partial || "title" in record) {
    result.title = readString(record.title, "title", 3, 120);
  }
  if (!partial || "description" in record) {
    result.description = readString(record.description, "description", 20, 5000);
  }
  if (!partial || "images" in record) {
    result.images = readImages(record.images);
  }
  if (!partial || "price" in record) {
    result.price = readPrice(record.price);
  }
  if (!partial || "categoryId" in record) {
    result.categoryId = readCategoryId(record.categoryId);
  }
  if (!partial || "condition" in record) {
    result.condition = readCondition(record.condition);
  }
  if (!partial || "location" in record) {
    result.location = readString(record.location, "location", 2, 120);
  }
  return result;
}

export function parseCreateListing(value: unknown): ListingInput {
  return readListingFields(asRecord(value), false) as ListingInput;
}

export function parseUpdateListing(value: unknown): ListingUpdateInput {
  const record = asRecord(value);
  const parsed = readListingFields(record, true);
  if (Object.keys(parsed).length === 0) {
    throw new ApiError(400, "Provide at least one supported listing field to update.");
  }
  return parsed;
}

export function parseProfileUpdate(value: unknown): SellerProfileUpdateInput {
  const record = asRecord(value);
  rejectUnknownFields(record, PROFILE_FIELDS);

  const result: SellerProfileUpdateInput = {};
  if ("businessName" in record) {
    result.businessName = readString(record.businessName, "businessName", 2, 120);
  }
  if ("businessDescription" in record) {
    result.businessDescription = readString(
      record.businessDescription,
      "businessDescription",
      0,
      2000,
    );
  }
  if ("phone" in record) {
    result.phone = readString(record.phone, "phone", 0, 32);
  }
  if ("address" in record) {
    result.address = readString(record.address, "address", 0, 300);
  }
  if (Object.keys(result).length === 0) {
    throw new ApiError(400, "Provide at least one supported profile field to update.");
  }
  return result;
}

export function parsePathParam(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new ApiError(400, `${field} is required.`);
  }
  return value;
}

function readQueryString(value: unknown, field: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new ApiError(400, `${field} must be a single string value.`);
  }
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

export function parsePageOptions(pageValue: unknown, limitValue: unknown): PageOptions {
  const pageText = readQueryString(pageValue, "page");
  const limitText = readQueryString(limitValue, "limit");
  const page = pageText === undefined ? 1 : Number(pageText);
  const limit = limitText === undefined ? 12 : Number(limitText);

  if (!Number.isInteger(page) || page < 1) {
    throw new ApiError(400, "page must be a positive integer.");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new ApiError(400, "limit must be an integer between 1 and 50.");
  }

  return { page, limit };
}

export function parseListingStatus(value: unknown): ListingStatus | undefined {
  const status = readQueryString(value, "status");
  if (status === undefined || status === "all") {
    return undefined;
  }
  if (!LISTING_STATUSES.includes(status as ListingStatus)) {
    throw new ApiError(400, "status is not a supported listing status.");
  }
  return status as ListingStatus;
}

export function parseOrderStatus(value: unknown): OrderStatus | undefined {
  const status = readQueryString(value, "status");
  if (status === undefined || status === "all") {
    return undefined;
  }
  if (!ORDER_STATUSES.includes(status as OrderStatus)) {
    throw new ApiError(400, "status is not a supported order status.");
  }
  return status as OrderStatus;
}
