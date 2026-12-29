import express, { type Express } from "express";
import cors from "cors";
import { getAllowedOrigins } from "./config/cors.js";
import { errorHandler } from "./middlewares/error-handler.js";
import routes from "./routes/index.js";
import { ApiError } from "./utils/api-error.js";

const app: Express = express();

app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header are same-origin, server-to-server
      // or command-line clients; browsers must match the allowlist.
      if (!origin) {
        callback(null, true);
        return;
      }
      if (!getAllowedOrigins().includes(origin)) {
        callback(new ApiError(403, "This origin is not allowed to access the API."));
        return;
      }
      callback(null, true);
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Accept", "Content-Type"],
    maxAge: 600,
  }),
);
// Stripe signature verification needs the exact raw request bytes, so the
// webhook path is parsed as a Buffer before the global JSON parser runs.
app.use("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }));
app.use(express.json());
app.use(routes);
app.use(errorHandler);

export default app;
