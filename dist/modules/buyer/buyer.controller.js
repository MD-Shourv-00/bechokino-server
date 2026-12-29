import { ApiError } from "../../utils/api-error.js";
import * as buyerService from "./buyer.service.js";
import { parseBuyerProfileUpdate, parseCreateOrder, parseCreateReview, parseSellerApplication, } from "./buyer.validation.js";
import { parseOrderStatus, parsePageOptions, parsePathParam } from "../seller/seller.validation.js";
function currentBuyer(request) {
    if (!request.authenticatedUser) {
        throw new ApiError(401, "Authentication is required.");
    }
    return request.authenticatedUser;
}
function sendSuccess(response, message, data, meta) {
    response.json({
        success: true,
        message,
        data,
        ...(meta === undefined ? {} : { meta }),
    });
}
export const getOverview = async (request, response) => {
    const data = await buyerService.getBuyerOverview(currentBuyer(request));
    sendSuccess(response, "Buyer overview loaded.", data);
};
export const getOrders = async (request, response) => {
    const page = parsePageOptions(request.query.page, request.query.limit);
    const status = parseOrderStatus(request.query.status);
    const result = await buyerService.getBuyerOrders(currentBuyer(request), page, status);
    sendSuccess(response, "Buyer orders loaded.", result.items, result.meta);
};
export const createOrder = async (request, response) => {
    const input = parseCreateOrder(request.body);
    const data = await buyerService.createOrder(currentBuyer(request), input);
    response.status(201).json({
        success: true,
        message: "Order created and checkout session started.",
        data,
    });
};
export const getOrder = async (request, response) => {
    const data = await buyerService.getBuyerOrder(currentBuyer(request), parsePathParam(request.params.orderId, "orderId"));
    sendSuccess(response, "Order loaded.", data);
};
export const markOrderDelivered = async (request, response) => {
    const data = await buyerService.markBuyerOrderDelivered(currentBuyer(request), parsePathParam(request.params.orderId, "orderId"));
    sendSuccess(response, "Order marked as delivered.", data);
};
export const getWishlist = async (request, response) => {
    const data = await buyerService.getBuyerWishlist(currentBuyer(request));
    sendSuccess(response, "Wishlist loaded.", data);
};
export const addWishlistItem = async (request, response) => {
    const data = await buyerService.addWishlistItem(currentBuyer(request), parsePathParam(request.params.listingId, "listingId"));
    sendSuccess(response, "Listing added to wishlist.", data);
};
export const removeWishlistItem = async (request, response) => {
    const data = await buyerService.removeWishlistItem(currentBuyer(request), parsePathParam(request.params.listingId, "listingId"));
    sendSuccess(response, "Listing removed from wishlist.", data);
};
export const getReviews = async (request, response) => {
    const page = parsePageOptions(request.query.page, request.query.limit);
    const result = await buyerService.getBuyerReviews(currentBuyer(request), page);
    sendSuccess(response, "Buyer reviews loaded.", result.items, result.meta);
};
export const createReview = async (request, response) => {
    const input = parseCreateReview(request.body);
    const data = await buyerService.createBuyerReview(currentBuyer(request), input);
    response.status(201).json({ success: true, message: "Review submitted.", data });
};
export const getProfile = async (request, response) => {
    const data = await buyerService.getBuyerProfile(currentBuyer(request));
    sendSuccess(response, "Buyer profile loaded.", data);
};
export const updateProfile = async (request, response) => {
    const input = parseBuyerProfileUpdate(request.body);
    const data = await buyerService.updateBuyerProfile(currentBuyer(request), input);
    sendSuccess(response, "Buyer profile updated.", data);
};
export const getSellerApplication = async (request, response) => {
    const data = await buyerService.getSellerApplicationStatus(currentBuyer(request));
    sendSuccess(response, "Seller application status loaded.", data);
};
export const createSellerApplication = async (request, response) => {
    const input = parseSellerApplication(request.body);
    const data = await buyerService.createSellerApplication(currentBuyer(request), input);
    response.status(201).json({ success: true, message: "Seller application submitted for review.", data });
};
