import { AppError } from "../../errors.js";
import type { ErrorRequestHandler } from "express";
import { Router, type RequestHandler } from "express";
import {
  requirePermission,
  identity,
  staffThrottle,
} from "../auth/middleware.js";
import { recordAccess } from "../auth/service.js";
import { command, filters, planCursor } from "./validation.js";
import { simulate } from "./service.js";
import { planPage } from "./queries.js";
export function campaignRoutes(
  requireAuth: RequestHandler,
  secret: string,
  now: () => Date,
) {
  const router = Router(),
    cursor = planCursor(secret),
    throttle = staffThrottle("campaigns");
  router.post(
    "/campaigns",
    requireAuth,
    requirePermission("campaigns.create"),
    throttle,
    async (req, res) => {
      const result = await simulate(
        identity(req),
        req.requestId,
        command(req.body, req.get("Idempotency-Key")),
        now,
      );
      res.status(result.status).json(result.body);
    },
  );
  router.get(
    "/campaigns/:campaignId",
    requireAuth,
    requirePermission("campaigns.read"),
    throttle,
    async (req, res) => {
      const f = filters(req.params.campaignId, req.query);
      const page = await planPage(f, cursor);
      await recordAccess(
        req.requestId,
        "read_campaign",
        "success",
        identity(req),
        f.campaignId,
      );
      res.json(page);
    },
  );
  const unavailable: ErrorRequestHandler = (err: unknown, _req, _res, next) =>
    next(
      err instanceof AppError || err instanceof URIError
        ? err
        : new AppError(
            503,
            "PLANNER_UNAVAILABLE",
            "Campaign service unavailable",
          ),
    );
  router.use(unavailable);
  return router;
}
