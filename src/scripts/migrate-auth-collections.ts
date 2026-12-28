import "dotenv/config";
import type { Db, IndexDescriptionInfo } from "mongodb";
import { connectDatabase, disconnectDatabase, getDatabase } from "../config/db.js";

const COLLECTION_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["user", "users"],
  ["session", "sessions"],
  ["account", "accounts"],
  ["verification", "verifications"],
];

function indexOptions(index: IndexDescriptionInfo): Record<string, unknown> {
  const options: Record<string, unknown> = {};
  if (index.name) options.name = index.name;
  if (index.unique) options.unique = true;
  if (index.sparse) options.sparse = true;
  if (index.expireAfterSeconds !== undefined) {
    options.expireAfterSeconds = index.expireAfterSeconds;
  }
  if (index.partialFilterExpression) {
    options.partialFilterExpression = index.partialFilterExpression;
  }
  if (index.collation) options.collation = index.collation;
  return options;
}

async function copyCollection(db: Db, sourceName: string, targetName: string): Promise<void> {
  const existing = await db.listCollections({ name: sourceName }).toArray();
  if (existing.length === 0) {
    console.info(`${sourceName}: source collection not found; skipped.`);
    return;
  }

  const source = db.collection(sourceName);
  const target = db.collection(targetName);
  const documents = await source.find({}).toArray();
  let copied = 0;
  for (const document of documents) {
    await target.replaceOne({ _id: document._id }, document, { upsert: true });
    copied += 1;
  }

  let indexesCopied = 0;
  try {
    const indexes = await source.listIndexes().toArray();
    for (const index of indexes) {
      if (index.name === "_id_") continue;
      try {
        await target.createIndex(index.key, indexOptions(index));
        indexesCopied += 1;
      } catch (error) {
        console.warn(
          `${targetName}: could not copy index ${index.name ?? "(unnamed)"}: ${
            error instanceof Error ? error.message : "unknown error"
          }`,
        );
      }
    }
  } catch {
    console.warn(`${targetName}: source indexes could not be listed.`);
  }

  console.info(
    `${sourceName} -> ${targetName}: copied/updated ${copied} document(s), ${indexesCopied} index(es).`,
  );
}

async function main(): Promise<void> {
  await connectDatabase();
  try {
    const db = getDatabase();
    for (const [sourceName, targetName] of COLLECTION_PAIRS) {
      await copyCollection(db, sourceName, targetName);
    }
    console.info("Auth collection migration finished. Source collections were left unchanged.");
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  console.error(
    "Auth collection migration failed:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
});
