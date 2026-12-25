import { toSignal } from "@angular/core/rxjs-interop";
import { map } from "rxjs";
import { Component, ChangeDetectionStrategy, inject } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import { Heading, Alert, Badge } from "../../shared/ui/display";
import { Button } from "../../shared/ui/button";
import { Geography } from "../../core/reference";
import { ReadState } from "../../core/read-state";
import { CampaignApi } from "./campaigns.api";
import { Configuration } from "./configuration";
import { Plan } from "./plan";
export interface Places {
  cities: { id: string; name: string }[];
  zones: { id: string; name: string; cityId: string }[];
  names: Map<string, string>;
}
@Component({
  imports: [Heading, Alert, Badge, Configuration, Plan, Button],
  providers: [CampaignApi],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-heading
      heading="Campaigns"
      description="Plan targeted notifications and review audience eligibility."
      ><ui-badge tone="accent">Simulation only</ui-badge></ui-heading
    >
    <p>No real notifications will be sent.</p>
    @if (state.data(); as places) {
      @if (id(); as reference) {
        <app-plan [id]="reference" [places]="places" />
      } @else {
        <app-configuration [places]="places" />
      }
    } @else if (state.error()) {
      <ui-alert tone="danger"
        >{{ state.error() }}
        <button uiButton [disabled]="state.waiting()" (click)="load()">
          Retry
        </button></ui-alert
      >
    } @else {
      <div class="skeleton" role="status" aria-label="Loading locations"></div>
    }`,
  styles: `
    p {
      margin: -10px 0 20px;
      color: var(--accent);
      font-weight: 600;
    }
    .skeleton {
      height: 220px;
    }
  `,
})
export class Campaigns {
  readonly id = toSignal(
    inject(ActivatedRoute).paramMap.pipe(
      map((params) => params.get("campaignId")),
    ),
  );
  readonly state = new ReadState<Places>();
  private readonly geo = inject(Geography);
  constructor() {
    this.load();
  }
  load() {
    this.state.load(this.geo.geography, "Unable to load locations.");
  }
}
