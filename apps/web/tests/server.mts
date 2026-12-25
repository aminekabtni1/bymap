import { apiRoutes } from "../../api/src/routes.js";
import { City } from "../../api/src/modules/geography/models.js";
import { checkDatabase } from "../../api/src/database/seed/seed.js";
import { events, reportId } from "../../api/test/moderation/fixture.js";
import { Report } from "../../api/src/modules/moderation/report.js";
import { Post } from "../../api/src/modules/posts/post.js";
import { User } from "../../api/src/modules/users/user.js";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { pino } from "pino";
import { fixture } from "../../api/test/moderation/fixture.js";
import { createApp } from "../../api/src/app.js";
import { authConfig } from "../../api/src/config.js";
import { Staff } from "../../api/src/modules/staff/staff.js";
import { hashPassword } from "../../api/src/modules/staff/password.js";

// Reuse the existing guarded, disposable replica-set fixture. Never read demo passwords.
const fixed = process.env.FIXED_TEST_TIME;
const isolated = await fixture();
try {
  if (process.env.TEST_EMPTY_CITY === "true")
    await City.create({ name: "Empty district", slug: "empty-district" });
  const settings = authConfig.parse({
    JWT_SIGNING_SECRET: randomBytes(32).toString("hex"),
    LOGIN_ACCOUNT_LIMIT: 60,
    LOGIN_IP_LIMIT: 100,
  });
  const router = await apiRoutes(
    settings,
    fixed ? () => new Date(fixed) : undefined,
  );

  const password = " " + randomUUID() + " ";
  await Staff.updateMany(
    {},
    { $set: { passwordHash: await hashPassword(password) } },
  );
  const server = createApp(
    "http://localhost:4313",
    pino({ enabled: false }),
    async () => true,
    router,
  ).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string" || !process.send)
    throw Error("Expected isolated TCP server");
  process.on("message", async (n: number) => {
    const report = await Report.findById(reportId(n)).orFail();
    const post = await Post.findById(report.postId).orFail();
    const author = await User.findById(post.authorId).orFail();
    const audit = await events().countDocuments({
      kind: "moderation",
      targetId: post._id,
    });
    const { violations, statuses } = await checkDatabase();
    process.send?.({
      violations,
      open: statuses.open,
      audit,
      post: post.status,
      version: post.version,
      text: post.text,
      alias: author.alias,
      warnings: author.warningCount,
      author: author.status,
      status: report.status,
      decision: String(report.decisionId),
    });
  });
  if (process.connected) process.send({ port: address.port, password });
  if (process.connected) await once(process, "disconnect");
  const closed = once(server, "close");
  server.close();
  server.closeAllConnections();
  await closed;
} finally {
  await isolated.cleanup();
}
