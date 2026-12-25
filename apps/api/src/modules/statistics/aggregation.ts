import type { Group, Closures } from "./queries.js";
import { timezone } from "./dates.js";
import type { Filters } from "./validation.js";
function byBucket<T extends Group>(groups: T[]) {
  return new Map(
    groups.map((group) => [group._id.day + String(group._id.cityId), group]),
  );
}
function metrics(received: number, handled: number, duration: number) {
  return {
    received,
    handled,
    avgHandlingMs: handled ? duration / handled : null,
  };
}
export function summarize(
  { from, to, days }: Filters,
  cities: string[],
  arrivals: Group[],
  closures: Closures[],
) {
  const intake = byBucket(arrivals),
    resolved = byBucket(closures);
  let received = 0,
    handled = 0,
    duration = 0;
  const rows = days.flatMap((day) =>
    cities.map((cityId) => {
      const key = day + cityId;
      const count = intake.get(key)?.count ?? 0;
      const group = resolved.get(key);
      const closed = group?.count ?? 0;
      const milliseconds = group?.duration ?? 0;
      received += count;
      handled += closed;
      duration += milliseconds;
      return { day, cityId, ...metrics(count, closed, milliseconds) };
    }),
  );
  return {
    timezone,
    from,
    to,
    rows,
    totals: metrics(received, handled, duration),
  };
}
