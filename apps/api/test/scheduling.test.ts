import { it, expect } from "vitest";
import { Temporal } from "@js-temporal/polyfill";
import {
  adjusted,
  capped,
  windowMs,
} from "../src/modules/campaigns/scheduling.js";
const zone = "Africa/Tunis";
const instant = (local: string) =>
  new Date(
    Temporal.PlainDateTime.from(local).toZonedDateTime(zone).epochMilliseconds,
  );
for (const time of [
  "00:00:00",
  "03:30:00",
  "07:59:59",
  "08:00:00",
  "08:00:01",
  "12:00:00",
  "21:59:59",
  "22:00:00",
  "22:00:01",
  "23:59:59",
]) {
  it("Tunis wall time " + time, () => {
    const expected =
      time < "08"
        ? "2028-01-01T08:00:00"
        : time >= "22"
          ? "2028-01-02T08:00:00"
          : "2028-01-01T" + time;
    const result = adjusted(instant("2028-01-01T" + time));
    expect(result.toISOString()).toBe(instant(expected).toISOString());
    expect(
      Temporal.Instant.fromEpochMilliseconds(+result)
        .toZonedDateTimeISO(zone)
        .toPlainDateTime()
        .toString(),
    ).toBe(expected);
  });
}
it.each([
  ["2027-12-31", "2028-01-01"],
  ["2028-02-28", "2028-02-29"],
  ["2028-02-29", "2028-03-01"],
  ["2028-04-30", "2028-05-01"],
])("rolls %s to %s", (from, to) =>
  expect(adjusted(instant(from + "T22:00")).toISOString()).toBe(
    to + "T07:00:00.000Z",
  ),
);
it.each(["Asia/Tokyo", "America/Chicago", "UTC"])(
  "independent of host %s",
  (tz) => {
    const prev = process.env.TZ;
    try {
      process.env.TZ = tz;
      expect(adjusted(new Date("2027-01-01T21:00:00Z")).toISOString()).toBe(
        "2027-01-02T07:00:00.000Z",
      );
    } finally {
      if (prev === undefined) delete process.env.TZ;
      else process.env.TZ = prev;
    }
  },
);
const cases: [number[], boolean][] = [
  [[], false],
  [[-1], false],
  [[-5, -3], true],
  [[-24, -19], false],
  [[-1439 / 60, -1], true],
  [[-16, -1], true],
  [[2, 6], true],
  [[-12, 12], false],
  [[-11, 12], true],
  [[0], false],
  [[0, 0], true],
  [[24, -24], false],
  [[9, 2, -18], true],
];
it.each(cases)("rolling window for offsets %j", (hours, expected) =>
  expect(
    capped(
      0,
      hours.map((h) => h * 3600000),
    ),
  ).toBe(expected),
);
it("checks the shifted slot against future plans", () => {
  const start = instant("2028-01-01T23:30"),
    slots = ["09", "16"].map((h) => +instant("2028-01-02T" + h + ":00"));
  expect(capped(+adjusted(start), slots)).toBe(true);
});
it("matches independently counted half-open windows on valid schedules", () => {
  let seed = 1987;
  const next = () => (seed = (seed * 16807) % 2147483647);
  for (let run = 0; run < 100; run++) {
    const history: number[] = [];
    for (let i = 0; i < 30; i++) {
      const candidate = (next() % 168) * 3600000;
      const all = [...history, candidate],
        invalid = all.some(
          (start) =>
            all.filter((t) => t >= start && t < start + windowMs).length > 2,
        );
      expect(capped(candidate, history)).toBe(invalid);
      if (!invalid) history.push(candidate);
    }
  }
});
