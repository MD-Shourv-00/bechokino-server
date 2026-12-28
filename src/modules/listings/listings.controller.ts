import type { RequestHandler, Response } from "express";
import * as listingsService from "./listings.service.js";
import { parsePublicListingQuery } from "./listings.validation.js";

function sendSuccess(
  response: Response,
  message: string,
  data: unknown,
  meta?: unknown,
): void {
  response.json({
    success: true,
    message,
    data,
    ...(meta === undefined ? {} : { meta }),
  });
}

export const getPublicListings: RequestHandler = async (request, response) => {
  const query = parsePublicListingQuery(request.query as unknown as Record<string, unknown>);
  const result = await listingsService.listPublicListings(query);
  sendSuccess(response, "Listings loaded.", result.items, result.meta);
};

export const getPublicListingDetail: RequestHandler = async (request, response) => {
  const listingId = typeof request.params.listingId === "string" ? request.params.listingId : "";
  const data = await listingsService.getPublicListingDetail(listingId);
  sendSuccess(response, "Listing loaded.", data);
};
