import { Post } from "../../modules/posts/post.js";
import { Report } from "../../modules/moderation/report.js";
import { reportReasons, type ReportReason } from "../../modules/domain.js";
import { people } from "./people.js";
import { message } from "./content.js";
import { day, minute, item, oid, randomSource, timestamps } from "./common.js";
import { decide, actionFor } from "./history.js";

export const scenarios = {
  A: [90, 5],
  B: [95, 1],
  C: [96, 1],
  D: [97, 1],
  E: [0, 2],
  F: [98, 2],
  G: [100, 1],
  H: [2, 1],
} as const;
const pinned = new Map<number, ReportReason>([
  [0, "spam"],
  [1, "spam"],
  [2, "other"],
  [3, "spam"],
  [4, "spam"],
  [5, "spam"],
  [95, "other"],
  [96, "spam"],
  [97, "hateful_content"],
  [98, "scam"],
  [99, "scam"],
  [100, "other"],
]);
for (let i = 90; i < 95; i++) pinned.set(i, "scam");
function schedule(end: number, random: (n: number) => number) {
  const quota = { spam: 60, scam: 45, hateful_content: 15, other: 30 };
  for (const reason of pinned.values()) quota[reason]--;
  const pool = reportReasons.flatMap((reason) =>
    Array.from({ length: quota[reason] }, () => reason),
  );
  const times: number[] = [];
  for (let d = 0; d < 30; d++) {
    const volume = item(
      [
        3, 6, 5, 7, 4, 5, 6, 3, 7, 4, 5, 5, 3, 7, 6, 4, 3, 7, 7, 5, 3, 6, 4, 5,
        4, 7, 6, 3, 5, 5,
      ],
      d,
    );
    const start = end - (30 - d) * day;
    for (let j = 0; j < volume; j++)
      times.push(
        start + (480 + Math.floor((j * 840) / volume) + random(50)) * minute,
      );
  }
  times[2] = end - 29 * day - 80 * minute;
  for (const [first, count] of Object.values(scenarios)) {
    for (let j = 1; j < count; j++)
      times[first + j] = item(times, first) + j * 9 * minute;
  }
  return times.map((time, i) => ({
    time,
    reason: pinned.get(i) ?? item(pool.splice(random(pool.length), 1), 0),
  }));
}
function authorIndex(i: number, random: (n: number) => number) {
  if (i === 3 || i === 96) return 0;
  if (i === 4 || i === 5 || i === 97) return 12;
  if (i >= 85 && i < 90) return i + 10;
  if (i === 90) return 6;
  if (i === 95) return 9;
  if (i === 98) return 16;
  if (i === 100) return 15;
  let n = random(95);
  while (n === 0 || n === 12) n = random(95);
  return n;
}
export function generate(end: number) {
  const random = randomSource();
  const base = people(end);
  const slots = schedule(end, random);
  const reports: InstanceType<typeof Report>[] = [];
  const posts: InstanceType<typeof Post>[] = [];
  const auditEvents: ReturnType<typeof decide>[] = [];
  const groups = new Map<number, number>(Object.values(scenarios));
  for (let i = 0; posts.length < 500;) {
    const size = groups.get(i) ?? 1;
    const author = item(base.users, authorIndex(i, random));
    const zone = base.zones.find((z) => z._id.equals(author.zoneId));
    if (!zone) throw new Error("Missing zone");
    const slot = slots[i];
    const created = slot
      ? slot.time - (15 + random(2800)) * minute
      : end - (1 + random(42 * 1440)) * minute;
    const benign =
      i < 90 ? actionFor(i) === "dismiss" : slot?.reason === "other";
    const flag =
      !slot || benign
        ? -1
        : slot.reason === "other"
          ? 0
          : reportReasons.indexOf(slot.reason);
    const post = new Post({
      _id: oid(5, i),
      authorId: author._id,
      cityId: author.cityId,
      zoneId: author.zoneId,
      text: message(posts.length, zone.name, flag, random),
      ...timestamps(created),
    });
    posts.push(post);
    if (slot) {
      const available = base.users.filter(
        (u) => !u._id.equals(author._id) && u.status === "active",
      );
      const group = slots.slice(i, i + size).map(({ time, reason }, j) => {
        const local = available.filter((u) => u.cityId.equals(author.cityId));
        const reporter = local.length
          ? item(local, random(local.length))
          : item(available, random(available.length));
        available.splice(available.indexOf(reporter), 1);
        return new Report({
          _id: oid(6, i + j),
          postId: post._id,
          reporterId: reporter._id,
          cityId: post.cityId,
          reason,
          ...timestamps(time),
        });
      });
      reports.push(...group);
      if (i < 90)
        auditEvents.push(
          decide(i, post, author, group, i === 2 ? 125 : 10 + random(51)),
        );
    }
    i += size;
  }
  return { ...base, posts, reports, auditEvents };
}
