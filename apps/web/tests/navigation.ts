import { expect, test, type Page, type Response } from "@playwright/test";
import { safeNavigation } from "./navigation-data";

export async function navigate(
  page: Page,
  intended: "/login" | "/reports" | "/audit",
  action: () => Promise<void>,
) {
  const previous = page.url();
  const responses: { endpoint: string; status: number }[] = [];
  const record = (response: Response) => {
    const endpoint = new URL(response.url()).pathname;
    if (endpoint.startsWith("/api/v1/"))
      responses.push({ endpoint, status: response.status() });
  };
  page.on("response", record);
  try {
    await action();
    await expect(page).toHaveURL(intended);
  } catch (error) {
    const actual = new URL(page.url());
    const state = safeNavigation({
      previous: new URL(previous).pathname,
      intended,
      actual: actual.pathname,
      hasQuery: !!actual.search,
      hasHash: !!actual.hash,
      responses,
    });
    await test.info().attach("navigation", {
      body: JSON.stringify(state),
      contentType: "application/json",
    });
    throw error;
  } finally {
    page.off("response", record);
  }
}
