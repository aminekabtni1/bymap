import {
  Campaign,
  PlanItem,
  Planner,
  plannerId,
} from "../modules/campaigns/models.js";
import { City, Zone } from "../modules/geography/models.js";
import { User } from "../modules/users/user.js";
import { Staff } from "../modules/staff/staff.js";
import { Post } from "../modules/posts/post.js";
import { Report } from "../modules/moderation/report.js";
import { initializeAudit } from "../modules/audit/events.js";

export async function ensureIndexes() {
  for (const model of [
    City,
    Zone,
    User,
    Staff,
    Post,
    Report,
    Campaign,
    PlanItem,
    Planner,
  ]) {
    await model.createCollection();
    await model.createIndexes();
  }
  await initializeAudit();
  await Planner.updateOne(
    { _id: plannerId },
    { $setOnInsert: { revision: 0 } },
    { upsert: true },
  );
}
