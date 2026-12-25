import { Temporal } from "@js-temporal/polyfill";
export const timezone = "Africa/Tunis";
export function midnight(day: string) {
  return new Date(
    Temporal.PlainDate.from(day).toZonedDateTime(timezone).epochMilliseconds,
  );
}
export function calendar(from: string, to: string) {
  const start = Temporal.PlainDate.from(from);
  const count = start.until(Temporal.PlainDate.from(to)).days;
  if (count < 1 || count > 90) return null;
  return {
    from,
    to,
    start: midnight(from),
    end: midnight(to),
    days: Array.from({ length: count }, (_, days) =>
      start.add({ days }).toString(),
    ),
  };
}
