import type { Request, RequestHandler, Response } from "express";
import { ApiError } from "../../utils/api-error.js";
import * as adminService from "./admin.service.js";
import { getAdminStats } from "./admin.stats.service.js";
import {
  parseAdminCategoryListQuery,
  parseAdminIdParam,
  parseAdminListingListQuery,
  parseAdminOrderListQuery,
  parseAdminQueryObject,
  parseAdminUserListQuery,
  parseApplicationListQuery,
  parseApplicationReviewInput,
  parseBanInput,
  parseCreateCategory,
  parseListingFeatureInput,
  parseListingRejectInput,
  parsePromoteInput,
  parseReviewListQuery,
  parseSellerListQuery,
  parseSellerStatusInput,
  parseTransactionListQuery,
  parseTransactionParam,
  parseUpdateCategory,
} from "./admin.validation.js";

function requireAdminPrincipal(request: Request) {
  const user = request.authenticatedUser;
  if (!user) {
    throw new ApiError(401, "Authentication is required.");
  }
  if (user.role !== "admin") {
    throw new ApiError(403, "An administrator account is required.");
  }
  return user;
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

function queryObject(request: Request): Record<string, unknown> {
  return parseAdminQueryObject(request.query as unknown);
}

function idParam(request: Request, field: string): string {
  return parseAdminIdParam(request.params[field], field);
}

// ---------------------------------------------------------------------------
// Overview & analytics
// ---------------------------------------------------------------------------

export const getOverview: RequestHandler = async (_request, response) => {
  const data = await getAdminStats();
  sendSuccess(response, "Admin overview loaded.", data);
};

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export const getUsers: RequestHandler = async (request, response) => {
  const query = parseAdminUserListQuery(queryObject(request));
  const result = await adminService.listUsers(query);
  sendSuccess(response, "Users loaded.", result.items, result.meta);
};

export const getUser: RequestHandler = async (request, response) => {
  const data = await adminService.getUserDetail(idParam(request, "userId"));
  sendSuccess(response, "User loaded.", data);
};

export const banUser: RequestHandler = async (request, response) => {
  const admin = requireAdminPrincipal(request);
  const input = parseBanInput(request.body as unknown);
  const data = await adminService.setUserBan(admin, idParam(request, "userId"), input);
  sendSuccess(response, input.isBanned ? "User banned." : "User unbanned.", data);
};

export const promoteUser: RequestHandler = async (request, response) => {
  const admin = requireAdminPrincipal(request);
  const input = parsePromoteInput(request.body as unknown);
  const data = await adminService.promoteUser(admin, idParam(request, "userId"), input);
  sendSuccess(
    response,
    input.role === "admin" ? "User promoted to administrator." : "User promoted to seller.",
    data,
  );
};

// ---------------------------------------------------------------------------
// Seller applications & sellers
// ---------------------------------------------------------------------------

export const getSellerApplications: RequestHandler = async (request, response) => {
  const query = parseApplicationListQuery(queryObject(request));
  const result = await adminService.listSellerApplications(query);
  sendSuccess(response, "Seller applications loaded.", result.items, result.meta);
};

export const getSellerApplication: RequestHandler = async (request, response) => {
  const data = await adminService.getSellerApplication(idParam(request, "applicationId"));
  sendSuccess(response, "Seller application loaded.", data);
};

export const reviewSellerApplication: RequestHandler = async (request, response) => {
  const admin = requireAdminPrincipal(request);
  const input = parseApplicationReviewInput(request.body as unknown);
  const data = await adminService.reviewSellerApplication(
    admin,
    idParam(request, "applicationId"),
    input,
  );
  sendSuccess(
    response,
    input.action === "approve" ? "Seller application approved." : "Seller application rejected.",
    data,
  );
};

export const getSellers: RequestHandler = async (request, response) => {
  const query = parseSellerListQuery(queryObject(request));
  const result = await adminService.listSellers(query);
  sendSuccess(response, "Sellers loaded.", result.items, result.meta);
};

export const updateSellerStatus: RequestHandler = async (request, response) => {
  const admin = requireAdminPrincipal(request);
  const input = parseSellerStatusInput(request.body as unknown);
  const data = await adminService.updateSellerStatus(
    admin,
    idParam(request, "sellerId"),
    input,
  );
  sendSuccess(
    response,
    input.action === "suspend" ? "Seller suspended." : "Seller reinstated.",
    data,
  );
};

// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------

export const getListings: RequestHandler = async (request, response) => {
  const query = parseAdminListingListQuery(queryObject(request));
  const result = await adminService.listListings(query);
  sendSuccess(response, "Listings loaded.", result.items, result.meta);
};

export const getListing: RequestHandler = async (request, response) => {
  const data = await adminService.getListingDetail(idParam(request, "listingId"));
  sendSuccess(response, "Listing loaded.", data);
};

export const approveListing: RequestHandler = async (request, response) => {
  const data = await adminService.approveListing(idParam(request, "listingId"));
  sendSuccess(response, "Listing approved.", data);
};

export const rejectListing: RequestHandler = async (request, response) => {
  const input = parseListingRejectInput(request.body as unknown);
  const data = await adminService.rejectListing(idParam(request, "listingId"), input);
  sendSuccess(response, "Listing rejected.", data);
};

export const featureListing: RequestHandler = async (request, response) => {
  const input = parseListingFeatureInput(request.body as unknown);
  const data = await adminService.featureListing(idParam(request, "listingId"), input);
  sendSuccess(
    response,
    input.isFeatured ? "Listing featured." : "Listing unfeatured.",
    data,
  );
};

export const removeListing: RequestHandler = async (request, response) => {
  const data = await adminService.removeListing(idParam(request, "listingId"));
  sendSuccess(response, "Listing removed.", data);
};

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export const getCategories: RequestHandler = async (request, response) => {
  const query = parseAdminCategoryListQuery(queryObject(request));
  const result = await adminService.listCategories(query);
  sendSuccess(response, "Categories loaded.", result.items, result.meta);
};

export const createCategory: RequestHandler = async (request, response) => {
  const input = parseCreateCategory(request.body as unknown);
  const data = await adminService.createCategory(input);
  response.status(201).json({ success: true, message: "Category created.", data });
};

export const updateCategory: RequestHandler = async (request, response) => {
  const input = parseUpdateCategory(request.body as unknown);
  const data = await adminService.updateCategory(idParam(request, "categoryId"), input);
  sendSuccess(response, "Category updated.", data);
};

export const deleteCategory: RequestHandler = async (request, response) => {
  const data = await adminService.deleteCategory(idParam(request, "categoryId"));
  sendSuccess(response, "Category deleted.", data);
};

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export const getOrders: RequestHandler = async (request, response) => {
  const query = parseAdminOrderListQuery(queryObject(request));
  const result = await adminService.listOrders(query);
  sendSuccess(response, "Orders loaded.", result.items, result.meta);
};

export const getOrder: RequestHandler = async (request, response) => {
  const data = await adminService.getOrderDetail(idParam(request, "orderId"));
  sendSuccess(response, "Order loaded.", data);
};

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

export const getTransactions: RequestHandler = async (request, response) => {
  const query = parseTransactionListQuery(queryObject(request));
  const result = await adminService.listTransactions(query);
  sendSuccess(response, "Transactions loaded.", result.items, result.meta);
};

export const getTransaction: RequestHandler = async (request, response) => {
  const data = await adminService.getTransactionDetail(
    parseTransactionParam(request.params.transactionId),
  );
  sendSuccess(response, "Transaction loaded.", data);
};

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

export const getReviews: RequestHandler = async (request, response) => {
  const query = parseReviewListQuery(queryObject(request));
  const result = await adminService.listReviews(query);
  sendSuccess(response, "Reviews loaded.", result.items, result.meta);
};

export const getReview: RequestHandler = async (request, response) => {
  const data = await adminService.getReviewDetail(idParam(request, "reviewId"));
  sendSuccess(response, "Review loaded.", data);
};

export const deleteReview: RequestHandler = async (request, response) => {
  const data = await adminService.removeReview(idParam(request, "reviewId"));
  sendSuccess(response, "Review removed.", data);
};
