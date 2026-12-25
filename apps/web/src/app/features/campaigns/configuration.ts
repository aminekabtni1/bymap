import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  input,
  computed,
  DestroyRef,
} from "@angular/core";
import { Router } from "@angular/router";
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from "@angular/forms";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { HttpErrorResponse } from "@angular/common/http";
import {
  LucideClock3,
  LucideMapPin,
  LucideCalendarClock,
  LucideUsers,
} from "@lucide/angular";
import { timer } from "rxjs";
import { retryDelay } from "../../core/auth/http";
import { received } from "../../core/reference";
import { Card, Alert, Badge } from "../../shared/ui/display";
import { Button } from "../../shared/ui/button";
import { CampaignApi, failure, type Input } from "./campaigns.api";
import { preview } from "./preview";
import type { Places } from "./campaigns";
@Component({
  selector: "app-configuration",
  imports: [
    ReactiveFormsModule,
    LucideClock3,
    LucideMapPin,
    LucideCalendarClock,
    LucideUsers,
    Card,
    Alert,
    Badge,
    Button,
  ],
  templateUrl: "./configuration.html",
  styleUrl: "./configuration.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Configuration {
  readonly places = input.required<Places>();
  private readonly router = inject(Router);
  private readonly api = inject(CampaignApi);
  private readonly destroy = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);
  readonly form = this.fb.group({
    title: [
      "",
      [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(120),
      ],
    ],
    targetType: this.fb.control<"city" | "zone">("city"),
    cityId: ["", Validators.required],
    zoneId: "",
    day: ["", Validators.required],
    time: ["", Validators.required],
  });
  readonly values = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });
  readonly zones = computed(() =>
    this.places().zones.filter((z) => z.cityId === this.values().cityId),
  );
  readonly location = computed(() => {
    const v = this.values(),
      names = this.places().names;
    return [
      v.targetType === "zone" ? names.get(v.zoneId ?? "") : null,
      names.get(v.cityId ?? ""),
    ]
      .filter(Boolean)
      .join(", ");
  });
  readonly slot = computed(() =>
    preview(this.values().day ?? "", this.values().time ?? ""),
  );
  readonly format = received;
  readonly error = signal("");
  readonly busy = signal(false);
  readonly waiting = signal(false);
  readonly uncertain = signal(false);
  private pending?: { key: string; body: Input };
  constructor() {
    const reset = () =>
      this.form.controls.zoneId.reset("", { emitEvent: false });
    this.form.controls.cityId.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(reset);
    this.form.controls.targetType.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(reset);
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.pending = undefined;
      this.uncertain.set(false);
      this.error.set("");
    });
  }
  submit() {
    if (this.busy() || this.waiting()) return;
    const { title, targetType, cityId, zoneId } = this.form.getRawValue(),
      targetId = targetType === "zone" ? zoneId : cityId,
      slot = this.slot();
    this.form.markAllAsTouched();
    if (this.form.controls.title.invalid) {
      this.error.set("Enter a campaign title of 1–120 characters.");
      return;
    }
    if (!cityId || !targetId) {
      this.error.set("Select a " + targetType + ".");
      return;
    }
    if (
      !slot ||
      (!this.pending && Date.parse(slot.requestedAt) <= Date.now())
    ) {
      this.error.set("Choose a valid future date and time in Africa/Tunis.");
      return;
    }
    this.pending ??= {
      key: crypto.randomUUID(),
      body: {
        title: title.trim(),
        targetType,
        targetId,
        requestedAt: slot.requestedAt,
      },
    };
    this.busy.set(true);
    this.error.set("");
    this.api
      .create(this.pending.body, this.pending.key)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (receipt) => {
          void this.router
            .navigate(["/campaigns", receipt.campaignId])
            .then(() => window.scrollTo(0, 0));
        },
        error: (e: unknown) => {
          this.busy.set(false);
          const uncertain =
            !(e instanceof HttpErrorResponse) ||
            !e.status ||
            e.status >= 500 ||
            e.status === 408;
          this.uncertain.set(uncertain);
          this.error.set(
            uncertain
              ? "The result is unconfirmed. Retry unchanged to recover the same simulation. Editing starts a new request."
              : failure(e),
          );
          const delay = retryDelay(e);
          if (delay) {
            this.waiting.set(true);
            timer(delay)
              .pipe(takeUntilDestroyed(this.destroy))
              .subscribe(() => this.waiting.set(false));
          }
        },
      });
  }
}
