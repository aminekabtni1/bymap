import { test } from "./browser";
import { expect, type Page } from "@playwright/test";
import { useIsolatedApi, signIn, isolatedUrl, inspect } from "./harness";
import {
  queueReady,
  campaignReady,
  statsReady,
  auditReady,
  settled,
} from "./ready";
const clock = "2025-04-01T10:00:00Z";
useIsolatedApi(clock, true);
test.use({ timezoneId: "America/New_York", actionTimeout: 9000 });
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const city = (p: Page) =>
  p.getByRole("combobox", { name: "City", exact: true });
const zone = (p: Page) =>
  p.getByRole("combobox", { name: "Zone", exact: true });
const metrics = (p: Page) => p.locator(".metrics strong");
const generate = (p: Page) => btn(p, "Generate simulation").click();
const another = (p: Page) => btn(p, "Create another simulation").click();
async function login(p: Page, role = "admin") {
  await p.clock.setFixedTime(new Date(clock));
  await p.goto("/login");
  await signIn(p, role);
  await queueReady(p);
  if (role === "admin") {
    await btn(p, "Campaigns").click();
    await expect(p.getByLabel("Campaign title")).toBeVisible();
    await campaignReady(p);
  }
}
async function fill(
  p: Page,
  title: string,
  time: string,
  day = "2025-04-02",
  location = "Tunis",
) {
  await campaignReady(p);
  await p.getByLabel("Campaign title").fill(title);
  await city(p).selectOption({ label: location });
  await p.getByLabel("Requested date").fill(day);
  await p.getByLabel("Requested time").fill(time);
}
async function shot(p: Page, name: string, selector?: string) {
  if (!process.env["CAMPAIGN_SHOTS"]) return;
  await p.evaluate(() => document.fonts.ready.then(() => true));
  const options = {
    path: "../../local-context/screenshots/campaigns/" + name + ".png",
    style:
      "app-account span,app-account strong{color:transparent!important;background:#dfe2ea!important;border-radius:6px}",
  };
  if (selector) await p.locator(selector).screenshot(options);
  else await p.screenshot({ ...options, fullPage: name !== "audit" });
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
async function layouts(p: Page, form: boolean) {
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await settled(p);
    await expect
      .poll(() =>
        p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    if (width === 390) await shot(p, form ? "mobile-form" : "mobile-results");
    if (width === 768 && form) await shot(p, "tablet");
  }
  await p.setViewportSize({ width: 1440, height: 900 });
}
test("moderator cannot open the campaign workspace", async ({ page: p }) => {
  await login(p, "moderator");
  await expect(btn(p, "Campaigns")).toHaveCount(0);
  await p.goto("/campaigns");
  await expect(p).toHaveURL(/login\?returnUrl/);
  await signIn(p, "moderator");
  await expect(p).toHaveURL(/reports$/);
  await queueReady(p);
  await expect(btn(p, "Campaigns")).toHaveCount(0);
});
test("configuration validation, keyboard targeting, timezone preview and responsive layout", async ({
  page: p,
}) => {
  await login(p);
  await shot(p, "configuration");
  await p.getByLabel("Campaign title").fill("  ");
  await generate(p);
  await expect(p.getByRole("alert")).toContainText("title");
  await fill(p, "Neighbourhood market", "09:00", "2025-03-31");
  await generate(p);
  await expect(p.getByRole("alert")).toContainText("future");
  await p.getByLabel("Requested date").fill("2025-04-03");
  await shot(p, "city");
  await p.getByRole("radio", { name: "City" }).press("ArrowRight");
  await expect(zone(p).locator("option")).toHaveCount(5);
  await zone(p).selectOption({ label: "La Marsa" });
  await shot(p, "zone");
  await city(p).selectOption({ label: "Mahdia" });
  await expect(zone(p)).toHaveValue("");
  await expect(zone(p).locator("option")).toHaveCount(5);
  await zone(p).selectOption({ label: "Hiboun" });
  await expect(p.getByText(/No adjustment/)).toBeVisible();
  await shot(p, "normal", ".preview");
  await p.getByLabel("Requested time").fill("23:30");
  await expect(p.locator("dd")).toHaveText([
    "03 Apr 2025, 23:30",
    "04 Apr 2025, 08:00",
  ]);
  await shot(p, "quiet");
  await layouts(p, true);
});
test("five plans • real clock boundaries, recipient pages, audits and unchanged analytics", async ({
  page: p,
}) => {
  test.setTimeout(70000);
  await login(p);
  async function totals() {
    await btn(p, "Statistics").click();
    await btn(p, "Last 90 days").click();
    await statsReady(p, 90);
    await expect(metrics(p).first()).toHaveText("150");
    await expect(metrics(p).nth(1)).toHaveText("90");
  }
  await totals();
  await btn(p, "Campaigns").click();
  let audience = 0;
  for (const [letter, time, blocked] of [
    ["A", "09:00", false],
    ["B", "14:00", false],
    ["C", "18:00", true],
    ["D", "23:30", true],
    ["E", "09:00", false],
  ] as const) {
    await fill(
      p,
      "Community calendar · " + letter,
      time,
      letter === "E" ? "2025-04-03" : "2025-04-02",
    );
    const response = p.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/campaigns") &&
        r.request().method() === "POST",
    );
    await generate(p);
    const result = await response;
    expect(result.status()).toBe(201);
    const plan = await result.json();
    if (!audience) audience = plan.audience;
    expect(audience).toBeGreaterThan(10);
    const expected = [audience, blocked ? 0 : audience, blocked ? audience : 0];
    await expect(metrics(p)).toHaveText(expected.map(String));
    expect(plan.simulationOnly).toBe(true);
    console.log(
      "Scenario",
      letter,
      plan.requestedAt,
      plan.candidateAt,
      expected,
    );
    if (letter === "A") {
      await shot(p, "success");
      await p
        .getByRole("combobox", { name: "Rows" })
        .selectOption({ label: "25" });
      await expect(p.locator("tbody tr")).toHaveCount(audience);
      await p
        .getByRole("combobox", { name: "Rows" })
        .selectOption({ label: "10" });
      await expect(p.locator("tbody tr")).toHaveCount(10);
      await shot(p, "recipients", ".recipients");
      const first = p.locator("tbody summary").first(),
        ref = await first.innerText();
      await btn(p, "Next page").click();
      await expect(first).not.toHaveText(ref);
      await btn(p, "Previous page").click();
      await expect(first).toHaveText(ref);
      await layouts(p, false);
      await p.goto(p.url());
      await signIn(p, "admin");
      await expect(metrics(p)).toHaveText(expected.map(String));
    }
    if (letter === "D") {
      expect(plan.candidateAt).toBe("2025-04-03T07:00:00.000Z");
      await expect(p.locator("tbody tr").first()).toContainText(
        "Rolling 24-hour limit reached.",
      );
      await shot(p, "capped");
    }
    await another(p);
    await expect(p.getByLabel("Campaign title")).toHaveValue("");
  }
  await btn(p, "Audit History").click();
  await auditReady(p);
  await p.getByLabel("Event type").selectOption("campaign");
  await expect(p.locator(".log tbody tr")).toHaveCount(5);
  await p.locator(".log tbody button").first().click();
  await expect(p.getByRole("dialog")).toContainText("Simulated campaign");
  await shot(p, "audit");
  await p.getByRole("link", { name: "View simulation" }).click();
  await expect(metrics(p)).toHaveText([
    String(audience),
    String(audience),
    "0",
  ]);
  await totals();
  await inspect(91);
});
test("zone reservations partially cap a city", async ({ page: p }) => {
  await login(p);
  for (const name of ["Morning", "Afternoon"]) {
    await fill(
      p,
      name,
      name === "Morning" ? "08:00" : "13:30",
      "2025-04-15",
      "Mahdia",
    );
    await p.getByRole("radio", { name: "Zone" }).check();
    await zone(p).selectOption({ label: "Hiboun" });
    await generate(p);
    await expect(metrics(p).last()).toHaveText("0");
    await another(p);
  }
  await fill(p, "Mahdia waterfront weekend", "17:00", "2025-04-15", "Mahdia");
  await generate(p);
  await expect(metrics(p)).toHaveCount(3);
  const [n, a, b] = (await metrics(p).allTextContents()).map(Number);
  expect(a).toBeGreaterThan(0);
  expect(b).toBeGreaterThan(0);
  expect(a + b).toBe(n);
  await shot(p, "partial");
});
test("empty audience", async ({ page: p }) => {
  await login(p);
  await fill(p, "Community launch", "13:00", "2025-05-02", "Empty district");
  await generate(p);
  await expect(metrics(p)).toHaveText(["0", "0", "0"]);
  await expect(p.getByText("Empty audience")).toBeVisible();
  await shot(p, "empty");
});
test("duplicate prevention and recovery of a lost committed response", async ({
  page: p,
}) => {
  await login(p);
  await fill(p, "Road closure", "15:00", "2025-08-01");
  const commands: string[] = [],
    statuses: number[] = [];
  await p.route("**/api/v1/campaigns", async (r) => {
    const req = r.request();
    commands.push(
      req.headers()["idempotency-key"] + JSON.stringify(req.postDataJSON()),
    );
    const res = await r.fetch({ url: isolatedUrl(req.url()) });
    statuses.push(res.status());
    if (commands.length === 1) await r.abort();
    else await r.fulfill({ response: res });
  });
  await p.locator("form").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(p.getByRole("alert")).toContainText("unconfirmed");
  expect(commands).toHaveLength(1);
  await btn(p, "Retry simulation").click();
  await expect(metrics(p)).toHaveCount(3);
  expect(statuses).toEqual([201, 200]);
  expect(commands[0]).toBe(commands[1]);
  await inspect(91);
});
test("changed input after failure uses a new key", async ({ page: p }) => {
  await login(p);
  await fill(p, "Launch", "12:00", "2025-09-01");
  const keys: string[] = [];
  await p.route("**/api/v1/campaigns", async (r) => {
    keys.push(r.request().headers()["idempotency-key"]);
    await r.fulfill({ status: 503 });
  });
  await generate(p);
  await expect(p.getByRole("alert")).toBeVisible();
  await p.getByLabel("Campaign title").fill("New launch");
  await generate(p);
  await expect(p.getByRole("alert")).toBeVisible();
  await expect.poll(() => keys.length).toBe(2);
  expect(keys).toHaveLength(2);
  expect(keys[0]).not.toEqual(keys[1]);
});
