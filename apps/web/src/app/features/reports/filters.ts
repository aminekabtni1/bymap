import { reasons, statuses, type Filters } from "./reports.api";
export const defaults: Filters = { status: "open", cityId: "", reason: "" };
function key<T extends object>(
  options: T,
  value: string | null,
): value is keyof T & string {
  return !!value && Object.hasOwn(options, value);
}
export function parseFilters(params: {
  get(name: string): string | null;
}): Filters {
  const status = params.get("status"),
    reason = params.get("reason"),
    city = params.get("cityId");
  return {
    status: key(statuses, status) ? status : "open",
    reason: key(reasons, reason) ? reason : "",
    cityId: city && /^[0-9a-f]{24}$/.test(city) ? city : "",
  };
}
export function query(filters: Filters) {
  return {
    status: filters.status === "open" ? null : filters.status,
    reason: filters.reason || null,
    cityId: filters.cityId || null,
  };
}
export function reportReturn(value: string | null) {
  if (!value || !/^\/reports(?:\?[^#]*)?(?:#content)?$/.test(value))
    return "/reports";
  const url = new URL(value, location.origin);
  const clean = new URLSearchParams();
  for (const [name, v] of Object.entries(query(parseFilters(url.searchParams))))
    if (v) clean.set(name, v);
  return "/reports" + (clean.size ? "?" + clean : "") + url.hash;
}
