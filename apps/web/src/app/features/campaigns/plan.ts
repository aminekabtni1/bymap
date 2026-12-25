import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  input,
  computed,
  type OnChanges,
} from "@angular/core";
import { Router } from "@angular/router";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { Card, Alert, Badge, Empty } from "../../shared/ui/display";
import { Button } from "../../shared/ui/button";
import { ReadState } from "../../core/read-state";
import { received, short } from "../../core/reference";
import { CampaignApi, type Page } from "./campaigns.api";
import type { Places } from "./campaigns";
@Component({
  selector: "app-plan",
  imports: [Card, Alert, Badge, Button, Empty, ReactiveFormsModule],
  templateUrl: "./plan.html",
  styleUrl: "./plan.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Plan implements OnChanges {
  readonly id = input.required<string>();
  readonly places = input.required<Places>();
  private readonly api = inject(CampaignApi);
  private readonly router = inject(Router);
  readonly state = new ReadState<Page>();
  readonly format = received;
  readonly short = short;
  readonly limit = new FormControl(10, { nonNullable: true });
  readonly stack = signal<string[]>([]);
  readonly share = computed(() => {
    const p = this.state.data()?.plan;
    return p?.audience ? (p.scheduled / p.audience) * 100 : 0;
  });
  readonly target = computed(() => {
    const p = this.state.data()?.plan;
    if (!p) return "";
    const geo = this.places(),
      city = geo.zones.find((z) => z.id === p.targetId)?.cityId;
    return [
      geo.names.get(p.targetId) ?? p.targetId,
      city ? geo.names.get(city) : null,
    ]
      .filter(Boolean)
      .join(", ");
  });
  ngOnChanges() {
    this.load([]);
  }
  load(stack: string[]) {
    this.stack.set(stack);
    if (!/^[a-f0-9]{24}$/.test(this.id())) {
      this.state.clear();
      this.state.error.set("Invalid campaign reference.");
      return;
    }
    this.state.load(
      this.api.page(this.id(), this.limit.value, stack.at(-1)),
      "Page link expired. Start from the first page.",
      "Simulation not found.",
    );
  }
  next(cursor: string) {
    this.load([...this.stack(), cursor]);
  }
  another() {
    void this.router
      .navigateByUrl("/campaigns")
      .then(() => window.scrollTo(0, 0));
  }
}
