import { type ClientSession, type Types } from "mongoose";
import { AppError } from "../../errors.js";
import { Post } from "../posts/post.js";
import { User } from "../users/user.js";
import { Report } from "./report.js";
import type { Review } from "./queries.js";
import type { Decision } from "./validation.js";

export function versionConflict() {
  return new AppError(
    409,
    "POST_VERSION_CONFLICT",
    "Post version changed. Reload the report",
  );
}

export async function applyEffects(
  data: Review,
  command: Decision,
  decisionId: Types.ObjectId,
  at: Date,
  session: ClientSession,
) {
  const { post, author, openReportCount } = data;
  const { action, expectedVersion } = command;
  const options = { session, timestamps: false, runValidators: true };
  const postResult = await Post.updateOne(
    { _id: post.id, version: expectedVersion, status: "published" },
    {
      $inc: { version: 1 },
      $set: {
        updatedAt: at,
        ...(action === "remove" ? { status: "removed", removedAt: at } : {}),
      },
    },
    options,
  );
  if (postResult.modifiedCount !== 1) throw versionConflict();
  if (action === "warn" || action === "suspend") {
    const change =
      action === "warn"
        ? { $inc: { warningCount: 1 }, $set: { updatedAt: at } }
        : { $set: { status: "suspended", suspendedAt: at, updatedAt: at } };
    const result = await User.updateOne(
      { _id: author.id, status: "active" },
      change,
      options,
    );
    if (result.modifiedCount !== 1)
      throw new AppError(
        409,
        "AUTHOR_ALREADY_SUSPENDED",
        "Author is no longer active",
      );
  }
  const closed = await Report.updateMany(
    { postId: post.id, status: "open" },
    { $set: { status: "closed", closedAt: at, updatedAt: at, decisionId } },
    options,
  );
  if (!openReportCount || closed.modifiedCount !== openReportCount)
    throw new AppError(
      409,
      "REPORT_ALREADY_CLOSED",
      "The open report group changed",
    );
  return closed.modifiedCount;
}
