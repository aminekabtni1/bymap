import { randomBytes, randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import { afterAll, afterEach, beforeAll, it, expect, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { SignJWT, decodeJwt } from "jose";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/logger.js";
import { authConfig, readConfig, type AuthConfig } from "../src/config.js";
import { connectDatabase } from "../src/database/connect.js";
import { ensureIndexes } from "../src/database/indexes.js";
import { authentication } from "../src/modules/auth/routes.js";
import { requirePermission } from "../src/modules/auth/middleware.js";
import { decisionPermission, can } from "../src/modules/auth/permissions.js";
import { tokens, lifetime } from "../src/modules/auth/tokens.js";
import { Staff } from "../src/modules/staff/staff.js";
import { hashPassword } from "../src/modules/staff/password.js";
import * as audit from "../src/modules/audit/events.js";
import { roles } from "../src/modules/domain.js";

const name = "bymap_test_" + randomUUID().replaceAll("-", "");
const config = authConfig.parse({
  JWT_SIGNING_SECRET: randomBytes(32).toString("hex"),
  LOGIN_IP_LIMIT: 200,
  LOGIN_ACCOUNT_LIMIT: 100,
});
const password = " " + randomUUID() + " ";
const logs: string[] = [];
const logger = createLogger(
  new Writable({
    write(chunk, _encoding, callback) {
      logs.push(String(chunk));
      callback();
    },
  }),
);
const login = "/api/v1/auth/login";
const path = "/api/v1/test";
const jwt = tokens(config);
const ids = {
  admin: new mongoose.Types.ObjectId(),
  moderator: new mongoose.Types.ObjectId(),
};
const session = z.strictObject({
  accessToken: z.string(),
  tokenType: z.literal("Bearer"),
  staffId: z.string(),
  role: z.enum(roles),
  expiresIn: z.literal(900),
});
async function client(settings: AuthConfig = config) {
  const auth = await authentication(settings);
  auth.router.get("/test", auth.requireAuth, (req, res) => {
    res.json(req.identity);
  });
  auth.router.get(
    "/test/audit",
    auth.requireAuth,
    requirePermission("audit.read"),
    (_req, res) => res.sendStatus(204),
  );
  auth.router.get(
    "/test/suspend/:id",
    auth.requireAuth,
    requirePermission(decisionPermission("suspend")),
    (_req, res) => res.sendStatus(204),
  );
  return request(
    createApp(
      "http://localhost:4200",
      logger,
      async () => true,
      auth.router,
      settings.TRUSTED_PROXY_IP,
    ),
  );
}
let api: Awaited<ReturnType<typeof client>>;
beforeAll(async () => {
  await connectDatabase(readConfig(), name);
  if (mongoose.connection.name !== name)
    throw new Error("Unexpected test database");
  await ensureIndexes();
  const passwordHash = await hashPassword(password);
  await Staff.insertMany([
    ...roles.map((role) => ({
      _id: ids[role],
      role,
      username: role,
      displayName: "Demo " + role,
      passwordHash,
    })),
    {
      role: "moderator",
      username: "disabled",
      active: false,
      displayName: "Disabled",
      passwordHash,
    },
  ]);
  api = await client();
}, 30000);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(async () => {
  try {
    const db = mongoose.connection.db;
    if (db?.databaseName === name && /^bymap_test_[a-f0-9]{32}$/.test(name)) {
      for (const { name: collection } of await db.listCollections().toArray())
        await db.dropCollection(collection);
    }
  } finally {
    await mongoose.disconnect();
  }
}, 20000);
function event(requestId: string) {
  return mongoose.connection.collection("auditEvents").findOne({ requestId });
}
it.each(roles)(
  "logs in %s with exact response and short-lived claims",
  async (role) => {
    const res = await api
      .post(login)
      .send({ username: " " + role.toUpperCase() + " ", password })
      .expect(200)
      .expect("Cache-Control", "no-store");
    const data = session.parse(res.body);
    expect(data.role).toBe(role);
    expect(data.staffId).toBe(String(ids[role]));
    const claims = decodeJwt(data.accessToken);
    expect(Object.keys(claims).sort()).toEqual([
      "aud",
      "exp",
      "iat",
      "iss",
      "jti",
      "sub",
    ]);
    expect(Number(claims.exp) - Number(claims.iat)).toBe(900);
    expect(await jwt.subject(data.accessToken)).toBe(data.staffId);
  },
);
it.each(["admin", "unknown", "disabled"])(
  "returns generic errors for %s",
  async (username) => {
    const res = await api
      .post(login)
      .send({
        username,
        password: username === "admin" ? password.trim() : password,
      })
      .expect(401)
      .expect("Cache-Control", "no-store");
    const requestId = res.get("X-Request-Id") ?? "";
    expect(res.body).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Invalid username or password",
      requestId,
    });
    expect(await event(requestId)).toMatchObject({
      kind: "access",
      action: "login",
      outcome: username === "disabled" ? "denied" : "failure",
    });
  },
);
it.each([
  { password: "test" },
  { username: "admin" },
  { username: "a", password: "test", role: "admin" },
  { username: { $ne: null }, password: "test" },
  { username: "admin", password: 4 },
  { username: " ", password: "test" },
  { username: "a", password: "x".repeat(257) },
])("rejects malformed input %#", async (body) => {
  await api.post(login).send(body).expect(400);
});
it("limits body size before credential lookup", async () => {
  await api
    .post(login)
    .send({ username: "a", password: "x".repeat(9000) })
    .expect(413);
});
it("requires a bearer header", async () => {
  await api.get(path).expect(401).expect("WWW-Authenticate", "Bearer");
});
it.each(["Basic abc", "Bearer garbage", "Bearer a b"])(
  "rejects malformed authorization %#",
  async (header) => {
    await api.get(path).set("Authorization", header).expect(401);
  },
);
it("expires at exactly 900 seconds", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const start = Date.UTC(2026, 2, 1);
  vi.setSystemTime(start);
  const token = await jwt.issue(String(ids.admin));
  vi.setSystemTime(start + 900000);
  await api.get(path).auth(token, { type: "bearer" }).expect(401);
});
it.each([
  "signature",
  "aud",
  "iss",
  "sub",
  "algorithm",
  "missing jti",
  "missing iat",
  "missing exp",
  "future iat",
  "excess lifetime",
])("rejects wrong %s", async (fault) => {
  const iat = Math.floor(Date.now() / 1000) + (fault === "future iat" ? 30 : 0);
  const alg = fault === "algorithm" ? "HS384" : "HS256";
  const key =
    fault === "signature" || fault === "algorithm"
      ? randomBytes(48)
      : Buffer.from(config.JWT_SIGNING_SECRET, "hex");
  const token = await new SignJWT({
    sub: fault === "sub" ? "bad" : String(ids.admin),
    aud: fault === "aud" ? "other" : config.JWT_AUDIENCE,
    iss: fault === "iss" ? "other" : config.JWT_ISSUER,
    jti: fault === "missing jti" ? undefined : randomUUID(),
    iat: fault === "missing iat" ? undefined : iat,
    exp:
      fault === "missing exp"
        ? undefined
        : iat + lifetime + Number(fault === "excess lifetime"),
  })
    .setProtectedHeader({ typ: "JWT", alg })
    .sign(key);
  await api.get(path).auth(token, { type: "bearer" }).expect(401);
});
it("returns only the current identity", async () => {
  const token = await jwt.issue(String(ids.admin));
  const res = await api.get(path).auth(token, { type: "bearer" }).expect(200);
  expect(res.body).toEqual({
    staffId: String(ids.admin),
    role: "admin",
    username: "admin",
    displayName: "Demo admin",
  });
});
it.each(["/audit", "/suspend/" + String(ids.admin)])(
  "denies moderator and audits %s",
  async (suffix) => {
    const token = await jwt.issue(String(ids.moderator));
    const res = await api
      .get(path + suffix)
      .auth(token, { type: "bearer" })
      .set("X-Role", "admin")
      .expect(403);
    expect(await event(res.get("X-Request-Id") ?? "")).toMatchObject({
      kind: "access",
      outcome: "denied",
      action: "access_denied",
      role: "moderator",
    });
  },
);
it("permits administrator audit reads", async () => {
  await api
    .get(path + "/audit")
    .auth(await jwt.issue(String(ids.admin)), { type: "bearer" })
    .expect(204);
});
it("applies role and active changes on the next request", async () => {
  const token = await jwt.issue(String(ids.admin));
  try {
    await Staff.updateOne({ _id: ids.admin }, { role: "moderator" });
    await api
      .get(path + "/audit")
      .auth(token, { type: "bearer" })
      .expect(403);
    await Staff.updateOne({ _id: ids.admin }, { active: false });
    await api.get(path).auth(token, { type: "bearer" }).expect(401);
  } finally {
    await Staff.updateOne({ _id: ids.admin }, { active: true, role: "admin" });
  }
});
it("enforces action permissions", () => {
  expect(can("moderator", decisionPermission("warn"))).toBe(true);
  expect(can("moderator", "campaigns.create")).toBe(false);
  expect(can("admin", "campaigns.create")).toBe(true);
});
it.each(["account", "ip"])(
  "limits %s with Retry-After and resets at the window boundary",
  async (kind) => {
    const scoped = await client({
      ...config,
      LOGIN_WINDOW_MS: 60000,
      LOGIN_IP_LIMIT: kind === "ip" ? 1 : 10,
      LOGIN_ACCOUNT_LIMIT: kind === "account" ? 1 : 10,
    });
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.now();
    vi.setSystemTime(start);
    const attempt = (username: string, ip: string) =>
      scoped
        .post(login)
        .set("X-Forwarded-For", ip)
        .send({ username, password });
    await attempt("missing", "192.0.2.1").expect(401);
    const res = await attempt(
      kind === "ip" ? "another" : " MISSING ",
      "192.0.2.2",
    )
      .expect(429)
      .expect("Retry-After", "60");
    expect(res.body).toEqual({
      code: "RATE_LIMITED",
      message: "Too many login attempts",
      requestId: res.get("X-Request-Id"),
    });
    vi.setSystemTime(start + 60001);
    await attempt("missing", "192.0.2.1").expect(401);
  },
);
it("keeps anonymous failures unattributed", async () => {
  const res = await api
    .post(login)
    .send({ username: "missing", password })
    .expect(401);
  expect(await event(res.get("X-Request-Id") ?? "")).toMatchObject({
    actorId: null,
    outcome: "failure",
  });
});
it("records login and excludes secrets from logs and audit", async () => {
  const res = await api
    .post(login)
    .send({ username: "admin", password })
    .expect(200);
  const token = session.parse(res.body).accessToken;
  const auditEvent = await event(res.get("X-Request-Id") ?? "");
  expect(auditEvent).toMatchObject({
    actorId: ids.admin,
    role: "admin",
    action: "login",
    outcome: "success",
    before: {},
    after: {},
  });
  logger.info({
    password,
    accessToken: token,
    req: { headers: { authorization: token } },
    JWT_SIGNING_SECRET: config.JWT_SIGNING_SECRET,
  });
  const output = logs.join("") + JSON.stringify(auditEvent);
  for (const secret of [
    password,
    token,
    config.JWT_SIGNING_SECRET,
    "$argon2id$",
    "passwordHash",
  ])
    expect(output.includes(secret)).toBe(false);
});
it("fails closed on audit outage", async () => {
  vi.spyOn(audit, "appendEvent").mockRejectedValueOnce(
    new Error("write failed"),
  );
  await api.post(login).send({ username: "admin", password }).expect(503);
});
it("maps lookup failure to service unavailable", async () => {
  vi.spyOn(Staff, "findOne").mockImplementationOnce(() => {
    throw new mongoose.Error("lookup failed");
  });
  await api
    .get(path)
    .auth(await jwt.issue(String(ids.admin)), { type: "bearer" })
    .expect(503);
});
it("rejects missing or weak signing keys", () => {
  expect(authConfig.safeParse({}).success).toBe(false);
  expect(
    authConfig.safeParse({ JWT_SIGNING_SECRET: "a".repeat(64) }).success,
  ).toBe(false);
});
