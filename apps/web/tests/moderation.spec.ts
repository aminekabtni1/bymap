import { queueReady, settled } from "./ready";
import { gate } from "./harness";
import { test } from "./browser";
import { expect, type Page } from "@playwright/test";
import {
  attach,
  signIn,
  inspect,
  isolatedUrl,
  useIsolatedApi,
} from "./harness";

useIsolatedApi();
const id = (n: number) => "6" + String(n).padStart(23, "0");
const review = (p: Page, n: number) => p.locator("#review-" + id(n));
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const select = (p: Page, name: string, value: string) =>
  p.getByRole("combobox", { name, exact: true }).selectOption(value);
const field = (p: Page) => p.locator("#justification");
const submit = (p: Page) => p.locator("app-review button[type=submit]");
const reason = "The post requests an advance payment for a prize.";
async function login(p: Page, role = "moderator") {
  await p.goto("/login");
  await signIn(p, role);
  await queueReady(p);
}
async function shot(page: Page, name: string) {
  if (!process.env["REVIEW_SHOTS"]) return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "../../local-context/screenshots/moderation/" + name + ".png",
    style:
      "app-account span, app-account strong {color:transparent!important;background:#dfe2ea!important;border-radius:6px}",
  });
}
async function choose(p: Page, n: number, action: string) {
  await review(p, n).click();
  await btn(p, action).click();
  await expect(field(p)).toBeFocused();
}
test("filters, URL history, pagination and invalid cursor recovery", async ({
  page: p,
}) => {
  await login(p);
  await expect(p.locator("tbody tr")).toHaveCount(25);
  await expect(p.locator("tbody code").first()).toHaveText(id(91));
  await shot(p, "desktop");
  await select(p, "Rows", "10");
  await expect(p.locator("tbody tr")).toHaveCount(10);
  await btn(p, "Next page").click();
  await expect(review(p, 101)).toBeVisible();
  await btn(p, "Previous page").click();
  await expect(review(p, 91)).toBeVisible();
  await btn(p, "Next page").click();
  await expect(review(p, 101)).toBeVisible();
  await btn(p, "First page").click();
  await expect(review(p, 91)).toBeVisible();
  await p.route(
    "**/reports?*cursor=*",
    (route) => route.fulfill({ status: 400, json: { code: "INVALID_CURSOR" } }),
    { times: 1 },
  );
  await btn(p, "Next page").click();
  await expect(p.getByText(/page link expired/)).toBeVisible();
  await select(p, "City", "Sousse");
  await expect(p).toHaveURL(/cityId=/);
  await select(p, "Reason", "scam");
  await expect(p.locator("tbody tr")).toHaveCount(7);
  await expect(p).toHaveURL(/reason=scam.*cityId=/);
  await shot(p, "filters");
  await select(p, "Status", "closed");
  await expect(p).toHaveURL(/status=closed/);
  await p.goBack();
  await expect(p.locator("tbody tr")).toHaveCount(7);
  await btn(p, "Clear filters").click();
  await expect(p).toHaveURL(/reports$/);
  await select(p, "Rows", "100");
  await expect(p.locator("tbody tr")).toHaveCount(60);
  await expect(btn(p, "Next page")).toBeDisabled();
  await select(p, "Status", "all");
  await expect(p.locator("tbody tr")).toHaveCount(100);
  await select(p, "Status", "closed");
  await expect(p.locator("tbody tr")).toHaveCount(90);
  await review(p, 1).click();
  await expect(p.locator("app-review")).toContainText("Removed");
  await expect(p.locator(".choices")).toHaveCount(0);
  await shot(p, "closed");
});
test("selection, keyboard, validation, draft isolation and responsive detail", async ({
  page: p,
}) => {
  test.setTimeout(60000);
  await login(p);
  await review(p, 91).press("Enter");
  await expect(p.locator("tr.selected code")).toHaveText(id(91));
  await expect(field(p)).toHaveCount(0);
  await expect(btn(p, "Suspend author")).toHaveCount(0);
  await expect(p.locator("app-review")).toContainText("5 open reports");
  await shot(p, "detail");
  await btn(p, "Warn author").focus();
  await shot(p, "moderator");
  await btn(p, "Warn author").click();
  await expect(field(p)).toBeFocused();
  await field(p).fill("   ");
  await expect(submit(p)).toBeDisabled();
  await field(p).fill("x".repeat(501));
  await expect(submit(p)).toBeDisabled();
  await expect(p.getByText("501 / 500")).toBeVisible();
  await field(p).fill("Review this repeated promotion.");
  await field(p).press("Enter");
  await expect(submit(p)).toBeEnabled();
  await shot(p, "justification");
  await review(p, 96).click();
  await expect(p.locator("app-review")).toContainText("#000096");
  await btn(p, "Dismiss report").click();
  await expect(field(p)).toBeEmpty();
  await p.keyboard.press("Escape");
  await expect(review(p, 96)).toBeFocused();
  await review(p, 97).click();
  await expect(p.locator("app-review")).toContainText("1 warning");
  await expect(p.locator("app-review section p")).toHaveCSS("direction", "rtl");
  await shot(p, "arabic");
  await btn(p, "Close details").click();
  for (const [width, height, name] of [
    [1920, 1080, "wide"],
    [1366, 768, "laptop"],
    [1024, 768, "compact"],
    [768, 1024, "tablet"],
    [320, 740, "narrow"],
    [390, 844, "mobile"],
  ] as const) {
    await p.setViewportSize({ width, height });
    await settled(p);
    await p.evaluate(() => window.scrollTo(0, 0));
    await shot(p, name);
    await review(p, 91).click();
    await expect(p.locator("app-review")).toContainText("5 open reports");
    await shot(p, name + "-detail");
    await btn(p, "Remove post").click();
    await expect(field(p)).toBeFocused();
    await field(p).fill(reason);
    await shot(p, name + "-form");
    await p.keyboard.press("Escape");
    await expect(review(p, 91)).toBeFocused();
  }
});
test("A: three clicks close five and preserve historical and unrelated records", async ({
  page: p,
}) => {
  await login(p);
  const original = await inspect(91),
    old = await inspect(1);
  expect(original.open).toBe(60);
  await p.evaluate(() => {
    let clicks = 0;
    document.addEventListener(
      "click",
      () => (document.body.dataset["clicks"] = String(++clicks)),
    );
  });
  await review(p, 91).click();
  await expect(p.locator("app-review section p")).toHaveText(original.text);
  await expect(p.locator(".author b")).toHaveText(original.alias);
  await btn(p, "Remove post").click();
  await expect(field(p)).toBeFocused();
  await p.keyboard.insertText(" " + reason + " ");
  await expect(p.locator("#impact")).toContainText(
    "Remove the post and close 5 reports",
  );
  await shot(p, "five-removal");
  const pending = p.waitForResponse((r) => r.url().endsWith("/decisions"));
  await submit(p).click();
  const response = await pending;
  expect(response.status()).toBe(201);
  expect(response.request().postDataJSON()).toEqual({
    action: "remove",
    expectedVersion: original.version,
    reason,
  });
  await expect(p.getByText("Post removed. 5 reports closed.")).toBeVisible();
  await expect(p.locator("body")).toHaveAttribute("data-clicks", "3");
  await expect(review(p, 96)).toBeFocused();
  for (let n = 91; n <= 95; n++) await expect(review(p, n)).toHaveCount(0);
  await expect(review(p, 101)).toBeVisible();
  await shot(p, "success");
  expect(await inspect(91)).toMatchObject({
    open: 55,
    post: "removed",
    audit: 1,
    status: "closed",
  });
  expect((await inspect(1)).decision).toBe(old.decision);
  expect((await inspect(101)).status).toBe("open");
});
test("B: mobile dismissal keeps the post", async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await login(p);
  await p.evaluate(() => {
    let count = 0;
    document.addEventListener(
      "click",
      () => (document.body.dataset["count"] = String(++count)),
    );
  });
  await choose(p, 96, "Dismiss report");
  await p.keyboard.insertText("Legitimate local bookshop offer.");
  await submit(p).click();
  await expect(p.getByText("Report dismissed. 1 report closed.")).toBeVisible();
  await expect(p.locator("body")).toHaveAttribute("data-count", "3");
  expect(await inspect(96)).toMatchObject({
    status: "closed",
    post: "published",
    audit: 1,
  });
});
test("C: lost response and explicit replay warn exactly once", async ({
  page: p,
}) => {
  await login(p);
  const before = await inspect(97);
  const commands: string[] = [];
  const statuses: number[] = [];
  await p.route("**/decisions", async (route) => {
    const req = route.request();
    commands.push(
      req.headers()["idempotency-key"] + JSON.stringify(req.postDataJSON()),
    );
    const result = await route.fetch({ url: isolatedUrl(req.url()) });
    statuses.push(result.status());
    if (commands.length === 1) await route.abort();
    else await route.fulfill({ response: result });
  });
  await choose(p, 97, "Warn author");
  await field(p).fill("Repeated promotional messages.");
  await submit(p).click();
  await expect(field(p)).toHaveAttribute("readonly", "");
  await expect(btn(p, "Remove post")).toBeDisabled();
  await btn(p, "Retry original decision").click();
  await expect(p.getByText("Author warned. 1 report closed.")).toBeVisible();
  expect(statuses).toEqual([201, 200]);
  expect(commands[0]).toBe(commands[1]);
  expect(await inspect(97)).toMatchObject({
    warnings: before.warnings + 1,
    audit: 1,
  });
});
test("D: only the administrator can suspend", async ({ page: p }) => {
  await login(p);
  await review(p, 98).click();
  await expect(p.locator("app-review")).toContainText("2 warnings");
  await expect(btn(p, "Suspend author")).toHaveCount(0);
  await p.reload();
  await signIn(p, "admin");
  await review(p, 98).click();
  await expect(btn(p, "Suspend author")).toBeVisible();
  await shot(p, "administrator");
  await btn(p, "Suspend author").click();
  await field(p).fill("Repeated targeted harassment.");
  await submit(p).click();
  await expect(p.getByText("Author suspended. 1 report closed.")).toBeVisible();
  expect(await inspect(98)).toMatchObject({ author: "suspended", audit: 1 });
});
test("F: two contexts resolve competing decisions once", async ({
  page: p,
  browser,
}) => {
  const other = await browser.newPage({
    locale: "en-US",
    timezoneId: "UTC",
    deviceScaleFactor: 1,
    baseURL: "http://localhost:4313",
    viewport: { width: 1440, height: 900 },
  });
  try {
    await attach(other);
    await Promise.all([login(p), login(other)]);
    await choose(p, 99, "Remove post");
    await choose(other, 100, "Warn author");
    await field(p).fill(reason);
    await field(other).fill("Draft from the second reviewer.");
    await submit(p).click();
    await expect(p.getByText("Post removed. 2 reports closed.")).toBeVisible();
    const result = other.waitForResponse((r) => r.url().endsWith("/decisions"));
    await submit(other).click();
    expect((await result).status()).toBe(409);
    await expect(other.getByText(/another moderator/)).toBeVisible();
    await expect(other.locator("app-review")).toContainText("Removed");
    await expect(other.locator(".choices")).toHaveCount(0);
    await expect(review(other, 100)).toHaveCount(0);
    await shot(other, "conflict");
    expect(await inspect(99)).toMatchObject({ post: "removed", audit: 1 });
  } finally {
    await other.context().close();
  }
});

