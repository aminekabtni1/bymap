import mongoose, { Types, type ClientSession } from "mongoose";
import { AppError } from "../../errors.js";
import { appendEvent, readReceipt } from "../audit/events.js";
import type { Identity } from "../auth/service.js";
import { authorize } from "../auth/middleware.js";
import { decisionPermission } from "../auth/permissions.js";
import { review } from "./queries.js";
import { conflict } from "./policy.js";
import { applyEffects, versionConflict } from "./effects.js";
import type { Decision } from "./validation.js";

async function replay(
  actorId: Types.ObjectId,
  command: Decision,
  session?: ClientSession,
) {
  const event = await readReceipt(actorId, command.retryKey, session);
  if (!event) return;
  if (
    event.kind !== "moderation" ||
    !event.sourceReportId?.equals(command.reportId) ||
    event.action !== command.action ||
    event.reason !== command.reason ||
    event.canonical?.expectedVersion !== command.expectedVersion
  ) {
    throw new AppError(
      409,
      "IDEMPOTENCY_CONFLICT",
      "This key was used for another command",
    );
  }
  const receipt = event.receipt;
  if (
    !receipt?.decisionId ||
    !receipt.postId ||
    !receipt.action ||
    !receipt.closedAt ||
    !receipt.closedCount ||
    !receipt.postVersion
  )
    throw new Error("Incomplete receipt");
  return {
    status: 200,
    body: {
      decisionId: receipt.decisionId,
      postId: receipt.postId,
      action: receipt.action,
      closedAt: receipt.closedAt,
      closedCount: receipt.closedCount,
      postVersion: receipt.postVersion,
    },
  };
}

export async function decide(
  actor: Identity,
  requestId: string,
  command: Decision,
  now = () => new Date(),
) {
  const { action, expectedVersion, reportId, reason, retryKey } = command;
  await authorize(actor, decisionPermission(action), requestId, reportId);
  const actorId = new Types.ObjectId(actor.staffId);
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(
      async () => {
        const saved = await replay(actorId, command, session);
        if (saved) return saved;
        const data = await review(reportId, session);
        const incompatible = conflict(data, action);
        if (incompatible) throw incompatible;
        const { post, author, openReportCount } = data;
        if (post.version !== expectedVersion) throw versionConflict();
        const before = {
          postStatus: post.status,
          authorStatus: author.status,
          warningCount: author.warningCount,
          version: post.version,
          openReports: openReportCount,
        };
        const decisionId = new Types.ObjectId();
        const at = now();
        const closedCount = await applyEffects(
          data,
          command,
          decisionId,
          at,
          session,
        );
        const receipt = {
          decisionId,
          postId: new Types.ObjectId(post.id),
          action,
          closedCount,
          postVersion: post.version + 1,
          closedAt: at,
        };
        await appendEvent(
          {
            _id: decisionId,
            actorId,
            role: actor.role,
            kind: "moderation",
            action,
            targetId: receipt.postId,
            sourceReportId: new Types.ObjectId(reportId),
            authorId: new Types.ObjectId(author.id),
            reason,
            at,
            requestId,
            outcome: "success",
            before,
            after: {
              postStatus: action === "remove" ? "removed" : post.status,
              authorStatus: action === "suspend" ? "suspended" : author.status,
              warningCount: author.warningCount + Number(action === "warn"),
              version: receipt.postVersion,
              openReports: 0,
            },
            retryKey,
            canonical: { expectedVersion },
            receipt,
          },
          session,
        );
        return { status: 201, body: receipt };
      },
      {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
        timeoutMS: 10000,
      },
    );
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000) {
      const saved = await replay(actorId, command);
      if (saved) return saved;
    }
    throw error;
  } finally {
    await session.endSession();
  }
}
