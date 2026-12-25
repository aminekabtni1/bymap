import mongoose from "mongoose";
import { pino } from "pino";
import { readConfig } from "../config.js";
import { connectDatabase } from "../database/connect.js";
import { ensureIndexes } from "../database/indexes.js";
const log = pino();
try {
  await connectDatabase(readConfig());
  await ensureIndexes();
  for (const collection of Object.values(mongoose.connection.collections)) {
    const indexes = await collection.indexes();
    log.info(
      {
        collection: collection.name,
        indexes: indexes.map((index) => index.name),
      },
      "Collection ready",
    );
  }
} catch (error) {
  log.error(
    {
      type: error instanceof Error ? error.name : "Unknown",
      code: error instanceof Error && "code" in error ? error.code : undefined,
    },
    "Initialization failed. Check connection, unique values and existing index definitions.",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
