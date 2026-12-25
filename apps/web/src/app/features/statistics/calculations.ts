export interface Counts {
  received: number;
  handled: number;
}
interface Summary extends Counts {
  avgHandlingMs: number | null;
}
interface Bucket extends Summary {
  day: string;
  cityId: string;
}
export interface StatisticsResponse {
  from: string;
  to: string;
  timezone: string;
  totals: Summary;
  rows: Bucket[];
}
export interface Day extends Counts {
  day: string;
}
export function duration(ms: number | null) {
  if (ms === null) return "—";
  const seconds = Math.round(ms / 1000),
    minutes = Math.floor(seconds / 60),
    hours = Math.floor(minutes / 60);
  if (hours >= 24) return Math.floor(hours / 24) + "d " + (hours % 24) + "h";
  if (hours) return hours + "h " + (minutes % 60) + "m";
  return minutes ? minutes + "m " + (seconds % 60) + "s" : seconds + "s";
}
export function aggregate(rows: Bucket[], names: ReadonlyMap<string, string>) {
  const days = new Map<string, Day>(),
    cities = new Map<string, Counts & { elapsed: number }>();
  for (const r of rows) {
    const day = days.get(r.day) ?? { day: r.day, received: 0, handled: 0 };
    const city = cities.get(r.cityId) ?? {
      elapsed: 0,
      received: 0,
      handled: 0,
    };
    for (const target of [day, city]) {
      target.received += r.received;
      target.handled += r.handled;
    }
    city.elapsed += (r.avgHandlingMs ?? 0) * r.handled;
    days.set(r.day, day);
    cities.set(r.cityId, city);
  }
  return {
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    cities: [...cities]
      .map(([id, c]) => ({
        id,
        name: names.get(id) ?? id,
        received: c.received,
        handled: c.handled,
        avgHandlingMs: c.handled ? c.elapsed / c.handled : null,
      }))
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id),
      ),
  };
}
