import { expect, type Page } from "@playwright/test";

export async function loginReady(page: Page) {
  // Angular creates the inputs before the first reactive-form update.
  await expect(page.locator("#password")).toHaveAttribute("type", "password");
  await expect(
    page.getByRole("button", { name: "Show password", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeEnabled();
}

export async function queueReady(page: Page) {
  await expect(
    page.getByRole("heading", { name: "Moderation", exact: true }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await expect(page.locator("button[id^=review-]").first()).toBeVisible();
}
export async function statsReady(page: Page, days: number) {
  await expect(page.locator(".metrics strong")).toHaveCount(3);
  await expect(page.locator("app-trend tbody tr")).toHaveCount(days);
  await expect(
    page.locator("app-trend .plot svg polyline[points]"),
  ).toHaveCount(2);
  await expect(page.locator(".performance tbody tr").first()).toBeVisible();
}
export async function auditReady(page: Page) {
  await expect(page.locator(".log tbody tr")).toHaveCount(25);
  await expect(page.getByLabel("Event type")).toBeEnabled();
}
export async function campaignReady(page: Page) {
  await expect(page.getByLabel("Campaign title")).toBeEditable();
  await expect(
    page
      .getByRole("combobox", { name: "City", exact: true })
      .locator("option")
      .nth(1),
  ).toBeAttached();
}

// Wait for actual layout, including finite transitions. Persistent loading
// indicators are checked separately by the tests that exercise pending states.
export async function settled(page: Page) {
  await page.waitForFunction(
    async () => {
      await document.fonts.ready;
      return (
        document.fonts.status === "loaded" &&
        !document
          .getAnimations()
          .some(
            (a) =>
              (a instanceof CSSTransition || a instanceof CSSAnimation) &&
              (a.pending || a.playState === "running") &&
              a.effect?.getComputedTiming().iterations !== Infinity,
          )
      );
    },
    undefined,
    { polling: "raf", timeout: 5000 },
  );
}
