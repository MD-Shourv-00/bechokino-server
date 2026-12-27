import { Router } from "express";
import { requireAuthenticatedUser } from "../../middlewares/require-authenticated-user.js";
import { requireBuyerAccess } from "../../middlewares/require-buyer-access.js";
import * as buyerController from "./buyer.controller.js";

const buyerRouter = Router();
buyerRouter.use(requireAuthenticatedUser, requireBuyerAccess);

buyerRouter.get("/api/user/stats", buyerController.getOverview);

buyerRouter.get("/api/orders/me", buyerController.getOrders);
buyerRouter.get("/api/orders/:orderId", buyerController.getOrder);
buyerRouter.patch("/api/orders/:orderId/deliver", buyerController.markOrderDelivered);

buyerRouter.get("/api/users/me", buyerController.getProfile);
buyerRouter.patch("/api/users/me", buyerController.updateProfile);
buyerRouter.get("/api/users/me/wishlist", buyerController.getWishlist);
buyerRouter.post("/api/users/me/wishlist/:listingId", buyerController.addWishlistItem);
buyerRouter.delete("/api/users/me/wishlist/:listingId", buyerController.removeWishlistItem);

buyerRouter.get("/api/reviews/me", buyerController.getReviews);
buyerRouter.post("/api/reviews", buyerController.createReview);

buyerRouter.get("/api/seller-applications/me", buyerController.getSellerApplication);
buyerRouter.post("/api/seller-applications", buyerController.createSellerApplication);

export default buyerRouter;
