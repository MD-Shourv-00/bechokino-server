import { Router } from "express";
import { requireAdmin } from "../../middlewares/require-admin.js";
import { requireAuthenticatedUser } from "../../middlewares/require-authenticated-user.js";
import * as adminController from "./admin.controller.js";

const adminRouter = Router();
adminRouter.use(requireAuthenticatedUser, requireAdmin);

// Overview & analytics
adminRouter.get("/stats", adminController.getOverview);

// Users
adminRouter.get("/users", adminController.getUsers);
adminRouter.get("/users/:userId", adminController.getUser);
adminRouter.patch("/users/:userId/ban", adminController.banUser);
adminRouter.patch("/users/:userId/promote", adminController.promoteUser);

// Sellers & applications
adminRouter.get("/sellers", adminController.getSellers);
adminRouter.patch("/sellers/:sellerId/status", adminController.updateSellerStatus);
adminRouter.get("/seller-applications", adminController.getSellerApplications);
adminRouter.get("/seller-applications/:applicationId", adminController.getSellerApplication);
adminRouter.patch(
  "/seller-applications/:applicationId/review",
  adminController.reviewSellerApplication,
);

// Listings
adminRouter.get("/listings", adminController.getListings);
adminRouter.get("/listings/:listingId", adminController.getListing);
adminRouter.patch("/listings/:listingId/approve", adminController.approveListing);
adminRouter.patch("/listings/:listingId/reject", adminController.rejectListing);
adminRouter.patch("/listings/:listingId/feature", adminController.featureListing);
adminRouter.delete("/listings/:listingId", adminController.removeListing);

// Categories
adminRouter.get("/categories", adminController.getCategories);
adminRouter.post("/categories", adminController.createCategory);
adminRouter.patch("/categories/:categoryId", adminController.updateCategory);
adminRouter.delete("/categories/:categoryId", adminController.deleteCategory);

// Orders
adminRouter.get("/orders", adminController.getOrders);
adminRouter.get("/orders/:orderId", adminController.getOrder);

// Transactions
adminRouter.get("/transactions", adminController.getTransactions);
adminRouter.get("/transactions/:transactionId", adminController.getTransaction);

// Reviews
adminRouter.get("/reviews", adminController.getReviews);
adminRouter.get("/reviews/:reviewId", adminController.getReview);
adminRouter.delete("/reviews/:reviewId", adminController.deleteReview);

export default adminRouter;
