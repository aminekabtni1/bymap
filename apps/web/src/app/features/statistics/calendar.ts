import { shift } from "../../core/calendar";
export { shift } from "../../core/calendar";
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Tunis" });
export const today = () => calendar.format(new Date());
const short = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
export const label = (day: string) => short.format(new Date(day));
export function validate(from: string, end: string) {
  if (
    !from ||
    !end ||
    !shift(from, 0) ||
    !shift(end, 0) ||
    shift(end, 1).length !== 10
  )
    return "Enter two valid calendar dates.";
  if (from > end) return "End date must be on or after the start date.";
  return end > shift(from, 89) ? "Choose at most 90 days." : "";
}
export function period(days: number, end = today()) {
  return { from: shift(end, 1 - days), end };
}
