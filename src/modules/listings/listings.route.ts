import { Router } from "express";
import * as listingsController from "./listings.controller.js";

const listingsRouter = Router();

listingsRouter.get("/api/listings", listingsController.getPublicListings);
listingsRouter.get("/api/listings/:listingId", listingsController.getPublicListingDetail);

export default listingsRouter;
