import { Types, type PipelineStage } from "mongoose";
import { timezone } from "./dates.js";
import type { Filters } from "./validation.js";
export type Group = {
  _id: { day: string; cityId: Types.ObjectId };
  count: number;
};
export type Closures = Group & { duration: number };
export function pipeline(
  { start, end, cityId }: Filters,
  field: "createdAt" | "closedAt",
): PipelineStage[] {
  const handled = field === "closedAt";
  return [
    {
      $match: {
        ...(cityId ? { cityId: new Types.ObjectId(cityId) } : {}),
        ...(handled ? { status: "closed" } : {}),
        [field]: {
          $gte: start,
          $lt: end,
          ...(handled ? { $type: "date" } : {}),
        },
      },
    },
    {
      $group: {
        _id: {
          cityId: "$cityId",
          day: {
            $dateToString: { format: "%Y-%m-%d", date: "$" + field, timezone },
          },
        },
        count: { $sum: 1 },
        ...(handled
          ? { duration: { $sum: { $subtract: ["$closedAt", "$createdAt"] } } }
          : {}),
      },
    },
  ];
}
