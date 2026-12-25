import { AppError } from "../../errors.js";
import { Router, type RequestHandler } from "express";
import {
  requirePermission,
  identity,
  staffThrottle,
} from "../auth/middleware.js";
import { recordAccess } from "../auth/service.js";
import { filters } from "./validation.js";
import { statistics } from "./service.js";
export function statisticsRoutes(requireAuth: RequestHandler) {
  const router = Router();
  router.get(
    "/stats",
    requireAuth,
    requirePermission("statistics.read"),
    staffThrottle("statistics"),
    async (req, res) => {
      const result = await statistics(filters(req.query)).catch(() => {
        throw new AppError(
          503,
          "STATISTICS_UNAVAILABLE",
          "Statistics unavailable",
        );
      });
      await recordAccess(req.requestId, "read_stats", "success", identity(req));
      res.json(result);
    },
  );
  return router;
}
