import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  fixture,
  events,
  root,
  postId,
  type Fixture,
} from "./moderation/fixture.js";
import { oid } from "../src/database/seed/common.js";
import { checkDatabase } from "../src/database/seed/seed.js";
import { Report } from "../src/modules/moderation/report.js";
import { Staff } from "../src/modules/staff/staff.js";
import * as permissions from "../src/modules/auth/permissions.js";
import { midnight } from "../src/modules/statistics/dates.js";

const url = root + "/stats";
const period = "?from=2025-03-02&to=2025-04-02";
const metrics = {
  received: z.int().nonnegative(),
  handled: z.int().nonnegative(),
  avgHandlingMs: z.number().nonnegative().nullable(),
};
const schema = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  timezone: z.literal("Africa/Tunis"),
  rows: z.array(
    z.strictObject({
      day: z.iso.date(),
      cityId: z.string().regex(/^[a-f0-9]{24}$/),
      ...metrics,
    }),
  ),
  totals: z.strictObject(metrics),
});
const empty = { received: 0, handled: 0, avgHandlingMs: null };
let f: Fixture;
beforeAll(async () => {
  f = await fixture();
}, 30000);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await f?.cleanup();
}, 20000);
async function read(query = period) {
  const res = await f
    .get(url + query)
    .expect(200)
    .expect("Cache-Control", "no-store");
  return schema.parse(res.body);
}
it.each(["admin", "moderator"] as const)(
  "logs one read for %s",
  async (role) => {
    const res = await f.get(url + period, role).expect(200);
    expect(
      await events()
        .find({ requestId: res.get("X-Request-Id") })
        .toArray(),
    ).toMatchObject([{ role, action: "read_stats", outcome: "success" }]);
  },
);
it("requires a valid token", async () => {
  await f.api.get(url + period).expect(401);
  await f.api
    .get(url + period)
    .auth("bad", { type: "bearer" })
    .expect(401);
});
it("rejects expiry", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.now() + 901000);
  await f.get(url + period).expect(401);
});
it("rejects disabled staff", async () => {
  const id = oid(4, 1);
  await Staff.findByIdAndUpdate(id, { active: false });
  try {
    await f.get(url + period).expect(401);
  } finally {
    await Staff.findByIdAndUpdate(id, { active: true });
  }
});
it("uses the central permission and logs one denial", async () => {
  const can = vi.spyOn(permissions, "can").mockReturnValue(false);
  const res = await f.get(url + period).expect(403);
  expect(can).toHaveBeenCalledWith("moderator", "statistics.read");
  expect(
    await events()
      .find({ requestId: res.get("X-Request-Id") })
      .toArray(),
  ).toMatchObject([{ action: "access_denied" }]);
});
it.each([
  "?from=2025-01-01",
  "?to=2025-03-01",
  "?from=2025-2-01&to=2025-03-01",
  "?from=2025-02-29&to=2025-03-01",
  "?from=2025-03-01&to=2025-02-01",
  "?from=2025-03-01&to=2025-03-01",
  "?from=2025-01-01&to=2025-04-02",
  period + "&cityId=x",
  period + "&x=1",
  period + "&to=2025-04-02",
  period + "&cityId=" + oid(1, 0) + "&cityId=" + oid(1, 1),
])("rejects %s", async (query) => {
  await f.get(url + query).expect(400);
});
it("fills 90 days in stable order across New Year", async () => {
  const data = await read("?from=2023-12-01&to=2024-02-29");
  expect(data.rows).toHaveLength(450);
  expect(data.totals).toEqual(empty);
  const keys = data.rows.map((r) => r.day + r.cityId);
  expect(keys).toEqual([...new Set(keys)].sort());
  expect(
    data.rows.every(
      (r) => r.received === 0 && r.handled === 0 && r.avgHandlingMs === null,
    ),
  ).toBe(true);
});
it("returns no rows for an unknown city", async () => {
  expect(await read(period + "&cityId=" + "0".repeat(24))).toMatchObject({
    rows: [],
    totals: empty,
  });
});
it("resolves historical Tunis summer time", () => {
  expect(midnight("2008-07-01").toISOString()).toBe("2008-06-30T22:00:00.000Z");
});
it("reconciles all reports independently without modifying moderation data", async () => {
  const reports = await Report.find().lean();
  const result = await read();
  expect(await read()).toEqual(result);
  expect(await Report.find().lean()).toEqual(reports);
  expect(await events().countDocuments({ kind: "moderation" })).toBe(89);
  const durations = reports.flatMap((r) =>
    r.closedAt ? [+r.closedAt - +r.createdAt] : [],
  );
  expect(result.totals).toEqual({
    received: 150,
    handled: 90,
    avgHandlingMs: durations.reduce((a, b) => a + b, 0) / 90,
  });
  for (const key of ["received", "handled"] as const)
    expect(result.rows.reduce((n, row) => n + row[key], 0)).toBe(
      result.totals[key],
    );
  expect((await read(period + "&cityId=" + oid(1, 0))).totals.received).toBe(
    35,
  );
});
function sample(city: number, created: string, closed?: string) {
  return {
    cityId: oid(1, city),
    reason: "other",
    reporterId: oid(3, 0),
    postId: oid(5, 0),
    createdAt: new Date(created),
    ...(closed
      ? { closedAt: new Date(closed), status: "closed", decisionId: oid(7, 0) }
      : {}),
  };
}
it("weights one hour and nine ten-minute closures by report", async () => {
  await Report.insertMany([
    sample(0, "2024-06-01T08:00Z", "2024-06-01T09:00Z"),
    ...Array.from({ length: 9 }, () =>
      sample(1, "2024-06-01T08:50Z", "2024-06-01T09:00Z"),
    ),
  ]);
  const result = await read("?from=2024-06-01&to=2024-06-02");
  expect(result.rows.map((r) => r.avgHandlingMs)).toEqual([
    3600000,
    600000,
    null,
    null,
    null,
  ]);
  expect(result.totals).toEqual({
    received: 10,
    handled: 10,
    avgHandlingMs: 900000,
  });
});
it("uses independent inclusive and exclusive Tunis leap-day boundaries", async () => {
  const start = "2024-02-28T23:00Z",
    end = "2024-02-29T23:00Z";
  await Report.insertMany([
    sample(0, "2024-02-28T22:59Z", start),
    sample(0, start, end),
    sample(0, start),
    sample(0, end, end),
  ]);
  const query = "&cityId=" + oid(1, 0);
  const leap = await read("?from=2024-02-29&to=2024-03-01" + query);
  expect(leap.rows).toEqual([
    {
      cityId: String(oid(1, 0)),
      day: "2024-02-29",
      received: 2,
      handled: 1,
      avgHandlingMs: 60000,
    },
  ]);
  expect((await read("?from=2024-03-01&to=2024-03-02" + query)).totals).toEqual(
    { received: 1, handled: 2, avgHandlingMs: 43200000 },
  );
});
it("closes five reports once across a replay in a fresh database", async () => {
  await f.cleanup();
  const at = new Date("2025-04-01T10:00:00Z");
  f = await fixture(() => at);
  const before = await read();
  const key = randomUUID();
  const filter = { postId: postId(91) };
  const group = await Report.find(filter).lean();
  expect(group).toHaveLength(5);
  const response = await f.submit(91, "remove", key).expect(201);
  expect(await Report.countDocuments({ ...filter, status: "closed" })).toBe(5);
  const after = await read();
  const duration = group.reduce(
    (sum, r) => sum + at.getTime() - r.createdAt.getTime(),
    0,
  );
  expect(after.rows.filter((r) => r.day === "2025-04-01" && r.handled)).toEqual(
    [
      {
        day: "2025-04-01",
        cityId: String(group[0]?.cityId),
        received: 0,
        handled: 5,
        avgHandlingMs: duration / 5,
      },
    ],
  );
  expect(after.totals).toEqual({
    received: 150,
    handled: 95,
    avgHandlingMs: ((before.totals.avgHandlingMs ?? 0) * 90 + duration) / 95,
  });
  await f.submit(91, "remove", key).expect(200, response.body);
  expect(await read()).toEqual(after);
  expect(await events().countDocuments({ kind: "moderation" })).toBe(90);
  expect((await checkDatabase()).violations).toEqual([]);
  console.info("Scenario A", before.totals, after.totals);
}, 30000);

it("classifies statistics storage failures and disables caching", async () => {
  vi.spyOn(Report, "aggregate").mockImplementationOnce(() => {
    throw Error("private database message");
  });
  const result = await f.get(url + period).expect(503);
  expect(result.headers["cache-control"]).toBe("no-store");
  expect(result.body.code).toBe("STATISTICS_UNAVAILABLE");
  expect(result.text).not.toContain("private database message");
});
