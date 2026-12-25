import { AxeBuilder } from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { enter, useIsolatedApi } from "./harness";
const date = "2025-04-01T10:00:00Z";
useIsolatedApi(date);
test("keyboard access, responsive layouts and automated accessibility", async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.name));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.type());
  });
  await page.clock.setFixedTime(new Date(date));
  const scan = async (name: string) => {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect
      .soft(
        violations.map((v) => [
          v.id,
          v.nodes.length,
          v.nodes.slice(0, 2).map((n) => n.target),
        ]),
        name,
      )
      .toEqual([]);
  };
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const fit = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width);
  };
  await page.goto("/login");
  await page.locator("#username").waitFor();
  await scan("login");
  await enter(page, "admin");
  const first = page.locator("button[id^=review-]").first();
  await first.waitFor();
  await scan("queue");
  await first.press("Enter");
  await button("Dismiss report").click();
  await page.locator("#justification").waitFor();
  await scan("decision");
  await page.keyboard.press("Escape");
  await expect(first).toBeFocused();
  await page.getByRole("button", { name: /^Account .*admin/i }).press("Enter");
  await scan("account");
  await page.keyboard.press("Escape");
  for (const [path, selector] of [
    ["stats", "app-trend tbody tr"],
    ["audit", ".log tbody tr"],
    ["campaigns", "form select"],
  ] as const) {
    await page.goto("/" + path);
    await enter(page, "admin");
    await page.locator(selector).first().waitFor({ state: "attached" });
    await scan(path);
    for (const [w, h] of [
      [1920, 1080],
      [1440, 900],
      [1366, 768],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [320, 740],
    ] as const)
      await fit(w, h);
    await fit(1440, 900);
  }
  await fit(390, 844);
  await button("Open navigation").press("Enter");
  await page.getByRole("dialog").waitFor();
  await scan("navigation");
  await page.keyboard.press("Escape");
  await expect(button("Open navigation")).toBeFocused();
  expect(errors).toEqual([]);
});
