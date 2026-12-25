const routes = [
  "/ui-preview",
  "/login",
  "/reports",
  "/stats",
  "/audit",
  "/campaigns",
];
const endpoints = [
  "/api/v1/auth/login",
  "/api/v1/reports",
  "/api/v1/stats",
  "/api/v1/audit",
  "/api/v1/geography",
];

function allowed(value: unknown, list: string[]) {
  return typeof value === "string" && list.includes(value) ? value : "unknown";
}

// Construct a new allowlisted record both before attachment and at the CI output boundary.
export function safeNavigation(value: unknown) {
  if (!value || typeof value !== "object" || !("intended" in value)) return;
  const intended = allowed(value.intended, routes);
  if (intended === "unknown") return;
  const responses = safeResponses("responses" in value && value.responses);
  return {
    expected: "exact " + intended,
    previous: allowed("previous" in value && value.previous, routes),
    intended,
    actual: allowed("actual" in value && value.actual, routes),
    hasQuery: "hasQuery" in value && value.hasQuery === true,
    hasHash: "hasHash" in value && value.hasHash === true,
    responses,
  };
}

export function safeRoute(path: unknown) {
  return allowed(path, routes);
}
export function safeResponses(value: unknown) {
  const responses: { endpoint: string; status: number }[] = [];
  if (Array.isArray(value)) {
    for (const item of value.slice(-8)) {
      if (!item || typeof item !== "object") continue;
      const endpoint = allowed(item.endpoint, endpoints);
      const status: unknown = item.status;
      if (
        endpoint !== "unknown" &&
        typeof status === "number" &&
        Number.isInteger(status) &&
        status >= 100 &&
        status <= 599
      )
        responses.push({ endpoint, status });
    }
  }
  return responses;
}
