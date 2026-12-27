import "dotenv/config";
import app from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/db.js";

const DEFAULT_PORT = 5000;

let httpServer: ReturnType<typeof app.listen> | null = null;
let shutdownRequested = false;
let shutdownPromise: Promise<void> | null = null;

function getPort(): number {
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

async function closeHttpServer(): Promise<void> {
  const activeServer = httpServer;
  if (!activeServer?.listening) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    activeServer.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function shutdown(signal: NodeJS.Signals | "HTTP server error"): Promise<void> {
  if (shutdownPromise) {
    return shutdownPromise;
  }

  shutdownRequested = true;
  shutdownPromise = (async () => {
    console.info(`Received ${signal}; shutting down.`);

    try {
      await closeHttpServer();
    } catch {
      console.error("HTTP server shutdown failed.");
      process.exitCode = 1;
    }

    try {
      await disconnectDatabase();
    } catch {
      console.error("MongoDB disconnection failed.");
      process.exitCode = 1;
    }

    console.info("Shutdown complete.");
  })();

  return shutdownPromise;
}

async function startServer(): Promise<void> {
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
      const listeningPort =
        typeof address === "object" && address ? address.port : port;
      console.info(`BechoKino API listening on port ${listeningPort}.`);
    });

    httpServer.once("error", () => {
      console.error("HTTP server error; shutting down.");
      process.exitCode = 1;
      void shutdown("HTTP server error");
    });
  } catch {
    console.error(
      "Server startup failed. Check PORT, MONGODB_CONNECTION_URI, and MongoDB availability.",
    );
    process.exitCode = 1;

    try {
      await disconnectDatabase();
    } catch {
      console.error("MongoDB cleanup after startup failure failed.");
    }
  }
}

void startServer();
