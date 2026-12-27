import { Router } from "express";
import buyerRouter from "../modules/buyer/buyer.route.js";
import sellerRouter from "../modules/seller/seller.route.js";

const routes = Router();
routes.use(buyerRouter);
routes.use("/api/seller", sellerRouter);

export default routes;
