import { ApiError } from "../../utils/api-error.js";
import type {
  BuyerProfileUpdateInput,
  CreateOrderInput,
  CreateReviewInput,
  CreateSellerApplicationInput,
} from "./buyer.interface.js";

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
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      throw new Error("Unsupported protocol.");
    }
  } catch {
    throw new ApiError(400, `${field} must be a valid HTTP(S) URL.`);
  }
  return url;
}

export function parseCreateReview(value: unknown): CreateReviewInput {
  const record = asRecord(value);
  rejectUnknownFields(record, new Set(["orderId", "rating", "comment"]));

  const orderId = readString(record.orderId, "orderId", 24, 24);
  if (!/^[\da-f]{24}$/i.test(orderId)) {
    throw new ApiError(400, "orderId must be a valid MongoDB id.");
  }
  if (typeof record.rating !== "number" || !Number.isInteger(record.rating) || record.rating < 1 || record.rating > 5) {
    throw new ApiError(400, "rating must be an integer from 1 to 5.");
  }

  return {
    orderId,
    rating: record.rating,
    comment: readString(record.comment, "comment", 10, 1000),
  };
}

export function parseCreateOrder(value: unknown): CreateOrderInput {
  const record = asRecord(value);
  rejectUnknownFields(record, new Set(["listingId", "shippingAddress"]));

  const listingId = readString(record.listingId, "listingId", 24, 24);
  if (!/^[\da-f]{24}$/i.test(listingId)) {
    throw new ApiError(400, "listingId must be a valid MongoDB id.");
  }

  return {
    listingId,
    shippingAddress: readString(record.shippingAddress, "shippingAddress", 5, 500),
  };
}

export function parseSellerApplication(value: unknown): CreateSellerApplicationInput {
  const record = asRecord(value);
  rejectUnknownFields(record, new Set(["businessName", "businessDescription", "nidOrDocument"]));

  return {
    businessName: readString(record.businessName, "businessName", 2, 120),
    businessDescription: readString(record.businessDescription, "businessDescription", 20, 2000),
    nidOrDocument: readHttpUrl(record.nidOrDocument, "nidOrDocument"),
  };
}

export function parseBuyerProfileUpdate(value: unknown): BuyerProfileUpdateInput {
  const record = asRecord(value);
  const allowed = new Set(["name", "image", "profileImage", "phone", "address"]);
  rejectUnknownFields(record, allowed);

  if ("image" in record && "profileImage" in record) {
    throw new ApiError(400, "Provide either image or profileImage, not both.");
  }

  const update: BuyerProfileUpdateInput = {};
  if ("name" in record) update.name = readString(record.name, "name", 2, 120);
  if ("image" in record) update.image = readHttpUrl(record.image, "image");
  if ("profileImage" in record) update.image = readHttpUrl(record.profileImage, "profileImage");
  if ("phone" in record) update.phone = readString(record.phone, "phone", 0, 32);
  if ("address" in record) update.address = readString(record.address, "address", 0, 300);

  if (Object.keys(update).length === 0) {
    throw new ApiError(400, "Provide at least one supported profile field to update.");
  }
  return update;
}
