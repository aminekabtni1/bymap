const routes = ["/login", "/reports", "/stats", "/audit", "/campaigns"];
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
  const responses: { endpoint: string; status: number }[] = [];
  if ("responses" in value && Array.isArray(value.responses)) {
    for (const item of value.responses.slice(-8)) {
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
