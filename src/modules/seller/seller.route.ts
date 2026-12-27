import { Router } from "express";
import { requireApprovedSeller } from "../../middlewares/require-approved-seller.js";
import { requireAuthenticatedUser } from "../../middlewares/require-authenticated-user.js";
import * as sellerController from "./seller.controller.js";

const sellerRouter = Router();
sellerRouter.use(requireAuthenticatedUser, requireApprovedSeller);

sellerRouter.get("/stats", sellerController.getOverview);
sellerRouter.get("/analytics", sellerController.getAnalytics);

sellerRouter.get("/listings", sellerController.getListings);
sellerRouter.post("/listings", sellerController.createListing);
sellerRouter.get("/listings/:listingId", sellerController.getListing);
sellerRouter.patch("/listings/:listingId", sellerController.updateListing);
sellerRouter.delete("/listings/:listingId", sellerController.deleteListing);

sellerRouter.get("/orders", sellerController.getOrders);
sellerRouter.get("/orders/:orderId", sellerController.getOrder);
sellerRouter.patch("/orders/:orderId/ship", sellerController.shipOrder);

sellerRouter.get("/profile", sellerController.getProfile);
sellerRouter.patch("/profile", sellerController.updateProfile);

export default sellerRouter;
