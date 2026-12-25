import { beforeAll, afterAll, afterEach, it, vi, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { fixture, root, events, type Fixture } from "./moderation/fixture.js";
import { oid } from "../src/database/seed/common.js";
import { checkDatabase } from "../src/database/seed/seed.js";
import { City } from "../src/modules/geography/models.js";
import { User } from "../src/modules/users/user.js";
import * as audit from "../src/modules/audit/events.js";
import {
  Campaign,
  Planner,
  PlanItem,
} from "../src/modules/campaigns/models.js";
const url = root + "/campaigns",
  stats = root + "/stats?from=2025-03-02&to=2025-04-02";
let f: Fixture;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2025-04-01T10:00Z"));
  f = await fixture();
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  vi.useRealTimers();
  await f?.cleanup();
});
const input = {
  title: "  Local events  ",
  targetType: "city",
  targetId: String(oid(1, 0)),
  requestedAt: "2025-04-02T21:30:00Z",
};
const create = (
  patch: Record<string, unknown> = {},
  key: string = randomUUID(),
) =>
  f
    .adminWrite("post", url)
    .set("Idempotency-Key", key)
    .send({ ...input, ...patch });
const get = (id: string, query = "") => f.get(url + "/" + id + query, "admin");
it("requires authentication", async () => {
  await f.api.post(url).send(input).expect(401);
  await f.api.get(url + "/" + input.targetId).expect(401);
});
it("rejects moderator writes and reads", async () => {
  await f.moderatorWrite(url).send(input).expect(403);
  await f.get(url + "/" + input.targetId).expect(403);
});
it.each([
  { title: " " },
  { title: "x".repeat(121) },
  { targetType: "region" },
  { targetId: "bad" },
  { targetId: undefined },
  { requestedAt: "yesterday" },
  { requestedAt: "2025-04-02T10:00:00+01:00" },
  { requestedAt: "2025-04-01T10:00:00Z" },
  { extra: 1 },
])("rejects invalid input %j", async (patch) => {
  await create(patch).expect(400);
});
it("checks keys and missing targets", async () => {
  await create({}, "bad").expect(400);
  await create({ targetId: String(oid(1, 99)) }).expect(404);
  await get(input.targetId).expect(404);
});
it("preserves a city audience and signed pages with access and command audits", async () => {
  const before = await f.get(stats).expect(200);
  const key = randomUUID();
  const { body } = await create({}, key).expect(201);
  const active = await User.find({
    cityId: input.targetId,
    status: "active",
  }).sort({ _id: 1 });
  expect(active.length).toBeGreaterThan(2);
  expect(body).toMatchObject({
    title: "Local events",
    candidateAt: "2025-04-03T07:00:00.000Z",
    audience: active.length,
    scheduled: active.length,
    capped: 0,
    simulationOnly: true,
  });
  expect(
    (await create({ title: "Local events" }, key).expect(200)).body,
  ).toEqual(body);
  await create({ title: "Changed" }, key).expect(409);
  await f.submit(91, "warn", key, "admin").expect(409);
  const first = (await get(body.campaignId, "?limit=2").expect(200)).body;
  expect(first.plan).toEqual(body);
  const rest = (
    await get(body.campaignId, "?cursor=" + first.nextCursor).expect(200)
  ).body;
  expect([...first.items, ...rest.items]).toEqual(
    active.map((u) => ({
      userId: String(u._id),
      outcome: "scheduled",
      scheduledAt: body.candidateAt,
    })),
  );
  await get(body.campaignId, "?cursor=invalid").expect(400);
  await get(body.campaignId, "?limit=101").expect(400);
  const other = await create({
    targetType: "zone",
    targetId: String(oid(2, 0)),
  }).expect(201);
  expect(other.body.audience).toBe(
    active.filter((u) => u.zoneId.equals(oid(2, 0))).length,
  );
  await get(other.body.campaignId, "?cursor=" + first.nextCursor).expect(400);
  const history = (
    await f.get(root + "/audit?kind=campaign", "admin").expect(200)
  ).body;
  expect(history.items).toHaveLength(2);
  expect(
    history.items.find(
      (e: { targetId: string }) => e.targetId === body.campaignId,
    ),
  ).toMatchObject({
    action: "simulate",
    after: { planState: "planned", scheduled: active.length },
  });
  expect(JSON.stringify(history)).not.toContain(key);
  expect(await events().countDocuments({ action: "read_campaign" })).toBe(2);
  expect((await f.get(stats)).body).toEqual(before.body);
  vi.setSystemTime(new Date("2025-04-03T08:00Z"));
  try {
    const actor = await Campaign.findById(body.campaignId).orFail();
    const { simulate } = await import("../src/modules/campaigns/service.js");
    const { command } = await import("../src/modules/campaigns/validation.js");
    expect(
      (
        await simulate(
          { staffId: String(actor.createdBy), role: "admin" },
          "test",
          command(input, key),
        )
      ).status,
    ).toBe(200);
  } finally {
    vi.setSystemTime(new Date("2025-04-01T10:00Z"));
  }
});
it("returns a valid empty receipt", async () => {
  const target = await City.create({ name: "Empty", slug: "empty" });
  const { body } = await create({ targetId: String(target._id) }).expect(201);
  expect(body).toMatchObject({ audience: 0, scheduled: 0, capped: 0 });
  expect((await get(body.campaignId)).body.items).toEqual([]);
});
it("serializes concurrent identical commands and competing slots", async () => {
  const key = randomUUID(),
    patch = { requestedAt: "2025-05-01T08:00:00Z" };
  const replies = await Promise.all([create(patch, key), create(patch, key)]);
  expect(replies.map((r) => r.status).sort()).toEqual([200, 201]);
  expect(replies[0]?.body).toEqual(replies[1]?.body);
  const n = replies[0]?.body.audience;
  const races = await Promise.all([create(patch), create(patch)]);
  expect(races.map((r) => r.body.scheduled).sort((a, b) => a - b)).toEqual([
    0,
    n,
  ]);
  const blocked = races.find((r) => r.body.capped === n);
  expect(
    await PlanItem.countDocuments({
      campaignId: blocked?.body.campaignId,
      scheduledAt: null,
    }),
  ).toBe(n);
  expect(
    (await create({ requestedAt: "2025-05-02T08:00:00Z" })).body.scheduled,
  ).toBe(n);
});
it("checks future reservations and independent histories", async () => {
  for (const hour of ["15", "11"])
    await create({
      targetType: "zone",
      targetId: String(oid(2, 0)),
      requestedAt: "2025-06-01T" + hour + ":00:00Z",
    }).expect(201);
  const { body } = await create({ requestedAt: "2025-06-01T09:00:00Z" }).expect(
    201,
  );
  expect(body.scheduled).toBeGreaterThan(0);
  expect(body.capped).toBeGreaterThan(0);
  expect(body.scheduled + body.capped).toBe(body.audience);
});
async function counts() {
  return [
    await Campaign.countDocuments(),
    await PlanItem.countDocuments(),
    await events().countDocuments({ kind: "campaign" }),
    (await Planner.findOne().orFail()).revision,
  ];
}
it.each(["campaign", "items", "audit"])(
  "rolls back failed %s insertion",
  async (stage) => {
    const before = await counts();
    const failure = Error("injected");
    if (stage === "campaign")
      vi.spyOn(Campaign.prototype, "save").mockRejectedValueOnce(failure);
    if (stage === "items")
      vi.spyOn(PlanItem, "insertMany").mockRejectedValueOnce(failure);
    if (stage === "audit")
      vi.spyOn(audit, "appendEvent").mockRejectedValueOnce(failure);
    await create().expect(503);
    expect(await counts()).toEqual(before);
    expect((await checkDatabase()).violations).toEqual([]);
  },
);

it("selects warned active residents and skips suspended residents", async () => {
  const suspended = await User.findOne({ status: "suspended" }).orFail();
  const warned = await User.findOne({
    status: "active",
    warningCount: { $gt: 0 },
  }).orFail();
  for (const user of [suspended, warned]) {
    const response = await create({
      targetId: String(user.cityId),
      requestedAt: "2025-12-10T12:00:00Z",
    }).expect(201);
    expect(
      Boolean(
        await PlanItem.exists({
          campaignId: response.body.campaignId,
          userId: user._id,
        }),
      ),
    ).toBe(user.status === "active");
  }
});
it("does not consume slots for capped rows on the next day", async () => {
  for (const hour of ["08", "13", "17"])
    await create({ requestedAt: "2025-10-01T" + hour + ":00:00Z" }).expect(201);
  const res = await create({ requestedAt: "2025-10-02T08:00:00Z" }).expect(201);
  expect(res.body.scheduled).toBe(res.body.audience);
  expect((await checkDatabase()).violations).toEqual([]);
});
it("rejects an administrator moderation key for a campaign", async () => {
  const key = randomUUID();
  await f.submit(91, "dismiss", key, "admin").expect(201);
  await create({}, key).expect(409);
});
