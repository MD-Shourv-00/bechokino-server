import { ApiError } from "../../utils/api-error.js";
import * as sellerService from "./seller.service.js";
import { parseCreateListing, parseListingStatus, parseOrderStatus, parsePageOptions, parsePathParam, parseProfileUpdate, parseUpdateListing, } from "./seller.validation.js";
function currentSeller(request) {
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
    const data = await sellerService.getOverview(currentSeller(request));
    sendSuccess(response, "Seller overview loaded.", data);
};
export const getAnalytics = async (request, response) => {
    const data = await sellerService.getSalesAnalytics(currentSeller(request));
    sendSuccess(response, "Seller sales analytics loaded.", data);
};
export const getListings = async (request, response) => {
    const page = parsePageOptions(request.query.page, request.query.limit);
    const status = parseListingStatus(request.query.status);
    const result = await sellerService.getSellerListings(currentSeller(request), page, status);
    sendSuccess(response, "Seller listings loaded.", result.items, result.meta);
};
export const createListing = async (request, response) => {
    const input = parseCreateListing(request.body);
    const data = await sellerService.createListing(currentSeller(request), input);
    response.status(201).json({
        success: true,
        message: "Listing submitted for admin approval.",
        data,
    });
};
export const getListing = async (request, response) => {
    const data = await sellerService.getSellerListing(currentSeller(request), parsePathParam(request.params.listingId, "listingId"));
    sendSuccess(response, "Listing loaded.", data);
};
export const updateListing = async (request, response) => {
    const input = parseUpdateListing(request.body);
    const data = await sellerService.updateListing(currentSeller(request), parsePathParam(request.params.listingId, "listingId"), input);
    sendSuccess(response, "Listing updated.", data);
};
export const deleteListing = async (request, response) => {
    const data = await sellerService.deleteListing(currentSeller(request), parsePathParam(request.params.listingId, "listingId"));
    sendSuccess(response, "Listing deleted.", data);
};
export const getOrders = async (request, response) => {
    const page = parsePageOptions(request.query.page, request.query.limit);
    const status = parseOrderStatus(request.query.status);
    const result = await sellerService.getSellerOrders(currentSeller(request), page, status);
    sendSuccess(response, "Seller orders loaded.", result.items, result.meta);
};
export const getOrder = async (request, response) => {
    const data = await sellerService.getSellerOrder(currentSeller(request), parsePathParam(request.params.orderId, "orderId"));
    sendSuccess(response, "Order loaded.", data);
};
export const processOrder = async (request, response) => {
    const data = await sellerService.markOrderProcessing(currentSeller(request), parsePathParam(request.params.orderId, "orderId"));
    sendSuccess(response, "Order marked as processing.", data);
};
export const shipOrder = async (request, response) => {
    const data = await sellerService.markOrderShipped(currentSeller(request), parsePathParam(request.params.orderId, "orderId"));
    sendSuccess(response, "Order marked as shipped.", data);
};
export const getProfile = async (request, response) => {
    const data = await sellerService.getSellerProfile(currentSeller(request));
    sendSuccess(response, "Seller profile loaded.", data);
};
export const updateProfile = async (request, response) => {
    const input = parseProfileUpdate(request.body);
    const data = await sellerService.updateSellerProfile(currentSeller(request), input);
    sendSuccess(response, "Seller profile updated.", data);
};
