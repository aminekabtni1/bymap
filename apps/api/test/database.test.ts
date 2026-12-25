import { randomUUID } from "node:crypto";
import mongoose, { Types } from "mongoose";
import { beforeAll, afterAll, it, expect } from "vitest";
import { readConfig } from "../src/config.js";
import { connectDatabase } from "../src/database/connect.js";
import { ensureIndexes } from "../src/database/indexes.js";
import { City, Zone } from "../src/modules/geography/models.js";
import { User } from "../src/modules/users/user.js";
import { Staff } from "../src/modules/staff/staff.js";
import { Post } from "../src/modules/posts/post.js";
import { Report } from "../src/modules/moderation/report.js";
import {
  appendEvent,
  readEvent,
  readReceipt,
} from "../src/modules/audit/events.js";

const dbName = "bymap_test_" + randomUUID().replaceAll("-", "");
beforeAll(async () => {
  await connectDatabase(readConfig(), dbName);
  if (mongoose.connection.name !== dbName)
    throw new Error("Unexpected test database");
  await ensureIndexes();
}, 30000);
afterAll(async () => {
  try {
    const db = mongoose.connection.db;
    if (db?.databaseName === dbName && /^bymap_test_[a-f0-9]{32}$/.test(dbName))
      await db.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
}, 15000);

const id = () => new Types.ObjectId();
const location = { cityId: id(), zoneId: id() };
const resident = { alias: "آمنة Élise", ...location };
const post = { authorId: id(), text: "Bonjour تونس", ...location };
const report = {
  postId: id(),
  cityId: location.cityId,
  reporterId: id(),
  reason: "spam" as const,
};
const operator = {
  username: " TEST ",
  displayName: "Test",
  role: "moderator" as const,
  passwordHash: "synthetic-hash",
};
const invalid = { name: "ValidationError" };
const duplicate = { code: 11000 };

it("trims city names and normalizes slugs", async () => {
  const city = await City.create({ name: " Tunis ", slug: " TUNIS " });
  expect(city).toMatchObject({
    name: "Tunis",
    slug: "tunis",
    createdAt: expect.any(Date),
  });
});
it("enforces unique city slugs", async () => {
  await City.create({ name: "Sousse", slug: "sousse" });
  await expect(
    City.create({ name: "Other", slug: " SOUSSE " }),
  ).rejects.toMatchObject(duplicate);
});
it("scopes zone uniqueness to the city", async () => {
  const zone = { name: "Centre", slug: "centre", cityId: location.cityId };
  await Zone.create(zone);
  await Zone.create({ ...zone, cityId: id() });
  await expect(Zone.create({ ...zone, slug: "Centre" })).rejects.toMatchObject(
    duplicate,
  );
});
it("defaults multilingual residents to active", async () => {
  expect(await User.create(resident)).toMatchObject({
    alias: resident.alias,
    status: "active",
    warningCount: 0,
    suspendedAt: null,
  });
});
it.each([-1, 0.5])("rejects warningCount %s", async (warningCount) => {
  await expect(
    User.create({ ...resident, warningCount }),
  ).rejects.toMatchObject(invalid);
});
it("requires matching suspension state", async () => {
  await expect(
    User.create({ ...resident, status: "suspended" }),
  ).rejects.toMatchObject(invalid);
  await expect(
    User.create({ ...resident, suspendedAt: new Date() }),
  ).rejects.toMatchObject(invalid);
});
it("requires a recognized role", async () => {
  await expect(
    new Staff(operator).set("role", "root").save(),
  ).rejects.toMatchObject(invalid);
});
it("protects even explicitly selected staff hashes in JSON", async () => {
  const staff = await Staff.create(operator);
  expect(staff.username).toBe("test");
  expect((await Staff.findById(staff._id))?.passwordHash).toBeUndefined();
  const selected = await Staff.findById(staff._id)
    .select("+passwordHash")
    .orFail();
  expect(selected.passwordHash).toBe(operator.passwordHash);
  expect(JSON.stringify(selected)).not.toContain("passwordHash");
  await expect(
    Staff.create({ ...operator, username: "test" }),
  ).rejects.toMatchObject(duplicate);
});
it("uses a single post version and retains removed text", async () => {
  const doc = await Post.create(post);
  expect(doc).toMatchObject({
    version: 0,
    status: "published",
    removedAt: null,
  });
  expect(doc.toObject()).not.toHaveProperty("__v");
  doc.status = "removed";
  await expect(doc.validate()).rejects.toMatchObject(invalid);
  doc.removedAt = new Date();
  expect((await doc.save()).text).toBe(post.text);
});
it("rejects invalid reasons", async () => {
  await expect(
    new Report(report).set("reason", "unknown").save(),
  ).rejects.toMatchObject(invalid);
});
it.each([{ closedAt: new Date() }, { decisionId: id() }])(
  "rejects open reports with closure fields %o",
  async (fields) => {
    await expect(Report.create({ ...report, ...fields })).rejects.toMatchObject(
      invalid,
    );
  },
);
it("requires a decision for closure", async () => {
  await expect(
    Report.create({ ...report, status: "closed", closedAt: new Date() }),
  ).rejects.toMatchObject(invalid);
});
it("rejects closure before intake", async () => {
  await expect(
    Report.create({
      ...report,
      status: "closed",
      decisionId: id(),
      closedAt: new Date(0),
    }),
  ).rejects.toMatchObject(invalid);
});
it("accepts multiple reporters on one post", async () => {
  await Report.create([report, { ...report, reporterId: id() }]);
  expect(
    await Report.countDocuments({ postId: report.postId, status: "open" }),
  ).toBe(2);
});
const access = {
  actorId: id(),
  role: "admin",
  kind: "access",
  action: "read_audit",
  outcome: "success",
  requestId: randomUUID(),
} as const;
function decision() {
  const _id = id();
  const before = {
    postStatus: "published",
    authorStatus: "active",
    warningCount: 0,
    openReports: 2,
    version: 0,
  } as const;
  return {
    ...access,
    _id,
    kind: "moderation",
    action: "dismiss",
    targetId: report.postId,
    sourceReportId: id(),
    authorId: post.authorId,
    reason: "Review complete",
    before,
    after: { ...before, version: 1, openReports: 0 },
    retryKey: randomUUID(),
    canonical: { expectedVersion: 0 },
    receipt: {
      decisionId: _id,
      postId: report.postId,
      action: "dismiss",
      closedCount: 2,
      closedAt: new Date(),
      postVersion: 1,
    },
  } as const;
}
it("scopes replay keys to actors and hides private fields", async () => {
  const event = decision();
  const eventId = await appendEvent(event);
  expect(await readEvent(eventId)).not.toHaveProperty("receipt");
  expect(
    (await readReceipt(event.actorId, event.retryKey))?.receipt?.closedCount,
  ).toBe(2);
  await expect(
    appendEvent({ ...decision(), retryKey: event.retryKey }),
  ).rejects.toMatchObject(duplicate);
  await appendEvent({ ...decision(), actorId: id(), retryKey: event.retryKey });
});
it("accepts repeated access without keys", async () => {
  const first = await appendEvent(access);
  await appendEvent({ ...access, requestId: randomUUID() });
  expect(await readEvent(first)).toMatchObject({ before: {}, after: {} });
});
it("rejects incomplete snapshots", async () => {
  await expect(appendEvent({ ...decision(), after: {} })).rejects.toMatchObject(
    invalid,
  );
});
it("creates all declared indexes repeatedly without losing records", async () => {
  const city = await City.create({ name: "Test", slug: "test" });
  await ensureIndexes();
  expect(await City.exists({ _id: city._id })).toBeTruthy();
  const expected = {
    cities: ["slug_1"],
    zones: ["cityId_1_slug_1"],
    staff: ["username_1"],
    posts: [],
    users: ["cityId_1_status_1", "zoneId_1_status_1"],
    reports: [
      "status_1_createdAt_1__id_1",
      "status_1_cityId_1_createdAt_1__id_1",
      "status_1_reason_1_createdAt_1__id_1",
      "postId_1_status_1",
      "createdAt_1__id_1",
      "closedAt_1_cityId_1",
      "decisionId_1",
    ],
    auditEvents: ["at_-1__id_-1", "actorId_1_retryKey_1"],
  };
  for (const [name, keys] of Object.entries(expected)) {
    const indexes = await mongoose.connection.collection(name).indexes();
    expect(indexes.map((index) => index.name).sort()).toEqual(
      ["_id_", ...keys].sort(),
    );
  }
});

it("rolls back an audit insert with the surrounding transaction", async () => {
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const eventId = await appendEvent(access, session);
    expect(await readEvent(eventId, session)).toBeTruthy();
    await session.abortTransaction();
    expect(await readEvent(eventId)).toBeNull();
  } finally {
    await session.endSession();
  }
});
it("accepts an anonymous failed login without storing credentials", async () => {
  const eventId = await appendEvent({
    kind: "access",
    action: "login",
    outcome: "failure",
    requestId: randomUUID(),
  });
  expect(await readEvent(eventId)).toMatchObject({
    actorId: null,
    before: {},
    after: {},
  });
});
it("supports typed campaign receipts without a campaign collection", async () => {
  const targetId = id();
  const canonical = {
    title: "Example",
    targetType: "city",
    targetId: location.cityId,
    requestedAt: new Date(),
  };
  const totals = { audience: 3, capped: 1, scheduled: 2 };
  const eventId = await appendEvent({
    ...access,
    kind: "campaign",
    action: "simulate",
    targetId,
    retryKey: randomUUID(),
    canonical,
    before: { planState: "absent", audience: 0, capped: 0, scheduled: 0 },
    after: { planState: "planned", ...totals },
    receipt: {
      ...canonical,
      ...totals,
      campaignId: targetId,
      simulationOnly: true,
      candidateAt: new Date(),
    },
  });
  expect((await readEvent(eventId))?.after?.scheduled).toBe(2);
});
