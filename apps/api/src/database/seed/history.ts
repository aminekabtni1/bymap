import type { AuditRecord } from "../../modules/audit/events.js";
import type { Post } from "../../modules/posts/post.js";
import type { Report } from "../../modules/moderation/report.js";
import type { User } from "../../modules/users/user.js";
import {
  moderationActions,
  type ModerationAction,
} from "../../modules/domain.js";
import { item, oid, minute } from "./common.js";
const reasons = {
  dismiss: "Le message concerne une entraide locale et respecte les règles.",
  warn: "Annonce répétée hors du fil prévu. Rappel des règles de publication.",
  remove: "Le contenu signalé enfreint les règles de publication du quartier.",
  suspend:
    "Abus confirmé après examen du contenu et des signalements. Compte suspendu.",
};
export function actionFor(i: number): ModerationAction {
  if (i === 0) return "remove";
  if (i === 2) return "dismiss";
  if (i <= 5) return "warn";
  if (i >= 85) return "suspend";
  return item(moderationActions, i % 3);
}
export function decide(
  i: number,
  post: InstanceType<typeof Post>,
  author: InstanceType<typeof User>,
  reports: InstanceType<typeof Report>[],
  delay: number,
) {
  const action = actionFor(i);
  const at = new Date(
    item(reports, reports.length - 1).createdAt.getTime() + delay * minute,
  );
  const _id = oid(7, i);
  const role = action === "suspend" || i % 3 === 0 ? "admin" : "moderator";
  const snapshot = (openReports: number) => ({
    postStatus: post.status,
    authorStatus: author.status,
    warningCount: author.warningCount,
    version: post.version,
    openReports,
  });
  const before = snapshot(reports.length);
  if (action === "remove") {
    post.status = "removed";
    post.removedAt = at;
  }
  if (action === "warn") author.warningCount++;
  if (action === "suspend") {
    author.status = "suspended";
    author.suspendedAt = at;
  }
  if (action === "warn" || action === "suspend") author.updatedAt = at;
  post.version++;
  post.updatedAt = at;
  for (const report of reports) {
    report.status = "closed";
    report.closedAt = at;
    report.updatedAt = at;
    report.decisionId = _id;
  }
  return {
    _id,
    at,
    kind: "moderation",
    role,
    actorId: oid(4, role === "admin" ? 0 : 1),
    action,
    authorId: author._id,
    targetId: post._id,
    sourceReportId: item(reports, 0)._id,
    reason: reasons[action],
    before,
    after: snapshot(0),
    outcome: "success",
    requestId: "fixture-" + _id.toString(),
    retryKey: "a0325700-8ec1-4a14-8021-" + String(i + 1).padStart(12, "0"),
    canonical: { expectedVersion: before.version },
    receipt: {
      decisionId: _id,
      postId: post._id,
      action,
      closedCount: reports.length,
      postVersion: post.version,
      closedAt: at,
    },
  } satisfies AuditRecord & { _id: typeof _id };
}
