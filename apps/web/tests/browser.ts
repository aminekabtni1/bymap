import { test as base } from "@playwright/test";
import { safeBrowser } from "./diagnostics";

export const test = base.extend({
  page: async ({ page, browserName }, use, info) => {
    const errors: string[] = [];
    const responses: { endpoint: string; status: number }[] = [];
    page.on("pageerror", (e) => errors.push(e.name || "pageerror"));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push("console.error");
    });
    page.on("response", (r) => {
      const endpoint = new URL(r.url()).pathname;
      if (endpoint.startsWith("/api/v1/"))
        responses.push({ endpoint, status: r.status() });
    });
    await use(page);
    if (info.status !== info.expectedStatus) {
      const data = safeBrowser({
        browser: browserName,
        ...page.viewportSize(),
        route: new URL(page.url()).pathname,
        errors,
        responses,
      });
      await info.attach("browser", {
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    }
  },
});
