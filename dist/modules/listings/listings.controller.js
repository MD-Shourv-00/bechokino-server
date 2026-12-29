import * as listingsService from "./listings.service.js";
import { parsePublicListingQuery } from "./listings.validation.js";
function sendSuccess(response, message, data, meta) {
    response.json({
        success: true,
        message,
        data,
        ...(meta === undefined ? {} : { meta }),
    });
}
export const getPublicListings = async (request, response) => {
    const query = parsePublicListingQuery(request.query);
    const result = await listingsService.listPublicListings(query);
    sendSuccess(response, "Listings loaded.", result.items, result.meta);
};
export const getPublicListingDetail = async (request, response) => {
    const listingId = typeof request.params.listingId === "string" ? request.params.listingId : "";
    const data = await listingsService.getPublicListingDetail(listingId);
    sendSuccess(response, "Listing loaded.", data);
};
