import { AxeBuilder } from "@axe-core/playwright";
import { test } from "./browser";
import { expect } from "@playwright/test";
import {
  loginReady,
  queueReady,
  statsReady,
  auditReady,
  campaignReady,
  settled,
} from "./ready";
import { safeScan } from "./diagnostics";
import { signIn, useIsolatedApi } from "./harness";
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
    await settled(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    if (violations.length) {
      const report = safeScan({
        screen: name,
        violations: violations.map((v) => ({
          id: v.id,
          count: v.nodes.length,
          targets: v.nodes.slice(0, 4).map((n) => n.target[0]),
        })),
      });
      await test.info().attach("axe", {
        body: JSON.stringify(report),
        contentType: "application/json",
      });
    }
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
    await settled(page);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width);
  };
  await page.goto("/login");
  await page.locator("#username").waitFor();
  await loginReady(page);
  const submit = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(submit).toHaveAccessibleName("Sign in");
  expect(
    await submit.evaluate((el) =>
      el
        .getAnimations()
        .some(
          (a) =>
            a instanceof CSSTransition &&
            a.transitionProperty === "background-color",
        ),
    ),
  ).toBe(false);
  await scan("login");
  await signIn(page, "admin");
  const first = page.locator("button[id^=review-]").first();
  await queueReady(page);
  await first.waitFor();
  await scan("queue");
  await first.press("Enter");
  await button("Dismiss report").click();
  await expect(page.locator("#justification")).toBeFocused();
  await scan("decision");
  await page.keyboard.press("Escape");
  await expect(first).toBeFocused();
  await page.getByRole("button", { name: /^Account .*admin/i }).press("Enter");
  await expect(button("Sign out")).toBeFocused();
  await scan("account");
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: /^Account .*admin/i }),
  ).toBeFocused();
  for (const path of ["stats", "audit", "campaigns"] as const) {
    await page.goto("/" + path);
    await signIn(page, "admin");
    await expect(page).toHaveURL("/" + path);
    if (path === "stats") await statsReady(page, 30);
    if (path === "audit") await auditReady(page);
    if (path === "campaigns") await campaignReady(page);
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
  await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();
  await expect(button("Close navigation")).toBeFocused();
  await scan("navigation");
  await page.keyboard.press("Escape");
  await expect(button("Open navigation")).toBeFocused();
  expect(errors).toEqual([]);
});
