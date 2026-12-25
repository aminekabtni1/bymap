import mongoose from "mongoose";
import { readConfig } from "../config.js";
import { connectDatabase } from "../database/connect.js";
import { ensureIndexes } from "../database/indexes.js";
import {
  checkDatabase,
  guard,
  seed,
  SeedError,
} from "../database/seed/seed.js";

try {
  const config = readConfig();
  const validate = process.argv.includes("--validate");
  if (!validate) guard(config.MONGODB_URI, process.env);
  await connectDatabase(config);
  if (validate) {
    const result = await checkDatabase(process.argv.includes("--initial"));
    console.log(JSON.stringify(result, null, 2));
    if (result.violations.length) process.exitCode = 1;
  } else {
    await ensureIndexes();
    console.log(await seed(process.env));
  }
} catch (error) {
  console.error(
    error instanceof SeedError
      ? error.message
      : error instanceof Error && error.message === "Invalid seed reference"
        ? "Use a non-future SEED_REFERENCE_DATE (YYYY-MM-DD)."
        : "Seed operation failed. Check the local replica set, schema and indexes.",
    error instanceof Error ? error.name : "",
  );
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
