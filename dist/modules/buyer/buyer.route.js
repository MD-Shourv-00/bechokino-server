import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import * as buyerController from "./buyer.controller.js";
const buyerRouter = Router();
// Scope auth middleware to buyer route prefixes only so it cannot intercept
// seller/admin (or future public) API paths.
for (const prefix of [
    "/api/user",
    "/api/orders",
    "/api/users",
    "/api/reviews",
    "/api/seller-applications",
]) {
    buyerRouter.use(prefix, authenticate, authorize("buyer"));
}
buyerRouter.get("/api/user/stats", buyerController.getOverview);
buyerRouter.post("/api/orders", buyerController.createOrder);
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
