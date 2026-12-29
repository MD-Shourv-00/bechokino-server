import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import * as paymentsController from "./payments.controller.js";

const paymentsRouter = Router();

// Public endpoint authenticated by the Stripe signature, not a session cookie.
// The raw body middleware is mounted for this path in `src/app.ts`.
paymentsRouter.post("/api/payments/webhook", paymentsController.handleWebhook);

paymentsRouter.get(
  "/api/payments/verify/:sessionId",
  authenticate,
  authorize("buyer"),
  paymentsController.verifyCheckoutSession,
);

export default paymentsRouter;
