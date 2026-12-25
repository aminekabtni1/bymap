import { beforeAll, afterAll, expect, it } from "vitest";
import { z } from "zod";
import {
  fixture,
  root,
  reports,
  path,
  reportId,
  events,
  type Fixture,
} from "./fixture.js";
import { Report } from "../../src/modules/moderation/report.js";
import { oid } from "../../src/database/seed/common.js";
import { reportReasons, reportStatuses } from "../../src/modules/domain.js";
import { randomUUID } from "node:crypto";

let f: Fixture;
beforeAll(async () => {
  f = await fixture();
}, 30000);
afterAll(async () => {
  await f?.cleanup();
}, 20000);
const geo = root + "/geography";
const cityId = String(oid(1, 1));
const row = z.strictObject({
  id: z.string(),
  cityId: z.string(),
  postId: z.string(),
  status: z.enum(reportStatuses),
  reason: z.enum(reportReasons),
  createdAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
});
const page = z.strictObject({
  items: z.array(row),
  nextCursor: z.string().nullable(),
});
it.each([geo, reports, path(91)])(
  "requires authentication for %s",
  async (url) => {
    await f.api.get(url).expect(401);
  },
);
it("projects all zones linked to sorted cities", async () => {
  const response = await f.get(geo).expect(200);
  const place = z.strictObject({ id: z.string(), name: z.string() });
  const { cities, zones } = z
    .strictObject({
      cities: z.array(place),
      zones: z.array(place.extend({ cityId: z.string() })),
    })
    .parse(response.body);
  expect(cities).toHaveLength(5);
  expect(zones).toHaveLength(20);
  expect(cities.map((c) => c.name)).toEqual(cities.map((c) => c.name).sort());
  for (const city of cities)
    expect(zones.filter((z) => z.cityId === city.id)).toHaveLength(4);
});
it.each(["admin", "moderator"] as const)(
  "returns 25 oldest open reports for %s",
  async (role) => {
    const res = await f.get(reports, role).expect(200);
    const data = page.parse(res.body);
    expect(data.items).toHaveLength(25);
    expect(
      data.items.every((r) => r.status === "open" && r.closedAt === null),
    ).toBe(true);
    expect(data.items.map((r) => r.createdAt)).toEqual(
      data.items.map((r) => r.createdAt).sort(),
    );
    expect(data.items[0]?.id).toBe(reportId(91));
    expect(data.nextCursor).toBeTruthy();
  },
);
it.each([
  { status: "closed" },
  { cityId },
  { reason: "scam" },
  { cityId, reason: "scam", status: "open" },
])("applies filters %j", async (query) => {
  const res = await f
    .get(reports)
    .query({ ...query, limit: 100 })
    .expect(200);
  const { items, nextCursor } = page.parse(res.body);
  expect(items.length).toBeGreaterThan(0);
  for (const item of items)
    expect(item).toMatchObject({ status: "open", ...query });
  expect(nextCursor).toBeNull();
});
it("returns empty pages without a cursor", async () => {
  await f
    .get(reports)
    .query({ cityId: String(oid(1, 55)) })
    .expect(200, { items: [], nextCursor: null });
});
it.each([
  "status=x",
  "reason=unknown",
  "cityId=bad",
  "limit=101",
  "limit=0",
  "limit=1.5",
  "status=open&status=closed",
  "skip=5",
  "cityId%5B%24ne%5D=x",
  "cursor=bad",
  "cursor=",
])("rejects %s", async (q) => {
  await f.get(reports + "?" + q).expect(400);
});
it("rejects cursor changes, including cross-filter reuse", async () => {
  const { nextCursor } = page.parse((await f.get(reports).expect(200)).body);
  for (const query of [
    { cursor: nextCursor, status: "all" },
    { cursor: nextCursor, reason: "spam" },
    { cursor: nextCursor, cityId },
    { cursor: nextCursor + "x" },
  ]) {
    const res = await f.get(reports).query(query).expect(400);
    expect(res.body).toMatchObject({ code: "INVALID_CURSOR" });
  }
});
it("paginates tied timestamps across all statuses without gaps", async () => {
  const tie = new Date("2025-03-02T02:00:00Z");
  await Report.updateMany(
    { _id: { $in: [91, 92, 93, 94, 95].map(reportId) } },
    { $set: { createdAt: tie } },
    { overwriteImmutable: true, timestamps: false },
  );
  expect(await Report.countDocuments({ createdAt: tie })).toBe(5);
  const expected = await Report.find()
    .select("_id")
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  let cursor: string | null = null;
  const ids: string[] = [];
  do {
    const res = await f
      .get(reports)
      .query({
        status: "all",
        limit: ids.length === 0 ? 4 : 17,
        ...(cursor ? { cursor } : {}),
      })
      .expect(200);
    const data = page.parse(res.body);
    ids.push(...data.items.map((r) => r.id));
    cursor = data.nextCursor;
  } while (cursor && ids.length <= 150);
  expect(ids).toHaveLength(150);
  expect(ids).toEqual(expected.map((row) => String(row._id)));
  expect(
    ids.filter((id) => [91, 92, 93, 94, 95].map(reportId).includes(id)),
  ).toEqual([91, 92, 93, 94, 95].map(reportId));
});
it.each(["admin", "moderator"] as const)(
  "returns projected detail for %s",
  async (role) => {
    const res = await f.get(path(91), role).expect(200);
    const detail = z
      .strictObject({
        report: row,
        post: z.strictObject({
          id: z.string(),
          text: z.string(),
          authorId: z.string(),
          zoneId: z.string(),
          status: z.literal("published"),
          version: z.literal(0),
        }),
        author: z.strictObject({
          id: z.string(),
          alias: z.string(),
          warningCount: z.number(),
          status: z.literal("active"),
        }),
        openReportCount: z.literal(5),
        allowedActions: z.array(z.string()),
      })
      .parse(res.body);
    expect(detail.report.postId).toBe(detail.post.id);
    expect(detail.author.id).toBe(detail.post.authorId);
    expect(detail.allowedActions).toEqual(
      role === "admin"
        ? ["dismiss", "remove", "warn", "suspend"]
        : ["dismiss", "remove", "warn"],
    );
    expect(
      await events().findOne({ requestId: res.get("X-Request-Id") }),
    ).toMatchObject({
      kind: "access",
      action: "read_reports",
      outcome: "success",
    });
  },
);
it("retains removed content in read-only history", async () => {
  const r = await f.get(path(1), "admin").expect(200);
  expect(r.body).toMatchObject({
    post: { status: "removed", text: expect.any(String) },
    openReportCount: 0,
    allowedActions: [],
  });
});
it("distinguishes invalid from missing IDs", async () => {
  await f.get(reports + "/bad").expect(400);
  await f.get(path(999)).expect(404);
});
it("authenticates decisions before validating the command", async () => {
  await f.api.post(path(91) + "/decisions").expect(401);
});
it.each([
  { reason: "" },
  { reason: "   " },
  { reason: "x".repeat(501) },
  { reason: undefined },
  { action: "ban" },
  { expectedVersion: -1 },
  { expectedVersion: 0.5 },
  { expectedVersion: "0" },
  { actorId: reportId(1) },
])("rejects invalid commands %#", async (patch) => {
  const res = await f
    .post(91)
    .set("Idempotency-Key", randomUUID())
    .send({
      action: "warn",
      reason: "Valid reason",
      expectedVersion: 0,
      ...patch,
    })
    .expect(400);
  expect(res.body).toMatchObject({ code: "INVALID_DECISION" });
});
it("requires a UUID key", async () => {
  for (const key of [null, "invalid"]) {
    const req = f.post(91);
    if (key) req.set("Idempotency-Key", key);
    await req
      .send({ action: "warn", reason: "Valid reason", expectedVersion: 0 })
      .expect(400);
  }
});
