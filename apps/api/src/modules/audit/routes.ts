import { Router, type RequestHandler } from "express";

import {
  requirePermission,
  identity,
  staffThrottle,
} from "../auth/middleware.js";
import { recordAccess } from "../auth/service.js";
import { auditFilters, auditCursor } from "./validation.js";
import { historyPage } from "./queries.js";

export function auditRoutes(requireAuth: RequestHandler, secret: string) {
  const router = Router();
  const cursor = auditCursor(secret);
  const throttle = staffThrottle("audit");
  router.get(
    "/audit",
    requireAuth,
    requirePermission("audit.read"),
    throttle,
    async (req, res) => {
      const page = await historyPage(auditFilters(req.query), cursor);
      await recordAccess(req.requestId, "read_audit", "success", identity(req));
      res.json(page);
    },
  );
  return router;
}
