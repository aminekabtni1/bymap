import { verifyPlans } from "../../modules/campaigns/integrity.js";
import mongoose, { type ClientSession } from "mongoose";
import { City, Zone } from "../../modules/geography/models.js";
import { User } from "../../modules/users/user.js";
import { Staff } from "../../modules/staff/staff.js";
import { Post } from "../../modules/posts/post.js";
import { Report } from "../../modules/moderation/report.js";
import { insertHistory } from "../../modules/audit/events.js";
import { readData } from "./inspect.js";
import { validate } from "./validation.js";
import { generate } from "./generate.js";
import { operators } from "./people.js";
import { referenceDate } from "./common.js";

export class SeedError extends Error {}
export function guard(uri: string, env: NodeJS.ProcessEnv) {
  if (
    !["development", "demo", "test"].includes(env.NODE_ENV ?? "development") ||
    env.SEED_ENABLED !== "true" ||
    !/^mongodb:\/\/(?:127\.0\.0\.1|localhost|mongo):27017\/bymap(?:\?.*)?$/.test(
      uri,
    )
  )
    throw new SeedError(
      "Seeding requires an enabled local development, demo or test environment and the bymap database.",
    );
}
function markers() {
  return mongoose.connection.collection<{ _id: string; end: number }>(
    "seedMetadata",
  );
}
const key = "bymap-v1";
async function inspect(session: ClientSession, end: number, initial: boolean) {
  const data = await readData(session);
  const result = validate(data, end, initial);
  await verifyPlans(session, data, result.violations);
  return result;
}
export function checkDatabase(initial = false) {
  return mongoose.connection.transaction(
    async (session) => {
      const marker = await markers().findOne({ _id: key }, { session });
      if (!marker) throw new SeedError("No completed seed. Run db:seed first.");
      return inspect(session, marker.end, initial);
    },
    { readConcern: { level: "snapshot" } },
  );
}

export async function seed(env: NodeJS.ProcessEnv) {
  const name = mongoose.connection.name;
  if (!name || !(name === "bymap" || /^bymap_test_[a-f0-9]{32}$/.test(name)))
    throw new SeedError("Unexpected database name.");
  guard(
    mongoose.connection
      .getClient()
      .options.hosts.map((host) => "mongodb://" + host.toString() + "/bymap")
      .join(","),
    env,
  );
  return mongoose.connection.transaction(
    async (session) => {
      const marker = await markers().findOne({ _id: key }, { session });
      if (marker) {
        const result = await inspect(session, marker.end, false);
        if (result.violations.length)
          throw new SeedError(
            "Existing seed is inconsistent. Run db:validate. No writes made.",
          );
        return "Already seeded. Existing records preserved.";
      }
      for (const collection of [
        "cities",
        "zones",
        "users",
        "posts",
        "reports",
        "staff",
        "auditEvents",
        "campaigns",
        "planItems",
        "seedMetadata",
      ]) {
        if (
          await mongoose.connection
            .collection(collection)
            .findOne({}, { session, projection: { _id: 1 } })
        )
          throw new SeedError(
            "Unmarked data in " + collection + ". Refusing to merge or reset.",
          );
      }
      const admin = env.SEED_ADMIN_PASSWORD;
      const moderator = env.SEED_MODERATOR_PASSWORD;
      if (
        !admin ||
        !moderator ||
        admin === moderator ||
        Math.min(admin.length, moderator.length) < 12
      )
        throw new SeedError(
          "Set distinct SEED_ADMIN_PASSWORD and SEED_MODERATOR_PASSWORD values of at least 12 characters.",
        );
      const end = referenceDate(env.SEED_REFERENCE_DATE);
      const data = generate(end);
      const staff = await operators(end, [admin, moderator]);
      await City.insertMany(data.cities, { session });
      await Zone.insertMany(data.zones, { session });
      await User.insertMany(data.users, { session });
      await Staff.insertMany(staff, { session });
      await Post.insertMany(data.posts, { session });
      await Report.insertMany(data.reports, { session });
      await insertHistory(data.auditEvents, session);
      const result = await inspect(session, end, true);
      if (result.violations.length)
        throw new SeedError(
          "Invalid seed: " + result.violations.slice(0, 5).join(", "),
        );
      await markers().insertOne({ _id: key, end }, { session });
      return "Seed committed. Initial fixture validation passed.";
    },
    { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } },
  );
}
