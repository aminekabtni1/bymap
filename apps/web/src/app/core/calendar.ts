export function shift(day: string, n: number) {
  const date = new Date(day + "T00:00:00Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== day
  )
    return "";
  date.setUTCDate(date.getUTCDate() + n);
  return date.toISOString().split("T")[0] ?? "";
}
