import { rateLimit } from "express-rate-limit";
import type { Request, RequestHandler } from "express";
import { AppError } from "../../errors.js";
import { currentStaff, recordAccess, type Identity } from "./service.js";
import type { Tokens } from "./tokens.js";
import { can, type Permission } from "./permissions.js";

declare module "express-serve-static-core" {
  interface Request {
    identity?: Identity;
    requestId: string;
  }
}

function unauthorized() {
  return new AppError(401, "UNAUTHORIZED", "Authentication required");
}
export function requireAuth(jwt: Tokens): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer ([^\s,]+)$/i.exec(
      req.get("Authorization") ?? "",
    )?.[1];
    const sub = token ? await jwt.subject(token).catch(() => null) : null;
    const identity = sub ? await currentStaff(sub) : null;
    if (!identity) {
      res.setHeader("WWW-Authenticate", "Bearer");
      throw unauthorized();
    }
    req.identity = identity;
    next();
  };
}
export async function authorize(
  identity: Identity,
  permission: Permission,
  requestId: string,
  targetId?: string,
) {
  if (can(identity.role, permission)) return;
  await recordAccess(requestId, "access_denied", "denied", identity, targetId);
  throw new AppError(403, "FORBIDDEN", "Permission denied");
}
export function requirePermission(permission: Permission): RequestHandler {
  return async (req, _res, next) => {
    if (!req.identity) throw unauthorized();
    const id = Object.values(req.params).find(
      (value) => typeof value === "string" && /^[0-9a-f]{24}$/.test(value),
    );
    await authorize(
      req.identity,
      permission,
      req.requestId,
      typeof id === "string" ? id : undefined,
    );
    next();
  };
}

export function identity(req: Request) {
  if (!req.identity) throw unauthorized();
  return req.identity;
}
export function staffThrottle(
  feature: "moderation" | "audit" | "statistics" | "campaigns",
) {
  return rateLimit({
    limit: 240,
    windowMs: 60000,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => identity(req).staffId,
    handler: (_req, _res, next) =>
      next(
        new AppError(429, "RATE_LIMITED", "Too many " + feature + " requests"),
      ),
  });
}
