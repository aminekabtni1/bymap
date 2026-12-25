import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { it, expect, beforeAll, afterAll, vi } from "vitest";
import { readConfig } from "../src/config.js";
import { connectDatabase } from "../src/database/connect.js";
import { ensureIndexes } from "../src/database/indexes.js";
import { generate } from "../src/database/seed/generate.js";
import { oid, referenceDate, item } from "../src/database/seed/common.js";
import { seed, guard, checkDatabase } from "../src/database/seed/seed.js";
import { readData } from "../src/database/seed/inspect.js";
import { validate } from "../src/database/seed/validation.js";
import { hashPassword, verifyPassword } from "../src/modules/staff/password.js";
import * as audit from "../src/modules/audit/events.js";
import { Post } from "../src/modules/posts/post.js";
import { Staff } from "../src/modules/staff/staff.js";
import { Report } from "../src/modules/moderation/report.js";

const env = {
  NODE_ENV: "test",
  SEED_ENABLED: "true",
  SEED_REFERENCE_DATE: "2025-04-01",
  SEED_ADMIN_PASSWORD: randomUUID(),
  SEED_MODERATOR_PASSWORD: randomUUID(),
};
const end = referenceDate(env.SEED_REFERENCE_DATE);
const fixture = generate(end);
const name = "bymap_test_" + randomUUID().replaceAll("-", "");
beforeAll(async () => {
  await connectDatabase(readConfig(), name);
  if (mongoose.connection.name !== name) throw new Error("Unexpected database");
  await ensureIndexes();
}, 30000);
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
it("reproduces every generated record", () => {
  expect(JSON.stringify(generate(end))).toEqual(JSON.stringify(fixture));
});
it("covers each zone and city with local residents", () => {
  expect(new Set(fixture.users.map((u) => String(u.zoneId))).size).toBe(20);
  expect(
    fixture.users.every((u) =>
      fixture.zones.some(
        (z) => z._id.equals(u.zoneId) && z.cityId.equals(u.cityId),
      ),
    ),
  ).toBe(true);
});
it("orders reports after posts and before closure", () => {
  expect(
    fixture.reports.every(
      (r) =>
        fixture.posts.some(
          (p) => p._id.equals(r.postId) && p.createdAt < r.createdAt,
        ) &&
        (!r.closedAt || (r.closedAt > r.createdAt && +r.closedAt < end)),
    ),
  ).toBe(true);
});
it("links every closed report to the right historical decision", () => {
  expect(
    fixture.reports
      .filter((r) => r.closedAt)
      .every((r) =>
        fixture.auditEvents.some(
          (e) =>
            e._id.equals(r.decisionId) &&
            e.targetId.equals(r.postId) &&
            +e.at === Number(r.closedAt),
        ),
      ),
  ).toBe(true);
});
it("derives warnings and suspensions from decisions", () => {
  for (const user of fixture.users) {
    const history = fixture.auditEvents.filter((e) =>
      e.authorId.equals(user._id),
    );
    expect(user.warningCount).toBe(
      history.filter((e) => e.action === "warn").length,
    );
    expect(user.suspendedAt).toEqual(
      history.find((e) => e.action === "suspend")?.at ?? null,
    );
  }
});
it("opens the queue with five different reporters on the same published post", () => {
  const open = fixture.reports.filter((r) => r.status === "open");
  const group = open.filter((r) => r.postId.equals(oid(5, 90)));
  expect(open.slice(0, 5)).toEqual(group);
  expect(new Set(group.map((r) => String(r.reporterId))).size).toBe(5);
  expect(fixture.posts.find((p) => p._id.equals(oid(5, 90)))?.status).toBe(
    "published",
  );
});
it("uses salted Argon2id and verifies passwords", async () => {
  const encoded = await hashPassword(env.SEED_ADMIN_PASSWORD);
  expect(encoded.startsWith("$argon2id$")).toBe(true);
  expect(await verifyPassword(encoded, env.SEED_ADMIN_PASSWORD)).toBe(true);
  expect(await verifyPassword(encoded, env.SEED_MODERATOR_PASSWORD)).toBe(
    false,
  );
});
it("refuses production, remote and disabled targets", () => {
  const uri = "mongodb://localhost:27017/bymap";
  expect(() => guard(uri, { ...env, NODE_ENV: "production" })).toThrow();
  expect(() => guard(uri, { ...env, SEED_ENABLED: "false" })).toThrow();
  expect(() => guard("mongodb://remote:27017/bymap", env)).toThrow();
});
it("aborts all earlier batches when audit persistence fails", async () => {
  const spy = vi
    .spyOn(audit, "insertHistory")
    .mockRejectedValueOnce(new Error("forced failure"));
  try {
    await expect(seed(env)).rejects.toThrow("forced failure");
  } finally {
    spy.mockRestore();
  }
  expect(await Post.countDocuments()).toBe(0);
  expect(await Staff.countDocuments()).toBe(0);
  expect(
    await mongoose.connection.collection("seedMetadata").countDocuments(),
  ).toBe(0);
}, 20000);
it("commits once and preserves credentials on repeated runs", async () => {
  await seed(env);
  const first = await Staff.findOne({ role: "admin" })
    .select("+passwordHash")
    .orFail();
  await seed({ ...env, SEED_ADMIN_PASSWORD: randomUUID() });
  const second = await Staff.findById(first._id)
    .select("+passwordHash")
    .orFail();
  expect(first.passwordHash === second.passwordHash).toBe(true);
  const result = await checkDatabase(true);
  expect(result.violations).toEqual([]);
  expect(result.counts).toEqual({
    cities: 5,
    zones: 20,
    staff: 2,
    users: 100,
    posts: 500,
    reports: 150,
    auditEvents: 89,
  });
}, 30000);
it("detects broken references without changing stored records", async () => {
  const data = await mongoose.connection.transaction((session) =>
    readData(session),
  );
  item(data.reports, 0).postId = oid(5, 999);
  expect(
    validate(data, end, false).violations.some((v) =>
      v.includes("report relationship"),
    ),
  ).toBe(true);
});
it("keeps a later dismissal and unrelated reports across reseeding", async () => {
  const at = new Date();
  const postId = oid(5, 95);
  const reportId = oid(6, 95);
  const _id = oid(7, 200);
  const before = {
    version: 0,
    warningCount: 0,
    postStatus: "published",
    authorStatus: "active",
    openReports: 1,
  } as const;
  await mongoose.connection.transaction(async (session) => {
    const post = await Post.findById(postId).session(session).orFail();
    const author = fixture.users.find((u) => u._id.equals(post.authorId));
    const state = { ...before, warningCount: author?.warningCount ?? 0 };
    await audit.appendEvent(
      {
        _id,
        kind: "moderation",
        action: "dismiss",
        at,
        actorId: oid(4, 0),
        role: "admin",
        targetId: postId,
        authorId: post.authorId,
        sourceReportId: reportId,
        reason: "Local bookshop offer",
        outcome: "success",
        requestId: randomUUID(),
        retryKey: randomUUID(),
        canonical: { expectedVersion: 0 },
        before: state,
        after: { ...state, version: 1, openReports: 0 },
        receipt: {
          decisionId: _id,
          postId,
          action: "dismiss",
          closedCount: 1,
          closedAt: at,
          postVersion: 1,
        },
      },
      session,
    );
    await Report.updateOne(
      { _id: reportId },
      { status: "closed", closedAt: at, decisionId: _id },
      { session },
    );
    await Post.updateOne(
      { _id: postId },
      { $inc: { version: 1 } },
      { session },
    );
  });
  await seed(env);
  expect((await checkDatabase()).violations).toEqual([]);
  expect(await Report.countDocuments({ status: "open" })).toBe(59);
  expect(
    await Report.exists({ _id: oid(6, 100), status: "open" }),
  ).toBeTruthy();
  expect(await audit.readEvent(_id)).toBeTruthy();
}, 20000);
