import type { ClientSession, Types } from "mongoose";
import { AppError } from "../../errors.js";
import { City, Zone } from "../geography/models.js";
import { User } from "../users/user.js";
import { PlanItem } from "./models.js";
import { windowMs, capped } from "./scheduling.js";
import type { Command } from "./validation.js";

export async function recipients(
  { targetId, targetType }: Command["input"],
  campaignId: Types.ObjectId,
  candidateAt: Date,
  session: ClientSession,
) {
  const city = targetType === "city";
  const target = city
    ? await City.exists({ _id: targetId }).session(session)
    : await Zone.exists({ _id: targetId }).session(session);
  if (!target)
    throw new AppError(404, "TARGET_NOT_FOUND", "Location not found");
  const users = await User.find({
    status: "active",
    [city ? "cityId" : "zoneId"]: targetId,
  })
    .select("_id")
    .session(session)
    .lean();
  if (!users.length) return [];
  const time = candidateAt.getTime();
  const slots = await PlanItem.find({
    userId: { $in: users.map((u) => u._id) },
    outcome: "scheduled",
    scheduledAt: {
      $gt: new Date(time - windowMs),
      $lt: new Date(time + windowMs),
    },
  })
    .select("userId scheduledAt -_id")
    .session(session)
    .lean();
  const byUser = new Map<string, number[]>();
  for (const slot of slots) {
    const key = String(slot.userId),
      times = byUser.get(key) ?? [];
    if (slot.scheduledAt) times.push(slot.scheduledAt.getTime());
    byUser.set(key, times);
  }
  return users.map(({ _id: userId }) => {
    const blocked = capped(time, byUser.get(String(userId)) ?? []);
    return {
      campaignId,
      userId,
      outcome: blocked ? "capped" : "scheduled",
      scheduledAt: blocked ? null : candidateAt,
    };
  });
}
