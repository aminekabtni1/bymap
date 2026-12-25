import express, { type ErrorRequestHandler } from "express";
import { randomUUID } from "node:crypto";
import cors from "cors";
import helmet from "helmet";
import type { Logger } from "pino";

import { AppError } from "./errors.js";
function mapError(error: unknown) {
  if (error instanceof AppError) return error;
  if (error instanceof Error && "status" in error) {
    switch (error.status) {
      case 400:
        return new AppError(400, "BAD_REQUEST", "Malformed request");
      case 413:
        return new AppError(413, "PAYLOAD_TOO_LARGE", "Request too large");
      case 415:
        return new AppError(
          415,
          "UNSUPPORTED_MEDIA_TYPE",
          "Unsupported encoding",
        );
    }
  }
  return new AppError(500, "INTERNAL_ERROR", "Internal server error");
}

export function createApp(
  origin: string,
  logger: Logger,
  isReady: () => Promise<boolean>,
  apiRoutes?: express.Router,
  trustedProxy?: string,
) {
  const app = express();
  app.use("/api/v1", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  if (trustedProxy) app.set("trust proxy", trustedProxy);
  app.use((req, res, next) => {
    const requestId = randomUUID();
    req.requestId = requestId;
    const start = performance.now();
    res.setHeader("X-Request-Id", requestId);
    res.once("close", () =>
      logger.info(
        {
          requestId,
          method: req.method,
          route: req.route?.path,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start),
          completed: res.writableFinished,
        },
        "HTTP request",
      ),
    );
    next();
  });
  app.use(
    helmet(),
    cors({ origin, exposedHeaders: ["X-Request-Id", "Retry-After"] }),
  );
  app.use(
    "/api/v1/auth",

    express.json({ limit: "8kb" }),
  );
  app.use(express.json({ limit: "100kb" }));
  const router = express.Router();
  router.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  router.get("/ready", async (_req, res) => {
    if (!(await isReady().catch(() => false)))
      throw new AppError(503, "UNAVAILABLE", "Database unavailable");
    res.json({ status: "ready" });
  });
  if (apiRoutes) router.use(apiRoutes);
  app.use("/api/v1", router);
  app.use(() => {
    throw new AppError(404, "NOT_FOUND", "Route not found");
  });
  const handleError: ErrorRequestHandler = (err: unknown, _req, res, next) => {
    if (res.headersSent) return next(err);
    const { status, code, message } = mapError(err);
    const requestId = res.getHeader("X-Request-Id");
    if (status >= 500) logger.error({ requestId, code }, "Unhandled error");
    res.status(status).json({ code, message, requestId });
  };
  app.use(handleError);
  return app;
}
