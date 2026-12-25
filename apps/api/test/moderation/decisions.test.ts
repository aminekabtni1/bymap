import { randomUUID } from "node:crypto";
import { it, expect, afterEach, beforeEach, vi } from "vitest";
import { z } from "zod";
import {
  fixture,
  events,
  path,
  body,
  postId,
  reportId,
  type Fixture,
} from "./fixture.js";
import { Post } from "../../src/modules/posts/post.js";
import { Report } from "../../src/modules/moderation/report.js";
import { User } from "../../src/modules/users/user.js";
import * as audit from "../../src/modules/audit/events.js";
import { checkDatabase } from "../../src/database/seed/seed.js";
import { moderationActions } from "../../src/modules/domain.js";

let f: Fixture;
beforeEach(async () => {
  f = await fixture();
}, 30000);
afterEach(async () => {
  vi.restoreAllMocks();
  await f?.cleanup();
}, 20000);
const receipt = z.strictObject({
  decisionId: z.string(),
  postId: z.string(),
  action: z.enum(moderationActions),
  closedCount: z.number(),
  postVersion: z.number(),
  closedAt: z.iso.datetime(),
});
const history = () => events().find({ kind: "moderation" }).toArray();
async function state(n: number) {
  const post = await Post.findById(postId(n)).lean().orFail();
  const author = await User.findById(post.authorId).lean().orFail();
  const group = await Report.find({ postId: post._id }).sort({ _id: 1 }).lean();
  return { post, author, group };
}
async function integrity() {
  const result = await checkDatabase();
  expect(result.violations).toEqual([]);
  return result;
}
it("A removes once, closes five, preserves G and replays a normalized request", async () => {
  const before = await state(91);
  const control = await state(101);
  expect((await integrity()).statuses).toEqual({ open: 60, closed: 90 });
  const key = randomUUID();
  const initial = await f
    .submit(91, "remove", key, "moderator", "  Misleading reservation fee  ")
    .expect(201);
  const result = receipt.parse(initial.body);
  expect(result).toMatchObject({
    action: "remove",
    closedCount: 5,
    postId: String(postId(91)),
    postVersion: 1,
  });
  const after = await state(91);
  expect(after.author).toEqual(before.author);
  expect(after.post).toMatchObject({
    status: "removed",
    text: before.post.text,
    version: 1,
    removedAt: new Date(result.closedAt),
  });
  expect(after.group.map((r) => String(r._id))).toEqual(
    [91, 92, 93, 94, 95].map(reportId),
  );
  for (const row of after.group) {
    expect(row.status).toBe("closed");
    expect(String(row.decisionId)).toBe(result.decisionId);
    expect(row.closedAt?.toISOString()).toBe(result.closedAt);
  }
  const decisionId = after.group[0]?.decisionId;
  if (!decisionId) throw new Error("Missing decision");
  const event = await audit.readEvent(decisionId);
  expect(event).toMatchObject({
    requestId: initial.get("X-Request-Id"),
    role: "moderator",
    kind: "moderation",
    action: "remove",
    reason: "Misleading reservation fee",
    outcome: "success",
    at: new Date(result.closedAt),
    before: {
      postStatus: "published",
      version: 0,
      openReports: 5,
      warningCount: before.author.warningCount,
      authorStatus: "active",
    },
    after: {
      postStatus: "removed",
      version: 1,
      openReports: 0,
      warningCount: before.author.warningCount,
      authorStatus: "active",
    },
  });
  await f
    .submit(91, "remove", key, "moderator", "Misleading reservation fee")
    .expect(200, initial.body);
  expect(await state(91)).toEqual(after);
  expect(await state(101)).toEqual(control);
  expect(await history()).toHaveLength(90);
  expect((await integrity()).statuses).toEqual({ open: 55, closed: 95 });
});
it("B dismisses without touching the author or published content", async () => {
  const before = await state(96);
  await f.submit(96, "dismiss").expect(201);
  const after = await state(96);
  expect(after.author).toEqual(before.author);
  expect(after.post).toMatchObject({
    status: "published",
    version: 1,
    text: before.post.text,
  });
  expect(after.group[0]?.status).toBe("closed");
  await integrity();
});
it("C warns once and rejects divergent payloads and targets", async () => {
  const key = randomUUID();
  const first = await f.submit(97, "warn", key).expect(201);
  await f.submit(97, "warn", key).expect(200, first.body);
  for (const attempt of [
    f.submit(97, "dismiss", key),
    f.submit(97, "warn", key, "moderator", "New reason"),
    f.submit(96, "warn", key),
    f
      .post(97)
      .set("Idempotency-Key", key)
      .send({ ...body, action: "warn", expectedVersion: 1 }),
  ]) {
    expect((await attempt.expect(409)).body).toMatchObject({
      code: "IDEMPOTENCY_CONFLICT",
    });
  }
  const after = await state(97);
  expect(after.author).toMatchObject({ warningCount: 2, status: "active" });
  expect(after.post).toMatchObject({ status: "published", version: 1 });
  await f.submit(96, "dismiss", key, "admin").expect(201);
  await integrity();
});
it("D audits one denial then permits an administrator suspension", async () => {
  const before = await state(98);
  const denied = await f.submit(98, "suspend").expect(403);
  expect(
    await events().countDocuments({
      requestId: denied.get("X-Request-Id"),
      action: "access_denied",
      outcome: "denied",
    }),
  ).toBe(1);
  expect(await state(98)).toEqual(before);
  const res = await f.submit(98, "suspend", randomUUID(), "admin").expect(201);
  const after = await state(98);
  expect(after.author).toMatchObject({
    warningCount: 2,
    status: "suspended",
    suspendedAt: new Date(receipt.parse(res.body).closedAt),
  });
  expect(after.post).toMatchObject({ status: "published", version: 1 });
  await integrity();
});
it("refuses stale versions, closed reports and missing reports", async () => {
  expect(
    (
      await f
        .post(91)
        .set("Idempotency-Key", randomUUID())
        .send({ ...body, expectedVersion: 9 })
        .expect(409)
    ).body,
  ).toMatchObject({ code: "POST_VERSION_CONFLICT" });
  expect((await f.submit(1, "warn").expect(409)).body).toMatchObject({
    code: "REPORT_ALREADY_CLOSED",
  });
  await f.submit(999, "warn").expect(404);
  await integrity();
});
it("preserves previously closed reports on the same post", async () => {
  const closed = await state(3);
  const reporter = await User.findOne({
    status: "active",
    _id: { $nin: [closed.post.authorId, closed.group[0]?.reporterId] },
  }).orFail();
  await Report.create({
    _id: reportId(151),
    postId: postId(3),
    cityId: closed.post.cityId,
    reporterId: reporter._id,
    reason: "other",
    createdAt: new Date(Date.now() - 60000),
  });
  await f
    .post(151)
    .set("Idempotency-Key", randomUUID())
    .send({ ...body, expectedVersion: 1 })
    .expect(201);
  await integrity();
  expect(await Report.findById(reportId(3)).lean()).toEqual(closed.group[0]);
});
it("rejects incompatible states and omits the corresponding actions", async () => {
  const { author } = await state(98);
  await User.updateOne(
    { _id: author._id },
    { status: "suspended", suspendedAt: new Date() },
  );
  expect((await f.get(path(98), "admin")).body).toMatchObject({
    allowedActions: ["dismiss", "remove"],
  });
  for (const action of ["warn", "suspend"])
    expect(
      (await f.submit(98, action, randomUUID(), "admin").expect(409)).body,
    ).toMatchObject({ code: "AUTHOR_ALREADY_SUSPENDED" });
  await Post.updateOne(
    { _id: postId(98) },
    { status: "removed", removedAt: new Date() },
  );
  expect((await f.submit(98, "dismiss").expect(409)).body).toMatchObject({
    code: "POST_ALREADY_REMOVED",
  });
});
it.each(["author", "closure", "audit"])(
  "rolls back all effects after a forced %s failure",
  async (step) => {
    const before = await state(97);
    const fail = (): never => {
      throw new Error("private database detail");
    };
    if (step === "author")
      vi.spyOn(User, "updateOne").mockImplementationOnce(fail);
    if (step === "closure")
      vi.spyOn(Report, "updateMany").mockImplementationOnce(fail);
    if (step === "audit")
      vi.spyOn(audit, "appendEvent").mockImplementationOnce(fail);
    const res = await f.submit(97, "warn").expect(503);
    expect(res.text).not.toContain("private database detail");
    expect(await state(97)).toEqual(before);
    expect(await history()).toHaveLength(89);
    await integrity();
  },
);
it("returns one original and one replay for simultaneous identical warnings", async () => {
  const key = randomUUID();
  const [a, b] = await Promise.all([
    f.submit(97, "warn", key),
    f.submit(97, "warn", key),
  ]);
  expect([a.status, b.status].sort()).toEqual([200, 201]);
  expect(a.body).toEqual(b.body);
  expect((await state(97)).author.warningCount).toBe(2);
  expect(await history()).toHaveLength(90);
  await integrity();
});
it.each([99, 100])(
  "F commits only one winner when the second request selects %i",
  async (n) => {
    const before = await state(99);
    const [a, b] = await Promise.all([
      f.submit(99, "remove"),
      f.submit(n, "warn", randomUUID(), "admin"),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const winner = receipt.parse(a.status === 201 ? a.body : b.body);
    const after = await state(99);
    expect(after.post.version).toBe(1);
    expect(after.post.status).toBe(
      winner.action === "remove" ? "removed" : "published",
    );
    expect(after.author.warningCount).toBe(
      before.author.warningCount + Number(winner.action === "warn"),
    );
    expect(after.group.map((r) => String(r.decisionId))).toEqual([
      winner.decisionId,
      winner.decisionId,
    ]);
    expect(await history()).toHaveLength(90);
    await integrity();
  },
);
it("rolls back a duplicate key race on distinct posts", async () => {
  const key = randomUUID();
  const results = await Promise.all([
    f.submit(96, "warn", key),
    f.submit(97, "warn", key),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(results.find((r) => r.status === 409)?.body).toMatchObject({
    code: "IDEMPOTENCY_CONFLICT",
  });
  expect(await history()).toHaveLength(90);
  await integrity();
});
