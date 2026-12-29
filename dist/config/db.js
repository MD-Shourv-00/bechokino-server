import { MongoClient } from "mongodb";
let mongoClient = null;
let connectionPromise = null;
let disconnectionPromise = null;
function getMongoUri() {
    const uri = process.env.MONGODB_CONNECTION_URI?.trim();
    if (!uri) {
        throw new Error("Missing required environment variable: MONGODB_CONNECTION_URI.");
    }
    return uri;
}
/** Connect once and share the in-flight connection promise across callers. */
export async function connectDatabase() {
    if (disconnectionPromise) {
        await disconnectionPromise;
    }
    if (mongoClient) {
        return mongoClient;
    }
    if (connectionPromise) {
        return connectionPromise;
    }
    const client = new MongoClient(getMongoUri());
    const pendingConnection = client
        .connect()
        .then((connectedClient) => {
        mongoClient = connectedClient;
        console.info("MongoDB connection established.");
        return connectedClient;
    })
        .catch(async () => {
        await client.close().catch(() => undefined);
        throw new Error("MongoDB connection failed. Check the configured URI and database network access.");
    });
    connectionPromise = pendingConnection;
    try {
        return await pendingConnection;
    }
    finally {
        if (connectionPromise === pendingConnection) {
            connectionPromise = null;
        }
    }
}
/** Return the configured database only after the connection is ready. */
export function getDatabase() {
    if (!mongoClient) {
        throw new Error("MongoDB is not connected. Call connectDatabase() first.");
    }
    const databaseName = process.env.MONGODB_DB_NAME?.trim() || "bechokino";
    return mongoClient.db(databaseName);
}
/** Close the shared connection; repeated calls share the same close operation. */
export async function disconnectDatabase() {
    if (disconnectionPromise) {
        return disconnectionPromise;
    }
    const pendingDisconnection = (async () => {
        if (connectionPromise) {
            try {
                await connectionPromise;
            }
            catch {
                return;
            }
        }
        const activeClient = mongoClient;
        if (!activeClient) {
            return;
        }
        mongoClient = null;
        await activeClient.close();
    })();
    disconnectionPromise = pendingDisconnection;
    try {
        await pendingDisconnection;
    }
    finally {
        if (disconnectionPromise === pendingDisconnection) {
            disconnectionPromise = null;
        }
    }
}
