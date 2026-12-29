import { Router } from "express";
import adminRouter from "../modules/admin/admin.route.js";
import aiRouter from "../modules/ai/ai.route.js";
import buyerRouter from "../modules/buyer/buyer.route.js";
import categoriesRouter from "../modules/categories/categories.route.js";
import listingsRouter from "../modules/listings/listings.route.js";
import paymentsRouter from "../modules/payments/payments.route.js";
import sellerRouter from "../modules/seller/seller.route.js";

const routes = Router();
routes.use(paymentsRouter);
routes.use(buyerRouter);
routes.use("/api/seller", sellerRouter);
routes.use("/api/admin", adminRouter);
routes.use(categoriesRouter);
routes.use(listingsRouter);
routes.use(aiRouter);

export default routes;
