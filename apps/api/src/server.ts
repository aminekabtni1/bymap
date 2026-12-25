import { apiRoutes } from "./routes.js";
import { connectDatabase } from "./database/connect.js";
import mongoose from "mongoose";
import { createLogger } from "./logger.js";
import { ZodError } from "zod";
import { createApp } from "./app.js";
import { readConfig, authConfig } from "./config.js";

const logger = createLogger();
async function isReady() {
  const db = mongoose.connection.db;
  if (!db || mongoose.connection.readyState !== 1) return false;
  const hello = await db.command({ hello: 1 }, { timeoutMS: 2500 });
  return hello.isWritablePrimary === true && Boolean(hello.setName);
}

async function start() {
  const config = readConfig();
  const settings = authConfig.parse(process.env);
  const router = await apiRoutes(settings);
  logger.level = config.LOG_LEVEL;
  mongoose.connection.on("error", () =>
    logger.error("Database connection error"),
  );
  await connectDatabase(config);

  const app = createApp(
    config.CORS_ORIGIN,
    logger,
    isReady,
    router,
    settings.TRUSTED_PROXY_IP,
  );
  const server = app.listen(config.PORT, () =>
    logger.info({ port: config.PORT }, "Listening"),
  );
  let closing = false;
  function shutdown() {
    if (closing) return;
    closing = true;
    logger.info("Shutting down");
    setTimeout(() => process.exit(1), 9000).unref();
    server.close(() => {
      mongoose.disconnect().catch(() => {
        logger.error("Disconnect failed");
        process.exitCode = 1;
      });
    });
  }
  server.on("error", () => {
    logger.error("HTTP server failed");
    process.exitCode = 1;
    shutdown();
  });
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
start().catch((error: unknown) => {
  const fields =
    error instanceof ZodError
      ? error.issues.map((issue) => issue.path)
      : undefined;
  logger.fatal(
    { fields },
    fields ? "Invalid configuration" : "Application startup failed",
  );
  process.exitCode = 1;
  return mongoose.disconnect();
});
