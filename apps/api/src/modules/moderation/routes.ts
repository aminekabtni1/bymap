import { Router, type RequestHandler, type ErrorRequestHandler } from "express";

import { AppError } from "../../errors.js";
import {
  identity,
  staffThrottle,
  requirePermission,
} from "../auth/middleware.js";
import { recordAccess } from "../auth/service.js";
import { reportCursor } from "./cursor.js";
import { geography, queue } from "./queries.js";
import { detail } from "./policy.js";
import { decide } from "./decisions.js";
import { parseDecision, parseFilters, reportId } from "./validation.js";

export function moderationRoutes(
  requireAuth: RequestHandler,
  secret: string,
  now: () => Date,
) {
  const router = Router();
  const cursor = reportCursor(secret);
  const throttle = staffThrottle("moderation");
  const read = [requireAuth, throttle, requirePermission("reports.read")];
  router.get("/geography", ...read, async (req, res) => {
    const result = await geography();
    await recordAccess(req.requestId, "read_reports", "success", identity(req));
    res.json(result);
  });
  router.get("/reports", ...read, async (req, res) => {
    const result = await queue(parseFilters(req.query), cursor);
    await recordAccess(req.requestId, "read_reports", "success", identity(req));
    res.json(result);
  });
  router.get("/reports/:reportId", ...read, async (req, res) => {
    const id = reportId(req.params.reportId);
    const actor = identity(req);
    const result = await detail(id, actor.role);
    await recordAccess(req.requestId, "read_reports", "success", actor, id);
    res.json(result);
  });
  router.post(
    "/reports/:reportId/decisions",
    requireAuth,
    throttle,
    async (req, res) => {
      const command = parseDecision(
        req.params.reportId,
        req.body,
        req.get("Idempotency-Key"),
      );
      const result = await decide(identity(req), req.requestId, command, now);
      res.status(result.status).json(result.body);
    },
  );
  const handleError: ErrorRequestHandler = (
    error: unknown,
    _req,
    _res,
    next,
  ) => {
    next(
      error instanceof AppError || error instanceof URIError
        ? error
        : new AppError(
            503,
            "MODERATION_UNAVAILABLE",
            "Moderation service unavailable. Retry with the same key",
          ),
    );
  };
  router.use(handleError);
  return router;
}
