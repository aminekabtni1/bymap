import { expect, type Page } from "@playwright/test";
import { test } from "./browser";
import { loginReady } from "./ready";
import { navigate } from "./navigation";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
let child: ChildProcess;
let api: string;
let password: string;
export function useIsolatedApi(fixedTime = "", emptyCity = false) {
  const start = async () => {
    child = fork("tests/server.mts", {
      env: {
        ...process.env,
        FIXED_TEST_TIME: fixedTime,
        TEST_EMPTY_CITY: String(emptyCity),
      },
      execArgv: ["--import", "tsx"],
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
    const controller = new AbortController();
    const options = { signal: controller.signal };
    try {
      const [result] = await Promise.race([
        once(child, "message", options),
        once(child, "exit", options),
      ]);
      if (
        !Number.isInteger(result?.port) ||
        typeof result.password !== "string"
      )
        throw Error("Isolated API unavailable");
      api = "http://127.0.0.1:" + result.port;
      password = result.password;
    } finally {
      controller.abort();
    }
  };
  test.beforeEach(start);
  test.afterEach(async ({ page }) => {
    // A redirect can start another API read after the URL assertion passes.
    // Close the client while its routes and server are still valid.
    let exitCode: number | null | undefined;
    try {
      await page.close();
    } finally {
      if (child?.connected) {
        const done = once(child, "exit");
        child.disconnect();
        [exitCode] = await done;
      }
      password = "";
      api = "";
    }
    expect(exitCode, "API fixture cleanup").toBe(0);
  });
  test.beforeEach(async ({ page }) => attach(page));
}
export async function attach(page: Page) {
  const origin = api;
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      url = req.url();
    const header = req.headers()["authorization"];
    if (url.endsWith("/login")) expect(Boolean(header)).toBe(false);
    else expect(header?.startsWith("Bearer ")).toBe(true);
    await route.continue({ url: isolatedUrl(url, origin) });
  });
}
export async function enter(page: Page, user = "moderator", secret = password) {
  await loginReady(page);
  await page.locator("#username").fill(" " + user.toUpperCase() + " ");
  await page.locator("#password").fill(secret);
  await page.locator("#password").press("Enter");
}

export async function signIn(page: Page, role = "moderator") {
  const [login] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/v1/auth/login",
    ),
    enter(page, role),
  ]);
  expect(login.status()).toBe(200);
  expect(await login.finished()).toBeNull();
}
export async function logout(page: Page) {
  await page.getByRole("button", { name: /^Account / }).click();
  await navigate(page, "/login", () =>
    page.getByRole("button", { name: "Sign out", exact: true }).click(),
  );
  await loginReady(page);
}
export function isolatedUrl(url: string, origin = api) {
  const parsed = new URL(url);
  return origin + parsed.pathname + parsed.search;
}
export async function inspect(n: number) {
  const answer = once(child, "message");
  child.send(n);
  const [state] = await answer;
  expect(state.violations).toEqual([]);
  return state;
}

export function gate() {
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}
