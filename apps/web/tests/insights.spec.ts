import { test } from "./browser";
import { expect, type Page } from "@playwright/test";
import { auditReady, statsReady, queueReady, settled } from "./ready";
import { navigate } from "./navigation";
import { gate, signIn, logout, inspect, useIsolatedApi } from "./harness";
import {
  aggregate,
  duration,
} from "../src/app/features/statistics/calculations";
import { shift, validate } from "../src/app/features/statistics/calendar";
const date = "2025-04-01T10:00:00Z";
useIsolatedApi(date);
test.use({ actionTimeout: 8000 });
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const click = (p: Page, name: string) => button(p, name).click();
const stats = (p: Page) => p.locator(".metrics strong");
const rows = (p: Page) => p.locator(".log tbody tr");
const kind = (p: Page, k: string) => p.getByLabel("Event type").selectOption(k);
async function start(p: Page, url = "/stats", role = "admin") {
  await p.clock.setFixedTime(new Date(date));
  await p.goto(url);
  await expect(p).toHaveURL(/login\?returnUrl/);
  await signIn(p, role);
  await expect(p.locator("h1")).toHaveText(
    url.startsWith("/stats")
      ? "Statistics"
      : url === "/audit"
        ? "Audit History"
        : "Moderation",
  );
}
async function shot(p: Page, name: string, selector?: string) {
  if (!process.env["REVIEW_SHOTS"]) return;
  await p.evaluate(() => document.fonts.ready.then(() => true));

  const options = {
    path: "../../local-context/screenshots/insights/" + name + ".png",
    style:
      "app-account span,app-account strong{color:transparent!important;background:#dfe2ea!important;border-radius:6px}",
  };
  if (selector) await p.locator(selector).screenshot(options);
  else
    await p.screenshot({ ...options, fullPage: name.includes("statistics") });
}
async function fit(p: Page) {
  await settled(p);
  await expect
    .poll(() =>
      p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
}
const sizes = [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [320, 740],
] as const;
test("weighted durations, sparse counts and calendar boundaries", () => {
  const data = aggregate(
    [0, 1, 3].map((handled, i) => ({
      cityId: "a",
      day: "2025-03-0" + (3 - i),
      received: i,
      handled,
      avgHandlingMs: i ? i * 10 : null,
    })),
    new Map(),
  );
  expect(data.cities[0]).toMatchObject({
    received: 3,
    handled: 4,
    avgHandlingMs: 17.5,
  });
  expect(data.days[2]).toMatchObject({ received: 0, handled: 0 });
  expect([null, 0, 45000, 750000, 5100000, 187200000].map(duration)).toEqual([
    "—",
    "0s",
    "45s",
    "12m 30s",
    "1h 25m",
    "2d 4h",
  ]);
  expect(shift("2024-02-29", 1)).toBe("2024-03-01");
  for (const from of ["", "2025-02-29", "2025-03-10", "2024-01-01"])
    expect(validate(from, "2025-03-01")).toBeTruthy();
});
test("real totals, custom interval, responsive charts and city reconciliation", async ({
  page: p,
}) => {
  await start(p);
  await statsReady(p, 30);
  await p.getByLabel("Start date").fill("2025-03-02");
  await p.getByLabel("End date").fill("2025-03-31");
  await click(p, "Apply");
  await expect(p).toHaveURL(/to=2025-04-01/);
  await expect(stats(p)).toHaveText(["150", "90", "34m 59s"]);
  const table = p.locator(".performance tbody tr");
  await expect(table).toHaveCount(5);
  for (const [name, a, b] of [
    ["Tunis", 35, 24],
    ["Sousse", 30, 13],
    ["Sfax", 30, 19],
    ["Mahdia", 27, 17],
    ["Sidi Bouzid", 28, 17],
  ] as const) {
    const row = table.filter({ hasText: name });
    await expect(row.locator("td").nth(1)).toHaveText(String(a));
    await expect(row.locator("td").nth(2)).toHaveText(String(b));
    await expect(p.locator(".group").filter({ hasText: name })).toHaveAttribute(
      "aria-label",
      name + ", " + a + " received, " + b + " handled",
    );
  }
  const daily = p.locator("app-trend tbody tr");
  await expect(daily).toHaveCount(30);
  for (const i of [2, 3])
    expect(
      (await daily.locator("td:nth-child(" + i + ")").allTextContents()).reduce(
        (a, b) => a + Number(b),
        0,
      ),
    ).toBe(i === 2 ? 150 : 90);
  expect(
    await p
      .locator(".bar")
      .evaluateAll((bars) => bars.every((b) => b.clientHeight === 16)),
  ).toBe(true);
  await shot(p, "desktop-statistics");
  await shot(p, "trend", ".trend");
  await shot(p, "city-chart", ".bars");
  await shot(p, "city-performance", ".performance");
  await shot(p, "custom", "form");
  const width = () => p.locator(".plot").evaluate((el) => el.clientWidth);
  const before = await width();
  await click(p, "Collapse sidebar");
  await expect.poll(width).toBeGreaterThan(before);
  await click(p, "Expand sidebar");
  await expect.poll(width).toBe(before);
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await fit(p);
    await expect(p.locator(".plot")).toBeVisible();
    if (width === 768 || width === 390)
      await shot(p, (width === 768 ? "tablet" : "mobile") + "-statistics");
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p
    .getByRole("combobox", { name: "City", exact: true })
    .selectOption({ label: "Sousse" });
  await expect(table).toHaveCount(1);
  await expect(stats(p).first()).toHaveText("30");
  await shot(p, "single-city");
  await p.goBack();
  await expect(table).toHaveCount(5);
  await p.goForward();
  await expect(table).toHaveCount(1);
  await p.getByLabel("Start date").fill("2024-01-01");
  await click(p, "Apply");
  await expect(p.getByRole("alert")).toContainText("90 days");
  await click(p, "Clear filters");
  await expect(table).toHaveCount(5);
  await click(p, "Last 7 days");
  await expect(daily).toHaveCount(7);
  await click(p, "Last 90 days");
  await expect(daily).toHaveCount(90);
  await p.getByLabel("Start date").fill("2025-04-01");
  await click(p, "Apply");
  await expect(stats(p)).toHaveText(["0", "0", "—"]);
  await shot(p, "empty");
});
test("administrator filters, cursor history, read-only keyboard drawer and responsive list", async ({
  page: p,
}) => {
  let reads = 0;
  p.on("request", (r) => {
    if (r.url().includes("/audit?") && r.url().includes("/api/")) reads++;
  });
  await start(p, "/audit");
  await auditReady(p);
  await shot(p, "audit");
  await Promise.all([
    p.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/audit" &&
        new URL(r.url()).searchParams.get("kind") === "access",
    ),
    kind(p, "access"),
  ]);
  await expect(rows(p).first()).toContainText(/access/i);
  await shot(p, "access");
  const count = reads;
  const first = rows(p).first().locator("button");
  await first.press("Enter");
  const panel = p.getByRole("dialog");
  await expect(panel).toContainText("No state changes");
  await expect(panel.locator("table")).toHaveCount(0);
  await expect(panel.getByText(/edit|delete/i)).toHaveCount(0);
  await shot(p, "access-detail");
  await p.keyboard.press("Escape");
  await expect(first).toBeFocused();
  expect(reads).toBe(count);
  await first.click();
  await click(p, "Filter by this actor");
  await expect(p).toHaveURL(/actorId=/);
  await click(p, "Clear filters");
  await expect(p).toHaveURL(/audit$/);
  await kind(p, "campaign");
  await expect(p.getByText("No matching events")).toBeVisible();
  await kind(p, "moderation");
  await auditReady(p);
  await shot(p, "moderation");
  await p
    .getByRole("combobox", { name: "Rows", exact: true })
    .selectOption({ label: "10" });
  await expect(rows(p)).toHaveCount(10);
  await click(p, "Next page");
  await expect(p.getByText("Page 2")).toBeVisible();
  await click(p, "Previous page");
  await expect(p.getByText("Page 1")).toBeVisible();
  await click(p, "Next page");
  await expect(p.getByText("Page 2")).toBeVisible();
  await click(p, "First page");
  await expect(p.getByText("Page 1")).toBeVisible();
  await expect(rows(p)).toHaveCount(10);
  await p.route(
    "**/audit?*cursor=*",
    (r) => r.fulfill({ status: 400, json: { code: "INVALID_CURSOR" } }),
    { times: 1 },
  );
  await click(p, "Next page");
  await expect(p.getByText(/link expired/)).toBeVisible();
  await click(p, "Retry from first page");
  await p
    .getByRole("combobox", { name: "Rows", exact: true })
    .selectOption({ label: "100" });
  await expect(rows(p)).toHaveCount(89);
  for (const [action, name] of [
    ["Warned author", "warning"],
    ["Suspended author", "suspension"],
  ] as const) {
    await rows(p).filter({ hasText: action }).first().locator("button").click();
    await expect(panel.locator("table")).toBeVisible();
    await shot(p, name);
    await p.keyboard.press("Escape");
  }
  await p
    .getByRole("combobox", { name: "Rows", exact: true })
    .selectOption({ label: "10" });
  await expect(rows(p)).toHaveCount(10);
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await fit(p);
    if (width === 390) await shot(p, "mobile-audit");
    await first.click();
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    if (width === 390) await shot(p, "mobile-detail");
    await p.keyboard.press("Escape");
  }
});
test("interview • one real removal, five closures, updated city and administrator evidence", async ({
  page: p,
}) => {
  async function showQuarter() {
    const [response] = await Promise.all([
      p.waitForResponse((r) => {
        const url = new URL(r.url());
        return (
          url.pathname === "/api/v1/stats" &&
          url.searchParams.get("from") === "2025-01-02" &&
          url.searchParams.get("to") === "2025-04-02"
        );
      }),
      click(p, "Last 90 days"),
    ]);
    expect(response.status()).toBe(200);
    await statsReady(p, 90);
  }
  await start(p, "/stats", "moderator");
  await showQuarter();
  await expect(stats(p).first()).toHaveText("150");
  await expect(stats(p).nth(1)).toHaveText("90");
  const city = p
    .locator(".performance tr")
    .filter({ hasText: "Sousse" })
    .locator("td")
    .nth(2);
  await expect(city).toHaveText("13");
  await expect(button(p, "Audit History")).toHaveCount(0);
  await shot(p, "moderator");
  await click(p, "Moderation");
  await p
    .getByRole("row")
    .filter({ hasText: "600000000000000000000091" })
    .getByRole("button", { name: "Review" })
    .click();
  await click(p, "Remove post");
  const reason = "Fraudulent payment request confirmed. طلب دفع مشبوه.";
  const field = p.getByLabel("Justification (required)");
  await expect(field).toBeFocused();
  await field.fill(reason);
  await expect(field).toHaveValue(reason);
  const [decision] = await Promise.all([
    p.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith("/reports/600000000000000000000091/decisions"),
    ),
    click(p, "Remove post and close 5 reports"),
  ]);
  expect(decision.status()).toBe(201);
  await expect(p.getByText("Post removed. 5 reports closed.")).toBeVisible();
  const state = await inspect(91);
  expect(state).toMatchObject({
    open: 55,
    audit: 1,
    post: "removed",
    version: 1,
  });
  for (let n = 92; n <= 95; n++)
    expect((await inspect(n)).decision).toBe(state.decision);
  await click(p, "Statistics");
  await showQuarter();
  await expect(stats(p).first()).toHaveText("150");
  await expect(stats(p).nth(1)).toHaveText("95");
  await expect(city).toHaveText("18");
  await navigate(p, "/reports", async () => {
    await p.evaluate(() => {
      history.pushState({}, "", "/audit");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  });
  await expect(
    p.getByRole("heading", { name: "Moderation", exact: true }),
  ).toBeVisible();
  await expect(button(p, "Refresh")).toBeEnabled();
  await expect(
    p.getByRole("button", { name: /Account.*Moderator/i }),
  ).toBeVisible();
  await logout(p);
  await navigate(p, "/reports", () => signIn(p, "admin"));
  await queueReady(p);
  await expect(
    p.getByRole("button", { name: /Account.*Administrator/i }),
  ).toBeVisible();
  await expect(
    p.getByRole("heading", { name: "Moderation", exact: true }),
  ).toBeVisible();
  await navigate(p, "/audit", () => click(p, "Audit History"));
  await expect(
    p.getByRole("heading", { name: "Audit History", exact: true }),
  ).toBeVisible();
  await auditReady(p);
  const [historyResponse] = await Promise.all([
    p.waitForResponse(
      (r) =>
        r.url().includes("/api/v1/audit?") &&
        new URL(r.url()).searchParams.get("kind") === "moderation",
    ),
    kind(p, "moderation"),
  ]);
  expect(historyResponse.status()).toBe(200);
  const latest = rows(p).first();
  await expect(latest).toContainText("Removed post");
  await expect(latest).toContainText("5000…000091");
  await latest
    .getByRole("button", { name: "View details · Removed post" })
    .click();
  const panel = p.getByRole("dialog");
  await expect(panel).toContainText("500000000000000000000091");
  await expect(panel.locator("[dir=auto]")).toHaveText(reason);
  for (const [key, a, b] of [
    ["Post status", "published", "removed"],
    ["Open reports", "5", "0"],
    ["Post version", "0", "1"],
  ] as const)
    await expect(
      panel.locator("tr").filter({ hasText: key }).locator("td"),
    ).toHaveText([key, a, "→ " + b]);
  await shot(p, "removal");
  await shot(p, "comparison", "app-comparison");
});
test("superseded requests, empty day, API failure and retry", async ({
  page: p,
}) => {
  await start(p);
  await statsReady(p, 30);
  const stale = gate(),
    completed = gate();
  await p.route(
    "**/stats?*",
    async (route) => {
      await stale.pending;
      try {
        await route.fulfill({ status: 503 });
      } finally {
        completed.release();
      }
    },
    { times: 1 },
  );
  const requested = p.waitForRequest("**/stats?*");
  await click(p, "Last 7 days");
  await requested;
  await click(p, "Last 90 days");
  await expect(p.locator("app-trend tbody tr")).toHaveCount(90);
  stale.release();
  await completed.pending;
  await expect(stats(p).first()).toHaveText("150");
  await p.route("**/stats?*", (r) => r.fulfill({ status: 503 }), { times: 1 });
  await click(p, "Last 7 days");
  await expect(p.getByRole("alert")).toContainText("temporarily");
  await expect(stats(p)).toHaveCount(0);
  await click(p, "Retry");
  await expect(p.locator("app-trend tbody tr")).toHaveCount(7);
  await p.getByLabel("Start date").fill("2025-03-31");
  await p.getByLabel("End date").fill("2025-03-31");
  await click(p, "Apply");
  await expect(p.locator("app-trend tbody tr")).toHaveCount(1);
});
test("unknown access actor, partial snapshots and safe text", async ({
  page: p,
}) => {
  const event = {
    id: "example",
    actorId: null,
    kind: "access",
    action: "login",
    outcome: "failure",
    at: date,
    before: {},
    after: {},
  };
  const reason = "<img src=x onerror=alert(1)> مرحبا";
  await p.route("**/audit?*", (r) =>
    r.fulfill({
      json: {
        items: [
          event,
          {
            ...event,
            id: "other",
            reason,
            action: "future_action",
            kind: "campaign",
            before: { audience: 0 },
            after: { scheduled: 1 },
          },
        ],
        nextCursor: null,
      },
    }),
  );
  await start(p, "/audit");
  await expect(rows(p).first()).toContainText("Anonymous");
  await rows(p).last().locator("button").click();
  const panel = p.getByRole("dialog");
  await expect(panel.locator("[dir=auto]")).toHaveText(reason);
  await expect(panel.locator("img")).toHaveCount(0);
  await expect(panel.locator("td")).toHaveText([
    "Audience",
    "0",
    "—",
    "Scheduled",
    "—",
    "1",
  ]);
});
test("audit denial preserves the session and expiry redirects", async ({
  page: p,
}) => {
  await p.route("**/audit?*", (r) => r.fulfill({ status: 403 }), { times: 1 });
  await start(p, "/audit");
  await expect(p.getByRole("alert")).toContainText("permission");
  await p.route("**/audit?*", (r) => r.fulfill({ status: 401 }), { times: 1 });
  await click(p, "Refresh");
  await expect(p).toHaveURL(/login$/);
});
