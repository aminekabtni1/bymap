import mongoose, { type ClientSession } from "mongoose";
import { City, Zone } from "../../modules/geography/models.js";
import { User } from "../../modules/users/user.js";
import { Staff } from "../../modules/staff/staff.js";
import { Post } from "../../modules/posts/post.js";
import { Report } from "../../modules/moderation/report.js";
import { moderationHistory } from "../../modules/audit/events.js";
import { tunisDay, minute } from "./common.js";
export async function readData(session: ClientSession) {
  return {
    cities: await City.find().session(session),
    zones: await Zone.find().session(session),
    users: await User.find().session(session),
    staff: await Staff.find().select("+passwordHash").session(session),
    posts: await Post.find().session(session),
    reports: await Report.find()
      .sort({ createdAt: 1, _id: 1 })
      .session(session),
    events: await moderationHistory(session),
    auditCount: await mongoose.connection
      .collection("auditEvents")
      .countDocuments({}, { session }),
  };
}
export type Data = Awaited<ReturnType<typeof readData>>;
function totals(values: string[]) {
  return Object.fromEntries(
    Array.from(new Set(values)).map((key) => [
      key,
      values.filter((v) => v === key).length,
    ]),
  );
}
export function summary(data: Data, violations: string[]) {
  const { cities, zones, users, posts, staff, reports, events, auditCount } =
    data;
  const closed = reports.filter((r) => r.closedAt);
  const duration = closed.reduce(
    (total, r) => total + Number(r.closedAt) - Number(r.createdAt),
    0,
  );
  return {
    counts: {
      cities: cities.length,
      zones: zones.length,
      users: users.length,
      posts: posts.length,
      staff: staff.length,
      reports: reports.length,
      auditEvents: auditCount,
    },
    cities: totals(
      reports.map(
        (r) => cities.find((c) => c._id.equals(r.cityId))?.name ?? "unknown",
      ),
    ),
    categories: totals(reports.map((r) => r.reason)),
    statuses: totals(reports.map((r) => r.status)),
    days: totals(reports.map((r) => tunisDay(r.createdAt))),
    actions: totals(events.map((e) => e.action)),
    meanMinutes: closed.length
      ? Number((duration / closed.length / minute).toFixed(2))
      : null,
    multiReportPosts: Object.values(
      totals(reports.map((r) => String(r.postId))),
    ).filter((n) => n > 1).length,
    violations,
  };
}
