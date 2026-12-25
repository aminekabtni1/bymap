import type { Types } from "mongoose";
import type { AuditRecord } from "./events.js";
import type { EventKind } from "../domain.js";

type PublicRecord = Pick<
  AuditRecord,
  | "at"
  | "actorId"
  | "role"
  | "kind"
  | "action"
  | "targetId"
  | "sourceReportId"
  | "authorId"
  | "reason"
  | "outcome"
  | "requestId"
  | "before"
  | "after"
> & { _id: Types.ObjectId };

function publicSnapshot(kind: EventKind, state: AuditRecord["before"]) {
  switch (kind) {
    case "access":
      return {};
    case "moderation":
      return {
        postStatus: state.postStatus,
        authorStatus: state.authorStatus,
        warningCount: state.warningCount,
        openReports: state.openReports,
        version: state.version,
      };
    case "campaign":
      return {
        planState: state.planState,
        audience: state.audience,
        scheduled: state.scheduled,
        capped: state.capped,
      };
  }
}

export function publicEvent(row: PublicRecord) {
  return {
    id: String(row._id),
    at: row.at.toISOString(),
    actorId: row.actorId ? String(row.actorId) : null,
    ...(row.role ? { role: row.role } : {}),
    kind: row.kind,
    action: row.action,
    ...(row.targetId ? { targetId: String(row.targetId) } : {}),
    ...(row.kind === "moderation"
      ? {
          sourceReportId: row.sourceReportId?.toString(),
          authorId: row.authorId?.toString(),
          reason: row.reason,
        }
      : {}),
    outcome: row.outcome,
    requestId: row.requestId,
    before: publicSnapshot(row.kind, row.before),
    after: publicSnapshot(row.kind, row.after),
  };
}