test("rapid filter and detail changes cancel obsolete requests", async ({
  page: p,
}) => {
  await login(p);
  const spam = gate(),
    detail = gate(),
    finished = gate();
  const requested = p.waitForRequest("**/reports?*reason=spam*");
  await p.route("**/reports?*reason=spam*", async (route) => {
    await spam.pending;
    await route.fallback();
  });
  await select(p, "Reason", "spam");
  await requested;
  await select(p, "Reason", "other");
  spam.release();
  await expect(review(p, 101)).toBeVisible();
  await btn(p, "Clear filters").click();
  await p.route("**/reports/" + id(101), async (route) => {
    await detail.pending;
    try {
      await route.fallback();
    } finally {
      finished.release();
    }
  });
  const loading = p.waitForRequest("**/reports/" + id(101));
  await review(p, 101).click();
  await loading;
  await review(p, 102).click();
  await expect(p.locator("app-review")).toContainText("#000102");
  detail.release();
  await finished.pending;
  await expect(p.locator("app-review")).toContainText("#000102");
  await expect(p.locator("tr.selected code")).toHaveText(id(102));
});
test("empty results from a real combined filter", async ({ page: p }) => {
  await login(p);
  await select(p, "Reason", "hateful_content");
  await expect(p).toHaveURL(/reason=hateful_content/);
  for (const name of ["Sousse", "Tunis", "Sfax", "Mahdia", "Sidi Bouzid"]) {
    const option = p
      .getByRole("combobox", { name: "City", exact: true })
      .getByText(name, { exact: true });
    const cityId = await option.getAttribute("value");
    expect(cityId).toBeTruthy();
    await Promise.all([
      p.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/api/v1/reports" &&
          new URL(r.url()).searchParams.get("cityId") === cityId,
      ),
      select(p, "City", name),
    ]);
    await expect(p.getByText("Loading reports…")).toHaveCount(0);
    await p.locator("tbody,ui-empty").first().waitFor();
    if (await p.locator("ui-empty").count()) break;
  }
  await expect(p.locator("ui-empty")).toBeVisible();
  await shot(p, "empty");
});
test("server refuses moderator suspension and preserves the draft", async ({
  page: p,
}) => {
  await login(p);
  await choose(p, 101, "Dismiss report");
  await field(p).fill("Local ride request.");
  await p.route("**/decisions", async (route) => {
    const req = route.request();
    const response = await route.fetch({
      url: isolatedUrl(req.url()),
      postData: { ...req.postDataJSON(), action: "suspend" },
    });
    expect(response.status()).toBe(403);
    await route.fulfill({ response });
  });
  await submit(p).click();
  await expect(p.getByText(/do not have permission/)).toBeVisible();
  await expect(field(p)).toHaveValue("Local ride request.");
  expect((await inspect(101)).status).toBe("open");
});
test("duplicate submit blocked, changed intent gets a fresh key and idempotency conflict is distinct", async ({
  page: p,
}) => {
  await login(p);
  await choose(p, 101, "Dismiss report");
  await field(p).fill("Initial intent");
  const decision = gate();
  const keys: string[] = [];
  await p.route("**/decisions", async (route) => {
    keys.push(route.request().headers()["idempotency-key"] ?? "");
    await decision.pending;
    await route.fulfill({
      status: keys.length === 1 ? 400 : 409,
      json: {
        code: keys.length === 1 ? "INVALID_DECISION" : "IDEMPOTENCY_CONFLICT",
      },
    });
  });
  await submit(p).click();
  await p
    .locator("app-review form")
    .evaluate((form) =>
      form.dispatchEvent(new Event("submit", { cancelable: true })),
    );
  decision.release();
  await expect(p.getByText(/Invalid request/)).toBeVisible();
  expect(keys.length).toBe(1);
  await field(p).fill("Revised intent");
  await submit(p).click();
  await expect(p.getByText(/key belongs to another decision/)).toBeVisible();
  expect(keys[0]).not.toBe(keys[1]);
  await expect(field(p)).toHaveCount(0);
  await expect(btn(p, "Dismiss report")).toBeVisible();
});
test("expired decision returns to login without retaining the draft", async ({
  page: p,
}) => {
  await login(p);
  await choose(p, 101, "Dismiss report");
  await field(p).fill("Private assessment");
  await p.route("**/decisions", (route) => route.fulfill({ status: 401 }));
  await submit(p).click();
  await expect(p.getByText(/session has expired/)).toBeVisible();
  await signIn(p);
  await choose(p, 101, "Dismiss report");
  await expect(field(p)).toBeEmpty();
});
