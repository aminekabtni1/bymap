import { gate } from "./harness";
import { protectedUrl } from "../src/app/core/auth/trust";
import { test, expect, type Page } from "@playwright/test";
import { enter } from "./harness";
import { useIsolatedApi } from "./harness";
useIsolatedApi();
import { randomUUID } from "node:crypto";
import { permissionsFor } from "../src/app/core/navigation";
const sign = (page: Page) =>
  page.getByRole("button", { name: "Sign in", exact: true });
const account = (page: Page) => page.getByRole("button", { name: "Account" });
async function queue(page: Page) {
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await expect(page.locator("tbody code").first()).toHaveText(
    "600000000000000000000091",
  );
}
async function logout(page: Page) {
  await account(page).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(sign(page)).toBeVisible();
}
test("required fields, keyboard focus, length and visibility", async ({
  page,
}) => {
  await page.goto("/login");
  await sign(page).click();
  await expect(page.locator("#username")).toBeFocused();
  await expect(page.locator("#user-error")).toContainText(
    "Enter your username",
  );
  await expect(page.locator("#pass-error")).toContainText(
    "Enter your password",
  );
  await page.locator("#username").fill("x".repeat(81));
  await sign(page).click();
  await expect(page.locator("#user-error")).toContainText("80");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.locator("#password")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(page.locator("#password")).toHaveAttribute("type", "password");
});
test("real invalid login preserves username, clears password and stays anonymous", async ({
  page,
}) => {
  await page.goto("/login");
  await enter(page, "moderator", randomUUID());
  await expect(page.getByRole("alert")).toContainText(
    "Incorrect username or password",
  );
  await expect(page.locator("#password")).toBeEmpty();
  expect(
    (await page.locator("#username").inputValue()).trim().length,
  ).toBeGreaterThan(0);
  await expect(account(page)).toHaveCount(0);
});
test("one pending login even on repeated submit", async ({ page }) => {
  const loginGate = gate();
  let count = 0;
  await page.route("**/auth/login", async (route) => {
    count++;
    await loginGate.pending;
    await route.fallback();
  });
  await page.goto("/login");
  await enter(page);
  await expect(page.locator("button[type=submit]")).toBeDisabled();
  await page
    .locator("form")
    .evaluate((form) => form.dispatchEvent(new Event("submit")));
  loginGate.release();
  await queue(page);
  expect(count).toBe(1);
});
for (const [status, message] of [
  [0, "Unable to connect"],
  [429, "Try again in 60 seconds"],
  [503, "temporarily unavailable"],
] as const) {
  test("login feedback " + status, async ({ page }) => {
    await page.route("**/auth/login", (route) =>
      status
        ? route.fulfill({ status, headers: { "Retry-After": "60" } })
        : route.abort(),
    );
    await page.goto("/login");
    await enter(page);
    await expect(page.getByRole("alert")).toContainText(message);
    if (status === 429) await expect(sign(page)).toBeDisabled();
  });
}
for (const role of ["admin", "moderator"] as const) {
  test(
    role + " queue, normalized identity, navigation and logout",
    async ({ page }) => {
      await page.goto("/reports#content");
      await expect(page).toHaveURL(/login\?returnUrl=/);
      await enter(page, role);
      await queue(page);
      await expect(page).toHaveURL(/reports#content$/);
      await expect(account(page)).toContainText(role);
      await expect(account(page)).toContainText(
        role === "admin" ? "Administrator" : "Moderator",
      );
      expect(permissionsFor(role).includes("audit.read")).toBe(
        role === "admin",
      );
      await expect(page.locator("nav button")).toHaveCount(
        role === "admin" ? 4 : 2,
      );
      await account(page).press("ArrowDown");
      await expect(page.getByText("Sign out")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(account(page)).toBeFocused();
      await account(page).click();
      await page.locator("h1").click();
      await expect(page.getByText("Sign out")).toHaveCount(0);
      await logout(page);
      await page.goBack();
      await expect(page.locator("tbody")).toHaveCount(0);
      await page.goto("/reports");
      await expect(sign(page)).toBeVisible();
    },
  );
}
test("unsafe return, no browser storage, refresh requires login", async ({
  page,
}) => {
  await page.goto("/login?returnUrl=%2F%2Fexample.invalid");
  await enter(page);
  await queue(page);
  await expect(page).toHaveURL("http://localhost:4313/reports");
  expect(
    await page.evaluate(
      async () =>
        localStorage.length +
        sessionStorage.length +
        (await indexedDB.databases()).length +
        document.cookie.length,
    ),
  ).toBe(0);
  await page.reload();
  await expect(sign(page)).toBeVisible();
});
test("expiry, logout and replacement timer", async ({ page }) => {
  await page.clock.install();
  await page.goto("/login");
  await enter(page);
  await queue(page);
  await page.clock.fastForward(300000);
  await logout(page);
  await enter(page, "admin");
  await queue(page);
  await page.clock.fastForward(610000);
  await expect(account(page)).toBeVisible();
  await page.clock.fastForward(300000);
  await expect(page.getByText(/session has expired/)).toBeVisible();
  await expect(account(page)).toHaveCount(0);
});
test("multiple protected 401s produce one expiry notice", async ({ page }) => {
  await page.route("**/api/v1/{reports*,geography}", (route) =>
    route.fulfill({ status: 401 }),
  );
  await page.goto("/login");
  await enter(page);
  await expect(page.getByText(/session has expired/)).toHaveCount(1);
  await expect(sign(page)).toBeEnabled();
});
for (const status of [403, 503, 0]) {
  test(
    "protected error preserves identity and supports retry " + status,
    async ({ page }) => {
      await page.route(
        "**/reports?*",
        (route) => (status ? route.fulfill({ status }) : route.abort()),
        { times: 1 },
      );
      await page.goto("/login");
      await enter(page);
      await expect(page.getByRole("alert")).toContainText(
        status === 403 ? "permission" : status ? "unavailable" : "connect",
      );
      await expect(account(page)).toBeVisible();
      await page.getByRole("button", { name: "Retry" }).click();
      await queue(page);
    },
  );
}
test("preview has no session and mobile drawer only lists working pages", async ({
  page,
}) => {
  await page.goto("/ui-preview");
  await page.getByLabel("Preview role").selectOption("admin");
  await page.goto("/reports");
  await expect(sign(page)).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  await enter(page);
  await queue(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.locator("dialog nav button")).toHaveCount(2);
});

test("bearer boundary excludes external origins, credentials and assets", () => {
  const base = "https://workspace.example/login";
  for (const path of [
    "//other.example/api/v1/reports",
    "https://ignored@workspace.example/api/v1/stats",
    "https://workspace.example.other.example/api/v1/stats",
    "http://workspace.example/api/v1/stats",
    "/api/v1/auth/login",
    "/api/v1/reports/../auth/login",
    "/assets/logo.svg",
    "/fonts/test.woff2",
    "/api/v1/reports-old",
  ])
    expect(protectedUrl(path, base)).toBe(false);
  expect(protectedUrl("/api/v1/reports?status=open", base)).toBe(true);
});
test("authenticated login navigation redirects and delayed visibility expires the session", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/login");
  await enter(page);
  await queue(page);
  await page.evaluate(() => {
    history.pushState({}, "", "/login");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(page).toHaveURL(/reports$/);
  await page.clock.setSystemTime(new Date(Date.now() + 1000000));
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.getByText(/session has expired/)).toBeVisible();
});
test("empty queue is distinct from a failed load", async ({ page }) => {
  await page.route("**/reports?*", (route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.goto("/login");
  await enter(page);
  await expect(page.getByText("No open reports")).toBeVisible();
});
