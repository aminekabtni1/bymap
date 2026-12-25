import { HttpClient } from "@angular/common/http";
import { inject, Injectable } from "@angular/core";
import { map, shareReplay } from "rxjs";
interface Place {
  id: string;
  name: string;
}
const clock = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Africa/Tunis",
});
export const received = (iso: string) => clock.format(new Date(iso));
@Injectable()
export class Geography {
  private readonly http = inject(HttpClient);
  readonly geography = this.http
    .get<{ cities: Place[]; zones: (Place & { cityId: string })[] }>(
      "/api/v1/geography",
    )
    .pipe(
      map(({ cities, zones }) => ({
        cities,
        zones,
        names: new Map([...cities, ...zones].map((p) => [p.id, p.name])),
      })),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
}
export function short(id: string) {
  return id.slice(0, 4) + "…" + id.slice(-6);
}
