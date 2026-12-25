import mongoose from "mongoose";
import { City } from "../geography/models.js";
import { Report } from "../moderation/report.js";
import { pipeline, type Group, type Closures } from "./queries.js";
import type { Filters } from "./validation.js";
import { summarize } from "./aggregation.js";
export async function statistics(input: Filters) {
  const session = await mongoose.startSession({ snapshot: true });
  try {
    const cities = await City.find(
      input.cityId ? { _id: input.cityId } : {},
      "_id",
    )
      .sort({ _id: 1 })
      .session(session)
      .lean();
    if (!cities.length) return summarize(input, [], [], []);
    const arrivals = await Report.aggregate<Group>(
      pipeline(input, "createdAt"),
    ).session(session);
    const closures = await Report.aggregate<Closures>(
      pipeline(input, "closedAt"),
    ).session(session);
    return summarize(
      input,
      cities.map((city) => String(city._id)),
      arrivals,
      closures,
    );
  } finally {
    await session.endSession();
  }
}
