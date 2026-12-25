import { Types, type ClientSession } from "mongoose";
import { City, Zone } from "../geography/models.js";
import { User } from "../users/user.js";
import { Post } from "../posts/post.js";
import { Report } from "./report.js";
import { AppError } from "../../errors.js";
import type { Filters } from "./validation.js";
import type { Cursor } from "./cursor.js";

export async function geography() {
  const sort = { name: 1, _id: 1 } as const;
  const [cities, zones] = await Promise.all([
    City.find().select("name").sort(sort).lean(),
    Zone.find().select("name cityId").sort(sort).lean(),
  ]);
  return {
    cities: cities.map((c) => ({ id: String(c._id), name: c.name })),
    zones: zones.map((z) => ({
      id: String(z._id),
      name: z.name,
      cityId: String(z.cityId),
    })),
  };
}
const fields = "postId cityId status reason createdAt closedAt";
function reportView(
  row: Pick<
    InstanceType<typeof Report>,
    "_id" | "postId" | "cityId" | "status" | "reason" | "createdAt" | "closedAt"
  >,
) {
  return {
    id: String(row._id),
    postId: String(row.postId),
    cityId: String(row.cityId),
    status: row.status,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
  };
}
export async function queue(filters: Filters, cursor: Cursor) {
  const { limit, status, cityId, reason } = filters;
  const last = cursor.decode(filters);
  const rows = await Report.find({
    ...(status === "all" ? {} : { status }),
    ...(cityId ? { cityId } : {}),
    ...(reason ? { reason } : {}),
    ...(last
      ? {
          $or: [
            { createdAt: { $gt: new Date(last.createdAt) } },
            {
              createdAt: new Date(last.createdAt),
              _id: { $gt: new Types.ObjectId(last.id) },
            },
          ],
        }
      : {}),
  })
    .select(fields)
    .sort({ createdAt: 1, _id: 1 })
    .limit(limit + 1)
    .lean();
  const items = rows.slice(0, limit).map(reportView);
  const tail = items.at(-1);
  return {
    items,
    nextCursor:
      rows.length > limit && tail ? cursor.encode(tail, filters) : null,
  };
}

export async function review(id: string, session: ClientSession) {
  const row = await Report.findById(id).select(fields).session(session).lean();
  if (!row) throw new AppError(404, "REPORT_NOT_FOUND", "Report not found");
  const post = await Post.findById(row.postId)
    .select("text status version authorId zoneId")
    .session(session)
    .lean();
  if (!post) throw new Error("Missing post");
  const author = await User.findById(post.authorId)
    .select("alias status warningCount")
    .session(session)
    .lean();
  if (!author) throw new Error("Missing author");
  const openReportCount = await Report.countDocuments({
    postId: post._id,
    status: "open",
  }).session(session);
  return {
    report: reportView(row),
    post: {
      id: String(post._id),
      text: post.text,
      status: post.status,
      version: post.version,
      authorId: String(post.authorId),
      zoneId: String(post.zoneId),
    },
    author: {
      id: String(author._id),
      alias: author.alias,
      status: author.status,
      warningCount: author.warningCount,
    },
    openReportCount,
  };
}
export type Review = Awaited<ReturnType<typeof review>>;
