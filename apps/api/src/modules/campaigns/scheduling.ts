import { Temporal } from "@js-temporal/polyfill";
import { timezone } from "../statistics/dates.js";
export const windowMs = 24 * 60 * 60 * 1000;
export function adjusted(requested: Date) {
  const local = Temporal.Instant.fromEpochMilliseconds(
    requested.getTime(),
  ).toZonedDateTimeISO(timezone);
  if (local.hour >= 8 && local.hour < 22) return requested;
  const day = local.toPlainDate().add({ days: local.hour >= 22 ? 1 : 0 });
  return new Date(
    day.toZonedDateTime({ timeZone: timezone, plainTime: "08:00" })
      .epochMilliseconds,
  );
}
// Include equal instants as separate entries. Only triples containing this insertion matter.
export function capped(candidate: number, existing: readonly number[]) {
  const times = [...existing, candidate].sort((a, b) => a - b);
  const index = times.indexOf(candidate);
  for (let i = Math.max(0, index - 2); i <= index; i++) {
    const start = times[i],
      end = times[i + 2];
    if (start !== undefined && end !== undefined && end - start < windowMs)
      return true;
  }
  return false;
}
