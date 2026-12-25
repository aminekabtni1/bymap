import { test, expect, type Page } from "@playwright/test";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
let child: ChildProcess;
let api: string;
let password: string;
export function useIsolatedApi(
  fixedTime = "",
  emptyCity = false,
  scope: "suite" | "test" = "suite",
) {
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
    const [result] = await Promise.race([
      once(child, "message"),
      once(child, "exit"),
    ]);
    if (!result?.port) throw Error("Isolated API unavailable");
    api = "http://127.0.0.1:" + result.port;
    password = result.password;
  };
  const stop = async () => {
    if (child?.connected) {
      const done = once(child, "exit");
      child.disconnect();
      await done;
    }
  };
  if (scope === "test") {
    test.beforeEach(start);
    test.afterEach(stop);
  } else {
    test.beforeAll(start);
    test.afterAll(stop);
  }
  test.beforeEach(async ({ page }) => attach(page));
}
export async function attach(page: Page) {
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request(),
      url = req.url();
    const header = req.headers()["authorization"];
    if (url.endsWith("/login")) expect(Boolean(header)).toBe(false);
    else expect(header?.startsWith("Bearer ")).toBe(true);
    await route.continue({ url: isolatedUrl(url) });
  });
}
export async function enter(page: Page, user = "moderator", secret = password) {
  // After logout Angular inserts the inputs before reactive forms write their initial
  // values. The password type is bound in that first update, after control setup.
  await expect(page.locator("#password")).toHaveAttribute("type", "password");
  await page.locator("#username").fill(" " + user.toUpperCase() + " ");
  await page.locator("#password").fill(secret);
  await page.locator("#password").press("Enter");
}

export function isolatedUrl(url: string) {
  const parsed = new URL(url);
  return api + parsed.pathname + parsed.search;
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
