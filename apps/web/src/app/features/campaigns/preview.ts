import { shift } from "../../core/calendar";
const tunis = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Tunis",
  timeZoneName: "longOffset",
  hour: "2-digit",
  hourCycle: "h23",
  minute: "2-digit",
});
function offset(at: number) {
  const name = tunis
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")?.value;
  return name === "GMT" ? "Z" : name?.slice(3);
}
// Resolve the local clock against both sides of a possible offset change.
// Reject skipped or ambiguous wall times rather than choosing an instant silently.
function instant(day: string, time: string) {
  const wall = day + "T" + time + ":00",
    base = Date.parse(wall + "Z");
  if (!Number.isFinite(base)) return null;
  const offsets = new Set([offset(base - 86400000), offset(base + 86400000)]);
  const matches = [...offsets].flatMap((zone) => {
    if (!zone) return [];
    const at = Date.parse(wall + zone);
    return Number.isFinite(at) && offset(at) === zone
      ? [new Date(at).toISOString()]
      : [];
  });
  return matches.length === 1 ? matches[0] : null;
}
export function preview(day: string, time: string) {
  if (!day || shift(day, 0) !== day || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    return null;
  const requestedAt = instant(day, time),
    late = time >= "22:00",
    quiet = late || time < "08:00";
  const candidateAt = quiet
    ? instant(late ? shift(day, 1) : day, "08:00")
    : requestedAt;
  return requestedAt && candidateAt
    ? { requestedAt, candidateAt, quiet }
    : null;
}
