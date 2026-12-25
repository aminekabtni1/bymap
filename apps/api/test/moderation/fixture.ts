import { apiRoutes } from "../../src/routes.js";
import mongoose from "mongoose";
import { randomBytes, randomUUID } from "node:crypto";
import { pino } from "pino";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { readConfig, authConfig } from "../../src/config.js";
import { connectDatabase } from "../../src/database/connect.js";
import { ensureIndexes } from "../../src/database/indexes.js";
import { seed } from "../../src/database/seed/seed.js";
import { oid } from "../../src/database/seed/common.js";
import { tokens } from "../../src/modules/auth/tokens.js";
import type { Role } from "../../src/modules/domain.js";

export const root = "/api/v1";
export const reports = root + "/reports";
export const reportId = (n: number) => String(oid(6, n - 1));
export const postId = (n: number) => oid(5, n - 1);
export const path = (n: number) => reports + "/" + reportId(n);
export const events = () => mongoose.connection.collection("auditEvents");
export const body = {
  action: "dismiss",
  reason: "Local community information",
  expectedVersion: 0,
};

export async function fixture(now?: () => Date) {
  const name = "bymap_test_" + randomUUID().replaceAll("-", "");
  await connectDatabase(readConfig(), name);
  if (mongoose.connection.name !== name)
    throw new Error("Expected isolated test database");
  const cleanup = async () => {
    try {
      const db = mongoose.connection.db;
      if (db?.databaseName === name && /^bymap_test_[a-f0-9]{32}$/.test(name)) {
        for (const { name: collection } of await db.listCollections().toArray())
          await db.dropCollection(collection);
      }
    } finally {
      await mongoose.disconnect();
    }
  };
  try {
    await ensureIndexes();
    await seed({
      NODE_ENV: "test",
      SEED_ENABLED: "true",
      SEED_REFERENCE_DATE: "2025-04-01",
      SEED_ADMIN_PASSWORD: randomUUID(),
      SEED_MODERATOR_PASSWORD: randomUUID(),
    });
    const settings = authConfig.parse({
      JWT_SIGNING_SECRET: randomBytes(32).toString("hex"),
    });
    const router = await apiRoutes(settings, now);

    const api = request(
      createApp(
        "http://localhost:4200",
        pino({ enabled: false }),
        async () => true,
        router,
      ),
    );
    const jwt = tokens(settings);
    const bearer = {
      admin: await jwt.issue(String(oid(4, 0))),
      moderator: await jwt.issue(String(oid(4, 1))),
    };
    const get = (url: string, role: Role = "moderator") =>
      api.get(url).auth(bearer[role], { type: "bearer" });
    const post = (n: number, role: Role = "moderator") =>
      api.post(path(n) + "/decisions").auth(bearer[role], { type: "bearer" });
    const submit = (
      n: number,
      action: string,
      key: string = randomUUID(),
      role: Role = "moderator",
      reason = body.reason,
    ) =>
      post(n, role)
        .set("Idempotency-Key", key)
        .send({ ...body, action, reason });
    const adminWrite = (
      method: "post" | "put" | "patch" | "delete",
      url: string,
    ) => api[method](url).auth(bearer.admin, { type: "bearer" });
    const moderatorWrite = (url: string) =>
      api.post(url).auth(bearer.moderator, { type: "bearer" });
    return { api, get, post, submit, cleanup, adminWrite, moderatorWrite };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
export type Fixture = Awaited<ReturnType<typeof fixture>>;
