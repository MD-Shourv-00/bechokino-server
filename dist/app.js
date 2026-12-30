import express from "express";
import cors from "cors";
import { connectDatabase } from "./config/db.js";
import { getAllowedOrigins } from "./config/cors.js";
import { errorHandler } from "./middlewares/error-handler.js";
import routes from "./routes/index.js";
import { ApiError } from "./utils/api-error.js";
const app = express();
app.use(cors({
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
}));
// Stripe signature verification needs the exact raw request bytes, so the
// webhook path is parsed as a Buffer before the global JSON parser runs.
app.use("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }));
app.use(express.json());
// Serverless deployments invoke this app directly (without src/server.ts), so
// make sure the shared MongoDB connection is ready. In the long-running server
// this is a no-op after the startup connection.
app.use(async (_request, _response, next) => {
    try {
        await connectDatabase();
        next();
    }
    catch (error) {
        next(error);
    }
});
app.use(routes);
app.use((request, response) => {
    response.status(404).json({
        success: false,
        message: `API endpoint not found: ${request.method} ${request.path}`,
    });
});
app.use(errorHandler);
export default app;
