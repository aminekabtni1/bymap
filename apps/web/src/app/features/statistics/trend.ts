import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
} from "@angular/core";
import type { Day } from "./calculations";
import { label } from "./calendar";
@Component({
  selector: "app-trend",
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./trend.html",
  styleUrl: "./trend.scss",
})
export class Trend {
  readonly days = input.required<Day[]>();
  readonly label = label;
  readonly hover = signal<number | null>(null);
  readonly scale = computed(() =>
    Math.max(
      1,
      Math.ceil(
        Math.max(...this.days().flatMap((d) => [d.received, d.handled])) / 4,
      ),
    ),
  );
  readonly points = computed(() => {
    const series = (key: "received" | "handled") =>
      this.days().map((day, i) => ({
        x: this.percent(i),
        y: 100 - (day[key] * 25) / this.scale(),
      }));
    return (["handled", "received"] as const).map((key) => {
      const dots = series(key);
      return { key, dots, line: dots.map((d) => d.x + "," + d.y).join(" ") };
    });
  });
  readonly ticks = computed(() => {
    const last = this.days().length - 1,
      n = Math.min(last, 6);
    return Array.from({ length: n + 1 }, (_, i) =>
      Math.round((i * last) / (n || 1)),
    );
  });
  percent(i: number) {
    const last = this.days().length - 1;
    return last ? (100 * i) / last : 50;
  }
  move(event: PointerEvent, plot: HTMLElement) {
    const rect = plot.getBoundingClientRect();
    this.hover.set(
      Math.round(
        ((event.clientX - rect.left) / rect.width) * (this.days().length - 1),
      ),
    );
  }
}
