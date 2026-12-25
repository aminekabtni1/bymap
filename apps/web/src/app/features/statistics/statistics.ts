import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from "@angular/core";
import { ReactiveFormsModule, NonNullableFormBuilder } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { forkJoin, tap } from "rxjs";
import {
  LucideInbox,
  LucideCircleCheck,
  LucideClock3,
  LucideRefreshCw,
} from "@lucide/angular";
import { Geography } from "../../core/reference";
import { ReadState } from "../../core/read-state";
import { Card, Heading, Alert, Empty } from "../../shared/ui/display";
import { Button } from "../../shared/ui/button";
import { period, validate, shift, today } from "./calendar";
import { demoEnd } from "./demo";
import { aggregate, duration, type StatisticsResponse } from "./calculations";
import { StatisticsApi } from "./statistics.api";
import { Trend } from "./trend";
@Component({
  imports: [
    ReactiveFormsModule,
    Card,
    Heading,
    Alert,
    Empty,
    Button,
    Trend,
    LucideInbox,
    LucideCircleCheck,
    LucideClock3,
    LucideRefreshCw,
  ],
  providers: [StatisticsApi],
  templateUrl: "./statistics.html",
  styleUrls: ["../filters.scss", "./statistics.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Statistics {
  private readonly router = inject(Router);
  private readonly api = inject(StatisticsApi);
  private readonly geography = inject(Geography).geography;
  readonly form = inject(NonNullableFormBuilder).group({
    ...period(30),
    cityId: "",
  });
  readonly demo = demoEnd;
  readonly duration = duration;
  readonly invalid = signal("");
  readonly cities = signal<{ id: string; name: string }[]>([]);
  readonly current = signal(this.form.getRawValue());
  readonly state = new ReadState<{
    stats: StatisticsResponse;
    geo: { names: Map<string, string> };
  }>();
  readonly chart = computed(() => {
    const data = this.state.data();
    if (!data) return null;
    const groups = aggregate(data.stats.rows, data.geo.names);
    return {
      ...groups,
      cityName: data.geo.names.get(this.current().cityId),
      totals: data.stats.totals,
      max: Math.max(
        1,
        ...groups.cities.flatMap((c) => [c.received, c.handled]),
      ),
    };
  });
  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((p) => {
        const defaults = period(30);
        const filters = {
          from: p.get("from") ?? defaults.from,
          end: p.has("to") ? shift(p.get("to") ?? "", -1) : defaults.end,
          cityId: p.get("cityId") ?? "",
        };
        this.form.setValue(filters);
        this.current.set(filters);
        this.refresh();
      });
  }
  preset(days: number, end = today(), clear = false) {
    this.form.patchValue({
      ...period(days, end),
      ...(clear ? { cityId: "" } : {}),
    });
    this.apply();
  }
  apply() {
    const { from, end, cityId } = this.form.getRawValue();
    this.invalid.set(validate(from, end));
    if (this.invalid()) return;
    const active = this.current();
    if (
      active.from === from &&
      active.end === end &&
      active.cityId === cityId &&
      !this.state.error()
    )
      return;
    void this.router.navigate([], {
      queryParams: { from, to: shift(end, 1), cityId: cityId || null },
    });
  }
  refresh() {
    const { from, end, cityId } = this.current();
    this.form.setValue(this.current());
    this.invalid.set(
      validate(from, end) ||
        (cityId && !/^[0-9a-f]{24}$/.test(cityId)
          ? "Choose a valid city."
          : ""),
    );
    if (this.invalid()) {
      this.state.clear();
      return;
    }
    this.state.load(
      forkJoin({
        geo: this.geography.pipe(tap((g) => this.cities.set(g.cities))),
        stats: this.api.read(from, shift(end, 1), cityId),
      }),
      "Check the selected dates and city.",
    );
  }
}
