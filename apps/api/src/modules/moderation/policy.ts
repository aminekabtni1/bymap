import mongoose from "mongoose";
import { AppError } from "../../errors.js";
import {
  moderationActions,
  type ModerationAction,
  type Role,
} from "../domain.js";
import { can, decisionPermission } from "../auth/permissions.js";
import { review, type Review } from "./queries.js";

export function conflict(
  { report, post, author }: Review,
  action: ModerationAction,
) {
  if (report.status === "closed")
    return new AppError(
      409,
      "REPORT_ALREADY_CLOSED",
      "This report is already closed",
    );
  if (post.status === "removed")
    return new AppError(
      409,
      "POST_ALREADY_REMOVED",
      "This post is already removed",
    );
  if ((action === "warn" || action === "suspend") && author.status !== "active")
    return new AppError(
      409,
      "AUTHOR_ALREADY_SUSPENDED",
      "This author is already suspended",
    );
}

export async function detail(id: string, role: Role) {
  const session = await mongoose.startSession({ snapshot: true });
  try {
    const data = await review(id, session);
    const allowedActions = moderationActions.filter(
      (action) =>
        can(role, decisionPermission(action)) && !conflict(data, action),
    );
    return { ...data, allowedActions };
  } finally {
    await session.endSession();
  }
}
