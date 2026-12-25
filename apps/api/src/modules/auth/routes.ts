import { Router, type Request, type RequestHandler } from "express";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import type { AuthConfig } from "../../config.js";
import { AppError } from "../../errors.js";
import { tokens } from "./tokens.js";
import { credentials, loginService } from "./service.js";
import { requireAuth } from "./middleware.js";

export async function authentication(config: AuthConfig) {
  const jwt = tokens(config);
  const login = await loginService(jwt);
  const router = Router();
  const options = {
    windowMs: config.LOGIN_WINDOW_MS,
    standardHeaders: "draft-8" as const,
    legacyHeaders: false,
    handler: ((_req, _res, next) =>
      next(
        new AppError(429, "RATE_LIMITED", "Too many login attempts"),
      )) satisfies RequestHandler,
  };
  const ip = rateLimit({
    ...options,
    limit: config.LOGIN_IP_LIMIT,
    identifier: "ip",
    keyGenerator: (req) =>
      ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown"),
  });
  const account = rateLimit({
    ...options,
    limit: config.LOGIN_ACCOUNT_LIMIT,
    identifier: "account",
    keyGenerator: (
      req: Request<Request["params"], unknown, { username: string }>,
    ) => req.body.username,
  });
  const validate: RequestHandler = (req, _res, next) => {
    const input = credentials.safeParse(req.body);
    if (!input.success)
      throw new AppError(400, "BAD_REQUEST", "Invalid login request");
    req.body = input.data;
    next();
  };
  router.post("/auth/login", ip, validate, account, async (req, res) => {
    res.json(await login(req.body, req.requestId));
  });
  return { router, requireAuth: requireAuth(jwt) };
}
