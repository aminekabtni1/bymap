import mongoose from "mongoose";
import type { readConfig } from "../config.js";
export function connectDatabase(
  config: ReturnType<typeof readConfig>,
  dbName?: string,
) {
  return mongoose.connect(config.MONGODB_URI, {
    dbName,
    maxPoolSize: config.MONGO_POOL_SIZE,
    serverSelectionTimeoutMS: 5000,
    waitQueueTimeoutMS: 2000,
    autoIndex: false,
    autoCreate: false,
  });
}
