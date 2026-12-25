import { isDeepStrictEqual } from "node:util";
import type { Data } from "./inspect.js";
import { summary } from "./inspect.js";
import { generate, scenarios } from "./generate.js";
import { oid, tunisDay } from "./common.js";

export function validate(data: Data, end: number, initial: boolean) {
  const { cities, zones, users, posts, staff, reports, events } = data;
  const violations: string[] = [];
  function check(ok: unknown, message: string) {
    if (!ok) violations.push(message);
  }
  const fixture = generate(end);
  for (const key of ["cities", "zones", "users", "posts", "reports"] as const) {
    const rows = data[key];
    const ids = new Set(rows.map((row) => String(row._id)));
    check(
      fixture[key].every((row) => ids.has(String(row._id))),
      key + " missing seed records",
    );
    if (initial) check(rows.length === fixture[key].length, key + " count");
  }
  for (const [i, role] of (["admin", "moderator"] as const).entries()) {
    check(
      staff.some(
        (s) =>
          s._id.equals(oid(4, i)) &&
          (!initial || s.role === role) &&
          s.username === role &&
          typeof s.passwordHash === "string" &&
          s.passwordHash.startsWith("$argon2id$"),
      ),
      role + " identity",
    );
  }
  const byCity = new Set(cities.map((c) => String(c._id)));
  const byZone = new Map(zones.map((z) => [String(z._id), String(z.cityId)]));
  for (const z of zones) check(byCity.has(String(z.cityId)), "zone " + z._id);
  for (const row of [...posts, ...users])
    check(
      byZone.get(String(row.zoneId)) === String(row.cityId),
      "location " + row._id,
    );
  const authors = new Map(users.map((u) => [String(u._id), u]));
  const targets = new Map(posts.map((p) => [String(p._id), p]));
  const seen = new Set<string>();
  const now = Date.now();
  for (const row of [
    ...cities,
    ...zones,
    ...users,
    ...posts,
    ...staff,
    ...reports,
  ])
    check(
      +row.createdAt <= +row.updatedAt && +row.updatedAt <= now,
      "timestamps " + row._id,
    );
  for (const p of posts) {
    const author = authors.get(String(p.authorId));
    check(
      author &&
        +author.createdAt <= +p.createdAt &&
        (!author.suspendedAt || author.suspendedAt > p.createdAt),
      "post author " + p._id,
    );
  }
  for (const r of reports) {
    const p = targets.get(String(r.postId));
    const u = authors.get(String(r.reporterId));
    const pair = r.postId + "-" + r.reporterId;
    check(
      u &&
        u.createdAt < r.createdAt &&
        (!u.suspendedAt || u.suspendedAt > r.createdAt) &&
        p &&
        !p.authorId.equals(r.reporterId) &&
        p.cityId.equals(r.cityId) &&
        p.createdAt < r.createdAt &&
        !seen.has(pair),
      "report relationship " + r._id,
    );
    seen.add(pair);
    const decision = events.find((e) => e._id.equals(r.decisionId));
    check(
      r.status === "open"
        ? r.closedAt === null && r.decisionId === null
        : r.status === "closed" &&
            r.closedAt &&
            r.closedAt > r.createdAt &&
            decision?.targetId?.equals(r.postId) &&
            +decision.at === +r.closedAt,
      "closure " + r._id,
    );
  }
  for (const e of events) {
    const p = targets.get(String(e.targetId));
    const actor = staff.find((s) => s._id.equals(e.actorId));
    const group = reports.filter((r) => e._id.equals(r.decisionId));
    const previous = events.filter((other) => other.at < e.at);
    const warnings = previous.filter(
      (other) => other.action === "warn" && other.authorId?.equals(e.authorId),
    ).length;
    const version = previous.filter((other) =>
      other.targetId?.equals(e.targetId),
    ).length;
    const suspended = previous.some(
      (other) =>
        other.authorId?.equals(e.authorId) && other.action === "suspend",
    );
    const removed = previous.some(
      (other) =>
        other.targetId?.equals(e.targetId) && other.action === "remove",
    );
    check(
      actor &&
        (!initial || actor.role === e.role) &&
        (e.action !== "suspend" || e.role === "admin") &&
        +e.at <= now,
      "permissions or date " + e._id,
    );
    check(
      p?.authorId.equals(e.authorId) &&
        group.some((r) => r._id.equals(e.sourceReportId)) &&
        group.length === e.before.openReports &&
        group.length === e.receipt?.closedCount &&
        !reports.some(
          (r) =>
            r.postId.equals(e.targetId) &&
            r.createdAt <= e.at &&
            (!r.closedAt || r.closedAt > e.at),
        ),
      "decision group " + e._id,
    );
    check(
      e.before.version === version &&
        e.after.version === version + 1 &&
        e.before.warningCount === warnings &&
        e.after.warningCount === warnings + Number(e.action === "warn") &&
        e.before.authorStatus === (suspended ? "suspended" : "active") &&
        e.after.authorStatus ===
          (suspended || e.action === "suspend" ? "suspended" : "active") &&
        e.before.postStatus === (removed ? "removed" : "published") &&
        e.after.postStatus ===
          (removed || e.action === "remove" ? "removed" : "published") &&
        e.after.openReports === 0 &&
        e.receipt?.decisionId?.equals(e._id) &&
        Number(e.receipt.closedAt) === +e.at,
      "snapshot " + e._id,
    );
  }
  for (const u of users) {
    const history = events.filter((e) => u._id.equals(e.authorId));
    const suspension = history.find((e) => e.action === "suspend");
    check(
      u.warningCount === history.filter((e) => e.action === "warn").length &&
        u.status === (suspension ? "suspended" : "active") &&
        Number(u.suspendedAt) === Number(suspension?.at ?? null),
      "resident history " + u._id,
    );
  }
  for (const p of posts) {
    const history = events.filter((e) => p._id.equals(e.targetId));
    const removal = history.find((e) => e.action === "remove");
    check(
      p.version === history.length &&
        p.status === (removal ? "removed" : "published") &&
        Number(p.removedAt) === Number(removal?.at ?? null),
      "post history " + p._id,
    );
  }
  for (const original of fixture.auditEvents)
    check(
      events.some(
        (e) =>
          e._id.equals(original._id) &&
          e.action === original.action &&
          +e.at === +original.at,
      ),
      "missing history " + original._id,
    );
  const result = summary(data, violations);
  if (initial) {
    check(staff.length === 2 && events.length === 89, "staff or audit count");
    check(
      isDeepStrictEqual(result.categories, {
        spam: 60,
        scam: 45,
        hateful_content: 15,
        other: 30,
      }) &&
        result.statuses.open === 60 &&
        result.statuses.closed === 90 &&
        Object.keys(result.days).length === 30,
      "report distribution",
    );
    const open = reports.filter((r) => r.status === "open");
    check(
      new Set(open.map((r) => String(r.cityId))).size === 5 &&
        new Set(open.map((r) => r.reason)).size === 4,
      "queue coverage",
    );
    for (const [name, [i, n]] of Object.entries(scenarios)) {
      const post = targets.get(String(oid(5, i)));
      const group = reports.filter((r) => r.postId.equals(oid(5, i)));
      const user = authors.get(String(post?.authorId));
      check(
        group.length === n &&
          group.every(
            (r, j) =>
              r._id.equals(oid(6, i + j)) &&
              r.status === (i < 90 ? "closed" : "open"),
          ) &&
          post?.status === (name === "E" ? "removed" : "published"),
        "scenario " + name,
      );
      if (name === "C" || name === "D")
        check(
          user?.status === "active" &&
            user.warningCount === (name === "C" ? 1 : 2),
          "warning scenario " + name,
        );
      if (name === "H")
        check(
          group.some(
            (r) => r.closedAt && tunisDay(r.closedAt) !== tunisDay(r.createdAt),
          ),
          "midnight",
        );
    }
    check(open[0]?.postId.equals(oid(5, 90)), "queue order");
  }
  return result;
}
