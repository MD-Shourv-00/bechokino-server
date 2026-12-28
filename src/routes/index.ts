import { Router } from "express";
import adminRouter from "../modules/admin/admin.route.js";
import buyerRouter from "../modules/buyer/buyer.route.js";
import sellerRouter from "../modules/seller/seller.route.js";

const routes = Router();
routes.use(buyerRouter);
routes.use("/api/seller", sellerRouter);
routes.use("/api/admin", adminRouter);

export default routes;
