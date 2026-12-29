import type { Request, RequestHandler, Response } from "express";
import type { AuthenticatedPrincipal } from "../../types/auth.js";
import { ApiError } from "../../utils/api-error.js";
import * as sellerService from "./seller.service.js";
import {
  parseCreateListing,
  parseListingStatus,
  parseOrderStatus,
  parsePageOptions,
  parsePathParam,
  parseProfileUpdate,
  parseUpdateListing,
} from "./seller.validation.js";

function currentSeller(request: Request): AuthenticatedPrincipal {
  if (!request.authenticatedUser) {
    throw new ApiError(401, "Authentication is required.");
  }
  return request.authenticatedUser;
}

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

export const getOverview: RequestHandler = async (request, response) => {
  const data = await sellerService.getOverview(currentSeller(request));
  sendSuccess(response, "Seller overview loaded.", data);
};

export const getAnalytics: RequestHandler = async (request, response) => {
  const data = await sellerService.getSalesAnalytics(currentSeller(request));
  sendSuccess(response, "Seller sales analytics loaded.", data);
};

export const getListings: RequestHandler = async (request, response) => {
  const page = parsePageOptions(request.query.page, request.query.limit);
  const status = parseListingStatus(request.query.status);
  const result = await sellerService.getSellerListings(currentSeller(request), page, status);
  sendSuccess(response, "Seller listings loaded.", result.items, result.meta);
};

export const createListing: RequestHandler = async (request, response) => {
  const input = parseCreateListing(request.body as unknown);
  const data = await sellerService.createListing(currentSeller(request), input);
  response.status(201).json({
    success: true,
    message: "Listing submitted for admin approval.",
    data,
  });
};

export const getListing: RequestHandler = async (request, response) => {
  const data = await sellerService.getSellerListing(
    currentSeller(request),
    parsePathParam(request.params.listingId, "listingId"),
  );
  sendSuccess(response, "Listing loaded.", data);
};

export const updateListing: RequestHandler = async (request, response) => {
  const input = parseUpdateListing(request.body as unknown);
  const data = await sellerService.updateListing(
    currentSeller(request),
    parsePathParam(request.params.listingId, "listingId"),
    input,
  );
  sendSuccess(response, "Listing updated.", data);
};

export const deleteListing: RequestHandler = async (request, response) => {
  const data = await sellerService.deleteListing(
    currentSeller(request),
    parsePathParam(request.params.listingId, "listingId"),
  );
  sendSuccess(response, "Listing deleted.", data);
};

export const getOrders: RequestHandler = async (request, response) => {
  const page = parsePageOptions(request.query.page, request.query.limit);
  const status = parseOrderStatus(request.query.status);
  const result = await sellerService.getSellerOrders(currentSeller(request), page, status);
  sendSuccess(response, "Seller orders loaded.", result.items, result.meta);
};

export const getOrder: RequestHandler = async (request, response) => {
  const data = await sellerService.getSellerOrder(
    currentSeller(request),
    parsePathParam(request.params.orderId, "orderId"),
  );
  sendSuccess(response, "Order loaded.", data);
};

export const processOrder: RequestHandler = async (request, response) => {
  const data = await sellerService.markOrderProcessing(
    currentSeller(request),
    parsePathParam(request.params.orderId, "orderId"),
  );
  sendSuccess(response, "Order marked as processing.", data);
};

export const shipOrder: RequestHandler = async (request, response) => {
  const data = await sellerService.markOrderShipped(
    currentSeller(request),
    parsePathParam(request.params.orderId, "orderId"),
  );
  sendSuccess(response, "Order marked as shipped.", data);
};

export const getProfile: RequestHandler = async (request, response) => {
  const data = await sellerService.getSellerProfile(currentSeller(request));
  sendSuccess(response, "Seller profile loaded.", data);
};

export const updateProfile: RequestHandler = async (request, response) => {
  const input = parseProfileUpdate(request.body as unknown);
  const data = await sellerService.updateSellerProfile(currentSeller(request), input);
  sendSuccess(response, "Seller profile updated.", data);
};
