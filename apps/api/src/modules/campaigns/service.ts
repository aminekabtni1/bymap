import mongoose, { Types, type ClientSession } from "mongoose";
import { AppError } from "../../errors.js";
import { appendEvent, readReceipt } from "../audit/events.js";
import type { Identity } from "../auth/service.js";
import { Campaign, PlanItem, Planner, plannerId } from "./models.js";
import type { Command } from "./validation.js";
import { adjusted } from "./scheduling.js";
import { recipients } from "./audience.js";
async function replay(
  actorId: Types.ObjectId,
  { input, retryKey }: Command,
  session?: ClientSession,
) {
  const event = await readReceipt(actorId, retryKey, session);
  if (!event) return;
  const original = event.canonical;
  if (
    event.kind !== "campaign" ||
    original?.title !== input.title ||
    original.targetType !== input.targetType ||
    !original.targetId?.equals(input.targetId) ||
    original.requestedAt?.getTime() !== input.requestedAt.getTime()
  )
    throw new AppError(
      409,
      "IDEMPOTENCY_CONFLICT",
      "This key was used for another command",
    );
  if (!event.receipt?.campaignId) throw Error("Incomplete campaign receipt");
  return { status: 200, body: event.receipt };
}
export async function simulate(
  actor: Pick<Identity, "staffId" | "role">,
  requestId: string,
  command: Command,
  now = () => new Date(),
) {
  const actorId = new Types.ObjectId(actor.staffId),
    { input, retryKey } = command;
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(
      async () => {
        const saved = await replay(actorId, command, session);
        if (saved) return saved;
        const at = now();
        if (input.requestedAt <= at)
          throw new AppError(400, "PAST_TIME", "Choose a future time");
        const guard = await Planner.updateOne(
          { _id: plannerId },
          { $inc: { revision: 1 } },
          { session },
        );
        if (!guard.modifiedCount) throw Error("Planner not initialized");
        const campaignId = new Types.ObjectId(),
          candidateAt = adjusted(input.requestedAt);
        const items = await recipients(input, campaignId, candidateAt, session);
        const audience = items.length,
          scheduled = items.filter((i) => i.outcome === "scheduled").length;
        const totals = { audience, scheduled, capped: audience - scheduled };
        const fields = {
          ...input,
          candidateAt,
          ...totals,
          simulationOnly: true,
        };
        await new Campaign({
          _id: campaignId,
          ...fields,
          createdBy: actorId,
        }).save({ session });
        if (items.length)
          await PlanItem.insertMany(items, { session, ordered: true });
        const receipt = { campaignId, ...fields };
        await appendEvent(
          {
            actorId,
            role: actor.role,
            requestId,
            at,
            kind: "campaign",
            action: "simulate",
            targetId: campaignId,
            outcome: "success",
            before: {
              planState: "absent",
              audience: 0,
              scheduled: 0,
              capped: 0,
            },
            after: { planState: "planned", ...totals },
            canonical: input,
            retryKey,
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
