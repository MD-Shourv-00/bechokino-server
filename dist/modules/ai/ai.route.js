import { Router } from "express";
import { createRateLimiter } from "../../middlewares/rate-limit.js";
import * as aiController from "./ai.controller.js";
const aiRouter = Router();
// Public endpoint: 20 chat requests per IP per minute. Guests do not need a
// Better Auth session; optional cookies are ignored.
const aiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
});
aiRouter.post("/api/ai/chat", aiRateLimiter, aiController.chat);
export default aiRouter;
