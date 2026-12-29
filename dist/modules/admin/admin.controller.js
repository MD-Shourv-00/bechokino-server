import { ApiError } from "../../utils/api-error.js";
import * as adminService from "./admin.service.js";
import { getAdminStats } from "./admin.stats.service.js";
import { parseAdminCategoryListQuery, parseAdminIdParam, parseAdminListingListQuery, parseAdminOrderListQuery, parseAdminQueryObject, parseAdminUserListQuery, parseApplicationListQuery, parseApplicationReviewInput, parseBanInput, parseCreateCategory, parseListingFeatureInput, parseListingRejectInput, parsePromoteInput, parseReviewListQuery, parseSellerListQuery, parseSellerStatusInput, parseTransactionListQuery, parseTransactionParam, parseUpdateCategory, } from "./admin.validation.js";
function requireAdminPrincipal(request) {
    const user = request.authenticatedUser;
    if (!user) {
        throw new ApiError(401, "Authentication is required.");
    }
    if (user.role !== "admin") {
        throw new ApiError(403, "An administrator account is required.");
    }
    return user;
}
function sendSuccess(response, message, data, meta) {
    response.json({
        success: true,
        message,
        data,
        ...(meta === undefined ? {} : { meta }),
    });
}
function queryObject(request) {
    return parseAdminQueryObject(request.query);
}
function idParam(request, field) {
    return parseAdminIdParam(request.params[field], field);
}
// ---------------------------------------------------------------------------
// Overview & analytics
// ---------------------------------------------------------------------------
export const getOverview = async (_request, response) => {
    const data = await getAdminStats();
    sendSuccess(response, "Admin overview loaded.", data);
};
// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
export const getUsers = async (request, response) => {
    const query = parseAdminUserListQuery(queryObject(request));
    const result = await adminService.listUsers(query);
    sendSuccess(response, "Users loaded.", result.items, result.meta);
};
export const getUser = async (request, response) => {
    const data = await adminService.getUserDetail(idParam(request, "userId"));
    sendSuccess(response, "User loaded.", data);
};
export const banUser = async (request, response) => {
    const admin = requireAdminPrincipal(request);
    const input = parseBanInput(request.body);
    const data = await adminService.setUserBan(admin, idParam(request, "userId"), input);
    sendSuccess(response, input.isBanned ? "User banned." : "User unbanned.", data);
};
export const promoteUser = async (request, response) => {
    const admin = requireAdminPrincipal(request);
    const input = parsePromoteInput(request.body);
    const data = await adminService.promoteUser(admin, idParam(request, "userId"), input);
    sendSuccess(response, input.role === "admin" ? "User promoted to administrator." : "User promoted to seller.", data);
};
// ---------------------------------------------------------------------------
// Seller applications & sellers
// ---------------------------------------------------------------------------
export const getSellerApplications = async (request, response) => {
    const query = parseApplicationListQuery(queryObject(request));
    const result = await adminService.listSellerApplications(query);
    sendSuccess(response, "Seller applications loaded.", result.items, result.meta);
};
export const getSellerApplication = async (request, response) => {
    const data = await adminService.getSellerApplication(idParam(request, "applicationId"));
    sendSuccess(response, "Seller application loaded.", data);
};
export const reviewSellerApplication = async (request, response) => {
    const admin = requireAdminPrincipal(request);
    const input = parseApplicationReviewInput(request.body);
    const data = await adminService.reviewSellerApplication(admin, idParam(request, "applicationId"), input);
    sendSuccess(response, input.action === "approve" ? "Seller application approved." : "Seller application rejected.", data);
};
export const getSellers = async (request, response) => {
    const query = parseSellerListQuery(queryObject(request));
    const result = await adminService.listSellers(query);
    sendSuccess(response, "Sellers loaded.", result.items, result.meta);
};
export const updateSellerStatus = async (request, response) => {
    const admin = requireAdminPrincipal(request);
    const input = parseSellerStatusInput(request.body);
    const data = await adminService.updateSellerStatus(admin, idParam(request, "sellerId"), input);
    sendSuccess(response, input.action === "suspend" ? "Seller suspended." : "Seller reinstated.", data);
};
// ---------------------------------------------------------------------------
// Listings
// ---------------------------------------------------------------------------
export const getListings = async (request, response) => {
    const query = parseAdminListingListQuery(queryObject(request));
    const result = await adminService.listListings(query);
    sendSuccess(response, "Listings loaded.", result.items, result.meta);
};
export const getListing = async (request, response) => {
    const data = await adminService.getListingDetail(idParam(request, "listingId"));
    sendSuccess(response, "Listing loaded.", data);
};
export const approveListing = async (request, response) => {
    const data = await adminService.approveListing(idParam(request, "listingId"));
    sendSuccess(response, "Listing approved.", data);
};
export const rejectListing = async (request, response) => {
    const input = parseListingRejectInput(request.body);
    const data = await adminService.rejectListing(idParam(request, "listingId"), input);
    sendSuccess(response, "Listing rejected.", data);
};
export const featureListing = async (request, response) => {
    const input = parseListingFeatureInput(request.body);
    const data = await adminService.featureListing(idParam(request, "listingId"), input);
    sendSuccess(response, input.isFeatured ? "Listing featured." : "Listing unfeatured.", data);
};
export const removeListing = async (request, response) => {
    const data = await adminService.removeListing(idParam(request, "listingId"));
    sendSuccess(response, "Listing removed.", data);
};
// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export const getCategories = async (request, response) => {
    const query = parseAdminCategoryListQuery(queryObject(request));
    const result = await adminService.listCategories(query);
    sendSuccess(response, "Categories loaded.", result.items, result.meta);
};
export const createCategory = async (request, response) => {
    const input = parseCreateCategory(request.body);
    const data = await adminService.createCategory(input);
    response.status(201).json({ success: true, message: "Category created.", data });
};
export const updateCategory = async (request, response) => {
    const input = parseUpdateCategory(request.body);
    const data = await adminService.updateCategory(idParam(request, "categoryId"), input);
    sendSuccess(response, "Category updated.", data);
};
export const deleteCategory = async (request, response) => {
    const data = await adminService.deleteCategory(idParam(request, "categoryId"));
    sendSuccess(response, "Category deleted.", data);
};
// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
export const getOrders = async (request, response) => {
    const query = parseAdminOrderListQuery(queryObject(request));
    const result = await adminService.listOrders(query);
    sendSuccess(response, "Orders loaded.", result.items, result.meta);
};
export const getOrder = async (request, response) => {
    const data = await adminService.getOrderDetail(idParam(request, "orderId"));
    sendSuccess(response, "Order loaded.", data);
};
// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------
export const getTransactions = async (request, response) => {
    const query = parseTransactionListQuery(queryObject(request));
    const result = await adminService.listTransactions(query);
    sendSuccess(response, "Transactions loaded.", result.items, result.meta);
};
export const getTransaction = async (request, response) => {
    const data = await adminService.getTransactionDetail(parseTransactionParam(request.params.transactionId));
    sendSuccess(response, "Transaction loaded.", data);
};
// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------
export const getReviews = async (request, response) => {
    const query = parseReviewListQuery(queryObject(request));
    const result = await adminService.listReviews(query);
    sendSuccess(response, "Reviews loaded.", result.items, result.meta);
};
export const getReview = async (request, response) => {
    const data = await adminService.getReviewDetail(idParam(request, "reviewId"));
    sendSuccess(response, "Review loaded.", data);
};
export const deleteReview = async (request, response) => {
    const data = await adminService.removeReview(idParam(request, "reviewId"));
    sendSuccess(response, "Review removed.", data);
};
