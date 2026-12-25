import { randomUUID } from "node:crypto";
import { fixture, root, reportId } from "./moderation/fixture.js";
import { oid, timestamps, day, item } from "../src/database/seed/common.js";
import { User } from "../src/modules/users/user.js";
import { Post } from "../src/modules/posts/post.js";
import { Report } from "../src/modules/moderation/report.js";
import { PlanItem } from "../src/modules/campaigns/models.js";
import { reportReasons } from "../src/modules/domain.js";
import { checkDatabase } from "../src/database/seed/seed.js";
import mongoose from "mongoose";
import { filters } from "../src/modules/statistics/validation.js";
import { pipeline } from "../src/modules/statistics/queries.js";

async function extend() {
  const base = Date.parse("2025-03-02T00:00Z");
  const residents = Array.from({ length: 900 }, (_, i) => ({
    _id: oid(3, i + 100),
    alias: "Resident " + i,
    cityId: oid(1, i % 5),
    zoneId: oid(2, 4 * (i % 5) + (i % 4)),
    ...timestamps(base - day * 2),
  }));
  const posts = Array.from({ length: 4500 }, (_, i) => {
    const user = item(residents, i);
    return {
      _id: oid(5, 100000 + i),
      authorId: user._id,
      cityId: user.cityId,
      zoneId: user.zoneId,
      text: "Synthetic neighbourhood notice " + i,
      ...timestamps(base - day),
    };
  });
  const reports = Array.from({ length: 9850 }, (_, i) => {
    const post = item(posts, i);
    return {
      _id: oid(6, i + 100000),
      postId: post._id,
      cityId: post.cityId,
      reporterId: item(residents, i + 1 + Math.floor(i / posts.length))._id,
      reason: item(reportReasons, i),
      ...timestamps(base + Math.floor((i * 29 * day) / 9850)),
    };
  });
  await User.insertMany(residents);
  await Post.insertMany(posts);
  await Report.insertMany(reports);
}
const f = await fixture();
try {
  await extend();
  const summary = await checkDatabase();
  console.log(
    "fixture",
    summary.counts,
    summary.statuses,
    summary.violations.length,
  );
  if (summary.violations.length)
    throw Error(
      "Fixture validation failed: " + summary.violations.slice(0, 2).join(","),
    );
  const cityId = oid(1, 0),
    queue = root + "/reports?status=open";
  const first = await f.get(queue).expect(200);
  const interval = { from: "2025-03-02", to: "2025-04-01" };
  const start = Date.UTC(2090, 0, 1, 12);
  const cases = [
    ["queue", queue],
    ["city", queue + "&cityId=" + cityId],
    ["combined", queue + "&cityId=" + cityId + "&reason=spam"],
    ["cursor", queue + "&cursor=" + first.body.nextCursor],
    ["detail", root + "/reports/" + reportId(91)],
    ["statistics", root + "/stats?" + new URLSearchParams(interval)],
    ["audit", root + "/audit"],
    ["plan", root + "/campaigns"],
  ] as const;
  let failures = 0;
  for (const [name, path] of cases) {
    const samples: number[] = [];
    let errors = 0,
      bytes = 0;
    for (let n = 0; n <= 20; n++) {
      const t = performance.now();
      const res =
        name === "plan"
          ? await f
              .adminWrite("post", path)
              .set("Idempotency-Key", randomUUID())
              .send({
                title: "Synthetic " + n,
                targetType: "city",
                targetId: String(cityId),
                requestedAt: new Date(start + n * 2 * day).toISOString(),
              })
          : await f.get(path, "admin");
      const elapsed = performance.now() - t;
      if (res.status !== (name === "plan" ? 201 : 200)) errors++;
      if (n) samples.push(elapsed);
      bytes = Buffer.byteLength(res.text);
    }
    failures += errors;
    samples.sort((a, b) => a - b);
    console.log(name, {
      median: ((item(samples, 9) + item(samples, 10)) / 2).toFixed(2),
      p95: item(samples, 18).toFixed(2),
      errors,
      bytes,
    });
  }
  const sort = { createdAt: 1, _id: 1 } as const;
  const userIds = (
    await User.find({ cityId, status: "active" }).select("_id").lean()
  ).map((u) => u._id);
  const plans = {
    queue: Report.find({ status: "open" }).sort(sort).limit(26),
    city: Report.find({ status: "open", cityId }).sort(sort).limit(26),
    combined: Report.find({ status: "open", cityId, reason: "spam" })
      .sort(sort)
      .limit(26),
    cursor: Report.find({
      status: "open",
      $or: [
        { createdAt: { $gt: new Date(first.body.items[24].createdAt) } },
        {
          createdAt: new Date(first.body.items[24].createdAt),
          _id: { $gt: first.body.items[24].id },
        },
      ],
    })
      .sort(sort)
      .limit(26),
    detail: Report.find({ postId: oid(5, 90), status: "open" }),
    audience: User.find({ cityId, status: "active" }).select("_id"),
    slots: PlanItem.find({
      userId: { $in: userIds },
      outcome: "scheduled",
      scheduledAt: { $gt: new Date(start - day), $lt: new Date(start + day) },
    }).select("userId scheduledAt -_id"),
  };
  function describe(name: string, raw: unknown) {
    const result = JSON.stringify(raw, (key, value: unknown) =>
      key === "rejectedPlans" ? undefined : value,
    );
    const matches = (key: string) =>
      [
        ...result.matchAll(new RegExp('"' + key + '":("[^"]+"|[0-9]+)', "g")),
      ].map((m) => m[1]);
    console.log(
      name,
      matches("indexName")[0] ?? matches("stage")[0],
      matches("totalDocsExamined")[0],
      matches("totalKeysExamined")[0],
      matches("executionTimeMillis")[0],
    );
  }
  for (const [name, q] of Object.entries(plans))
    describe(name, await q.explain("executionStats"));
  describe(
    "audit",
    await mongoose.connection
      .collection("auditEvents")
      .find()
      .sort({ at: -1, _id: -1 })
      .limit(26)
      .explain("executionStats"),
  );
  for (const field of ["createdAt", "closedAt"] as const)
    describe(
      field,
      await Report.aggregate(pipeline(filters(interval), field)).explain(
        "executionStats",
      ),
    );
  const after = await checkDatabase();
  console.log(
    "eligible",
    userIds.length,
    "after violations",
    after.violations.length,
  );
  if (failures || after.violations.length) throw Error("Invalid benchmark run");
} finally {
  await f.cleanup();
}
