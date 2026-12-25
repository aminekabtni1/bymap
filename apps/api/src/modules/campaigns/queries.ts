import { AppError } from "../../errors.js";
import { Campaign, PlanItem } from "./models.js";
import type { filters, planCursor } from "./validation.js";
export async function planPage(
  f: ReturnType<typeof filters>,
  cursor: ReturnType<typeof planCursor>,
) {
  const { campaignId, limit } = f,
    last = cursor.decode(f);
  const plan = await Campaign.findById(campaignId)
    .select(
      "title targetType targetId requestedAt candidateAt audience scheduled capped simulationOnly -_id",
    )
    .lean();
  if (!plan) throw new AppError(404, "PLAN_NOT_FOUND", "Simulation not found");
  const items = await PlanItem.find({
    campaignId,
    ...(last ? { userId: { $gt: last } } : {}),
  })
    .select("userId outcome scheduledAt -_id")
    .sort({ userId: 1 })
    .limit(limit + 1)
    .lean();
  const tail = items[limit - 1];
  return {
    plan: { campaignId, ...plan },
    items: items.slice(0, limit),
    nextCursor:
      items.length > limit && tail
        ? cursor.encode(String(tail.userId), f)
        : null,
  };
}
