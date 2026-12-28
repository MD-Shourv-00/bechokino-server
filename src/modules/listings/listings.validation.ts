import { ApiError } from "../../utils/api-error.js";
import { parsePageOptions } from "../seller/seller.validation.js";
import type { PageOptions } from "../seller/seller.interface.js";
import type { PublicListingQuery, PublicListingSort } from "./listings.interface.js";

const LISTING_CONDITIONS = ["new", "like-new", "used", "refurbished"] as const;
const SORTS = ["newest", "price_asc", "price_desc", "popular", "oldest"] as const;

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

function readOptionalInt(value: unknown, field: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) {
    throw new ApiError(400, `${field} must be a positive integer.`);
  }
  const parsed = Number(value.trim());
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new ApiError(400, `${field} must be a positive integer.`);
  }
  return parsed;
}

export function parsePublicListingQuery(query: Record<string, unknown>): PublicListingQuery & PageOptions {
  const result: PublicListingQuery = {};

  const q = readQueryString(query.q, "q");
  if (q !== undefined) {
    result.q = q;
  }

  const categoryId = readQueryString(query.categoryId, "categoryId");
  if (categoryId !== undefined) {
    if (!/^[\da-f]{24}$/i.test(categoryId)) {
      throw new ApiError(400, "categoryId must be a valid MongoDB id.");
    }
    result.categoryId = categoryId;
  }

  const minPrice = readOptionalInt(query.minPrice, "minPrice");
  if (minPrice !== undefined) {
    result.minPrice = minPrice;
  }
  const maxPrice = readOptionalInt(query.maxPrice, "maxPrice");
  if (maxPrice !== undefined) {
    result.maxPrice = maxPrice;
  }
  if (result.minPrice !== undefined && result.maxPrice !== undefined && result.minPrice > result.maxPrice) {
    throw new ApiError(400, "minPrice must not be greater than maxPrice.");
  }

  const condition = readQueryString(query.condition, "condition");
  if (condition !== undefined) {
    if (!(LISTING_CONDITIONS as readonly string[]).includes(condition)) {
      throw new ApiError(400, "condition is not supported.");
    }
    result.condition = condition as PublicListingQuery["condition"];
  }

  const location = readQueryString(query.location, "location");
  if (location !== undefined) {
    result.location = location;
  }

  const sort = readQueryString(query.sort, "sort");
  if (sort !== undefined) {
    if (!(SORTS as readonly string[]).includes(sort)) {
      throw new ApiError(400, "sort is not supported.");
    }
    result.sort = sort as PublicListingSort;
  }

  if (query.featured !== undefined && query.featured !== "true") {
    throw new ApiError(400, "featured must be true.");
  }
  if (query.featured === "true") {
    result.featured = true;
  }

  const page = parsePageOptions(query.page, query.limit);
  return { ...result, ...page };
}
