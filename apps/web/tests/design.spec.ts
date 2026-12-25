import { test, expect, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).first();
test.beforeEach(async ({ page }) => {
  await page.goto("/ui-preview");
  await expect(
    page.getByRole("heading", { name: "Report queue" }),
  ).toBeVisible();
});
test("shell, projection and current navigation", async ({ page }) => {
  await expect(page.locator("main ui-heading button")).toHaveText("UI library");
  await expect(page.locator("nav [aria-current]")).toHaveAccessibleName(
    "Moderation",
  );
  await button(page, "Statistics").click();
  await expect(page.locator("nav [aria-current]")).toHaveAccessibleName(
    "Statistics",
  );
  await expect(page.getByText("Summary card samples")).toBeVisible();
});
test("persists only rail preference and exposes labels on focus", async ({
  page,
}) => {
  await button(page, "Collapse sidebar").click();
  await page.reload();
  await expect(button(page, "Expand sidebar")).toBeVisible();
  await expect(page.locator("aside")).toHaveCSS("width", "76px");
  await button(page, "Statistics").focus();
  await expect(page.locator("nav span").getByText("Statistics")).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([
    "bymap.sidebar.collapsed",
  ]);
  await button(page, "Expand sidebar").click();
  await expect(page.locator("aside")).toHaveCSS("width", "248px");
});
test("preview role visibility", async ({ page }) => {
  await expect(page.getByRole("combobox", { name: "Status" })).toHaveValue(
    "Open",
  );
  const nav = page.locator("nav button");
  await expect(nav).toHaveCount(5);
  await page.getByLabel("Preview role").selectOption("moderator");
  await expect(nav).toHaveCount(3);
  await expect(button(page, "Audit History")).toHaveCount(0);
  await expect(button(page, "Campaigns")).toHaveCount(0);
});
test("modal keyboard containment, escape, restoration and close on navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = button(page, "Open navigation");
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
  await page.keyboard.press("Tab");
  expect(
    await dialog.evaluate((el) => el.contains(document.activeElement)),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await button(page, "Statistics").click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});
test("button variants, native disabled, loading and labelled icon", async ({
  page,
}) => {
  await button(page, "UI library").click();
  for (const tone of ["primary", "secondary", "outline", "ghost", "danger"]) {
    const control = page
      .locator('main button[data-tone="' + tone + '"]')
      .first();
    await control.click();
    await expect(page.getByText("Selected " + tone)).toBeVisible();
  }
  await expect(button(page, "Disabled")).toBeDisabled();
  await expect(page.locator("button[aria-busy=true]")).toBeDisabled();
  await button(page, "Show location").click();
  await expect(page.getByText("Tunis", { exact: true })).toBeVisible();
});
test("form errors, badges and empty state", async ({ page }) => {
  await button(page, "UI library").click();
  const input = page.getByLabel("Display name");
  await expect(input).toHaveAccessibleDescription("Display name is required.");
  await input.fill("Amel");
  await expect(input).toHaveAttribute("aria-invalid", "false");
  await expect(page.locator("ui-badge")).toHaveCount(8);
  await expect(page.getByText("No open reports")).toBeVisible();
});
test("filters, Arabic and keyboard return", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page
    .getByRole("combobox", { name: "City", exact: true })
    .selectOption("Sousse");
  await button(page, "View report 1039").click();
  await expect(page.locator("p[lang=ar]")).toHaveCSS("direction", "rtl");
  await button(page, "Back to reports").click();
  await expect(button(page, "View report 1039")).toBeFocused();
});
test("production output excludes preview and samples", () => {
  const dir = "dist/web/browser";
  const code = readdirSync(dir)
    .filter((n) => n.endsWith(".js"))
    .map((n) => readFileSync(dir + "/" + n, "utf8"))
    .join("");
  expect(code).toContain("Backoffice");
  expect(code).not.toMatch(
    /ui-preview|Fictional reports|Preview role|Yasmine B/,
  );
});
for (const [width, height] of [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [320, 740],
] as const) {
  test("fits " + width, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width);
    await expect(page.locator("svg[lucidePanelLeft]")).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect(
      await page.evaluate(() =>
        document.fonts.check('500 14px "Montserrat Variable"'),
      ),
    ).toBe(true);
    await button(page, "UI library").click();
    await expect(page.locator("ui-empty")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  });
}
