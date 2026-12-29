import "dotenv/config";
import app from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/db.js";
const DEFAULT_PORT = 5000;
let httpServer = null;
let shutdownRequested = false;
let shutdownPromise = null;
function getPort() {
    const portValue = process.env.PORT?.trim();
    if (!portValue) {
        return DEFAULT_PORT;
    }
    const port = Number(portValue);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error("PORT must be an integer between 1 and 65535.");
    }
    return port;
}
async function closeHttpServer() {
    const activeServer = httpServer;
    if (!activeServer?.listening) {
        return;
    }
    await new Promise((resolve, reject) => {
        activeServer.close((error) => {
            if (error) {
                reject(error);
                return;
            }
            resolve();
        });
    });
}
function shutdown(signal) {
    if (shutdownPromise) {
        return shutdownPromise;
    }
    shutdownRequested = true;
    shutdownPromise = (async () => {
        console.info(`Received ${signal}; shutting down.`);
        try {
            await closeHttpServer();
        }
        catch (error) {
            console.error("HTTP server shutdown failed:", error);
            process.exitCode = 1;
        }
        try {
            await disconnectDatabase();
        }
        catch (error) {
            console.error("MongoDB disconnection failed:", error);
            process.exitCode = 1;
        }
        console.info("Shutdown complete.");
    })();
    return shutdownPromise;
}
async function startServer() {
    process.once("SIGINT", () => void shutdown("SIGINT"));
    process.once("SIGTERM", () => void shutdown("SIGTERM"));
    try {
        const port = getPort();
        await connectDatabase();
        if (shutdownRequested) {
            await shutdownPromise;
            return;
        }
        httpServer = app.listen(port, () => {
            const address = httpServer?.address();
            const listeningPort = typeof address === "object" && address
                ? address.port
                : port;
            console.info(`BechoKino API listening on port ${listeningPort}.`);
        });
        httpServer.once("error", (error) => {
            console.error("HTTP Server Error Details:", error);
            process.exitCode = 1;
            void shutdown("HTTP server error");
        });
    }
    catch (error) {
        console.error("Server startup failed:", error);
        process.exitCode = 1;
        try {
            await disconnectDatabase();
        }
        catch (dbError) {
            console.error("MongoDB cleanup after startup failure failed:", dbError);
        }
    }
}
void startServer();
