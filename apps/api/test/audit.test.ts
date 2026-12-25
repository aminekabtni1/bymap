import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  fixture,
  events,
  root,
  reports,
  type Fixture,
} from "./moderation/fixture.js";
import { oid } from "../src/database/seed/common.js";
import { Staff } from "../src/modules/staff/staff.js";
import * as audit from "../src/modules/audit/events.js";
import { eventKinds, outcomes, roles } from "../src/modules/domain.js";

const url = root + "/audit";
const admin = oid(4, 0);
const mod = oid(4, 1);
const actorId = String(admin);
const id = z.string().regex(/^[0-9a-f]{24}$/);
const state = z.strictObject({
  postStatus: z.string().optional(),
  authorStatus: z.string().optional(),
  warningCount: z.number().optional(),
  openReports: z.number().optional(),
  version: z.number().optional(),
  planState: z.string().optional(),
  audience: z.number().optional(),
  scheduled: z.number().optional(),
  capped: z.number().optional(),
});
const item = z.strictObject({
  id,
  at: z.iso.datetime(),
  actorId: id.nullable(),
  role: z.enum(roles).optional(),
  kind: z.enum(eventKinds),
  action: z.string(),
  targetId: id.optional(),
  sourceReportId: id.optional(),
  authorId: id.optional(),
  reason: z.string().optional(),
  outcome: z.enum(outcomes),
  requestId: z.string(),
  before: state,
  after: state,
});
const page = z.strictObject({
  items: z.array(item),
  nextCursor: z.string().nullable(),
});
let f: Fixture;
beforeAll(async () => {
  f = await fixture();
}, 30000);
afterAll(async () => {
  await f?.cleanup();
}, 20000);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
function read() {
  return f.get(url, "admin");
}
async function getPage(
  query: Record<string, string | number | undefined> = {},
) {
  const res = await read()
    .query(query)
    .expect(200)
    .expect("Cache-Control", "no-store");
  return page.parse(res.body);
}
it("requires authentication and rejects invalid tokens", async () => {
  await f.api.get(url).expect(401);
  await f.api.get(url).auth("invalid", { type: "bearer" }).expect(401);
});
it("rejects expired sessions", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + 1000 * 901);
  await read().expect(401);
});
it("ignores client roles and records exactly one moderator denial", async () => {
  const res = await f.get(url).set("X-Role", "admin").expect(403);
  const requestId = res.get("X-Request-Id");
  expect(Object.keys(res.body).sort()).toEqual([
    "code",
    "message",
    "requestId",
  ]);
  const rows = await events().find({ requestId }).toArray();
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    actorId: mod,
    role: "moderator",
    kind: "access",
    action: "access_denied",
    outcome: "denied",
  });
});
it("resolves current active status and permission on every request", async () => {
  try {
    await Staff.updateOne({ _id: admin }, { active: false });
    await read().expect(401);
    await Staff.updateOne({ _id: admin }, { active: true, role: "moderator" });
    await read().expect(403);
  } finally {
    await Staff.updateOne({ _id: admin }, { active: true, role: "admin" });
  }
});
it("selects 25 newest events before logging one access and leaves original records intact", async () => {
  const original = await events().find().sort({ at: -1, _id: -1 }).toArray();
  const res = await read().expect(200);
  const result = page.parse(res.body);
  expect(result.items.map((row) => row.id)).toEqual(
    original.slice(0, 25).map((row) => String(row._id)),
  );
  expect(result.nextCursor).toBeTruthy();
  const requestId = res.get("X-Request-Id");
  expect(result.items.some((row) => row.requestId === requestId)).toBe(false);
  const added = await events().find({ requestId }).toArray();
  expect(added).toHaveLength(1);
  expect(added[0]).toMatchObject({
    actorId: admin,
    role: "admin",
    action: "read_audit",
    kind: "access",
    before: {},
    after: {},
    outcome: "success",
  });
  expect(
    await events()
      .find({ requestId: { $ne: requestId } })
      .sort({ at: -1, _id: -1 })
      .toArray(),
  ).toEqual(original);
});
it.each([
  { kind: "moderation" },
  { kind: "access" },
  { actorId },
  { actorId, kind: "moderation" },
])("filters by %j", async (filter) => {
  const { items } = await getPage(filter);
  expect(items.length).toBeGreaterThan(0);
  for (const event of items) expect(event).toMatchObject(filter);
});
it("returns an empty terminal page", async () => {
  expect(await getPage({ kind: "campaign" })).toEqual({
    items: [],
    nextCursor: null,
  });
});
it.each([
  "kind=bad",
  "actorId=xyz",
  "actorId=ABCDEF123456789012345678",
  "kind=access&kind=moderation",
  "limit=5&limit=5",
  "actorId%5B%24ne%5D=x",
  "other=x",
  "limit=0",
  "limit=101",
  "limit=1.2",
  "cursor=",
  "cursor=broken",
  "cursor=x&cursor=y",
])("rejects invalid query %s", async (query) => {
  await f.get(url + "?" + query, "admin").expect(400);
});
it("rejects changed filters, tampered signatures and cursors from another endpoint", async () => {
  const { nextCursor } = await getPage({ kind: "moderation", limit: 1 });
  const queue = await f.get(reports, "admin").expect(200);
  const reportCursor = z
    .object({ nextCursor: z.string() })
    .parse(queue.body).nextCursor;
  for (const query of [
    { cursor: nextCursor },
    { cursor: nextCursor, kind: "moderation", actorId },
    { cursor: nextCursor + "a", kind: "moderation" },
    { cursor: reportCursor },
  ]) {
    expect((await read().query(query).expect(400)).body).toMatchObject({
      code: "INVALID_CURSOR",
    });
  }
  await f.get(reports, "admin").query({ cursor: nextCursor }).expect(400);
});
it("handles null actors with no role and empty snapshots", async () => {
  const requestId = randomUUID();
  await audit.appendEvent({
    kind: "access",
    action: "login",
    outcome: "failure",
    requestId,
  });
  const row = (await getPage({ kind: "access" })).items.find(
    (r) => r.requestId === requestId,
  );
  expect(row).toMatchObject({ actorId: null, before: {}, after: {} });
  expect(row).not.toHaveProperty("role");
  expect(row).not.toHaveProperty("reason");
});
it("traverses timestamp ties and ignores new inserts and access logs between pages", async () => {
  const at = new Date("2025-05-01T00:00:00Z");
  for (let i = 0; i < 19; i++)
    await audit.appendEvent({
      kind: "access",
      actorId: admin,
      role: "admin",
      action: "read_reports",
      outcome: "success",
      at,
      requestId: randomUUID(),
    });
  const expected = await events().find().sort({ at: -1, _id: -1 }).toArray();
  const first = await getPage({ limit: 7 });
  await audit.appendEvent({
    kind: "access",
    actorId: admin,
    role: "admin",
    action: "login",
    outcome: "success",
    requestId: randomUUID(),
  });
  const ids = first.items.map((row) => row.id);
  let cursor = first.nextCursor;
  while (cursor && ids.length <= expected.length) {
    const result = await getPage({ cursor, limit: 7 });
    ids.push(...result.items.map((row) => row.id));
    cursor = result.nextCursor;
  }
  expect(cursor).toBeNull();
  expect(ids).toEqual(expected.map((row) => String(row._id)));
  expect((await getPage({ limit: 100 })).items).toHaveLength(100);
});
it("projects committed snapshots without private retry, token or credential data", async () => {
  const key = randomUUID();
  const decision = await f.submit(91, "remove", key).expect(201);
  const receipt = z.object({ decisionId: id }).parse(decision.body);
  const res = await read()
    .query({ kind: "moderation", actorId: String(mod) })
    .expect(200);
  const row = page.parse(res.body).items[0];
  expect(row).toMatchObject({
    id: receipt.decisionId,
    action: "remove",
    role: "moderator",
    targetId: String(oid(5, 90)),
    sourceReportId: String(oid(6, 90)),
    before: { postStatus: "published", openReports: 5, version: 0 },
    after: { postStatus: "removed", openReports: 0, version: 1 },
  });
  expect(res.text.includes(key)).toBe(false);
  expect(res.text).not.toMatch(
    /password|argon2|accessToken|authorization|retryKey|canonical|receipt|mongodb:|JWT_SIGNING_SECRET|__v|"_id"/i,
  );
  await f.submit(91, "remove", key).expect(200, decision.body);
  expect(
    await events().countDocuments({ kind: "moderation", targetId: oid(5, 90) }),
  ).toBe(1);
});
it("maps campaign snapshots without leaking private plan fields", async () => {
  const targetId = oid(8, 1);
  const canonical = {
    title: "Synthetic plan",
    targetType: "city",
    targetId: oid(1, 0),
    requestedAt: new Date(),
  };
  const totals = { audience: 3, capped: 1, scheduled: 2 };
  await audit.appendEvent({
    actorId: admin,
    role: "admin",
    kind: "campaign",
    action: "simulate",
    outcome: "success",
    requestId: randomUUID(),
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
  const result = await getPage({ kind: "campaign" });
  expect(result.items).toHaveLength(1);
  expect(result.items[0]?.after).toEqual({ planState: "planned", ...totals });
});
it.each(["post", "put", "patch", "delete"] as const)(
  "exposes no %s operation",
  async (method) => {
    const before = await events().countDocuments();
    for (const path of [url, url + "/" + oid(7, 0)])
      await f.adminWrite(method, path).send({ action: "warn" }).expect(404);
    expect(await events().countDocuments()).toBe(before);
  },
);
it("does not serve a page when the access write fails", async () => {
  vi.spyOn(audit, "appendEvent").mockRejectedValueOnce(
    new Error("unavailable"),
  );
  const res = await read().expect(503);
  expect(res.body).not.toHaveProperty("items");
});
it("returns a safe service error when selection fails", async () => {
  vi.spyOn(audit, "selectHistory").mockRejectedValueOnce(
    new Error("private failure"),
  );
  const res = await read().expect(503);
  expect(res.body).toMatchObject({ code: "AUDIT_UNAVAILABLE" });
  expect(res.text).not.toContain("private failure");
});
