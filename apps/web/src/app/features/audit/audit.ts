import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  viewChild,
  ElementRef,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NonNullableFormBuilder, ReactiveFormsModule } from "@angular/forms";
import { Router, ActivatedRoute, RouterLink } from "@angular/router";
import { LucideRefreshCw, LucideX, LucideChevronRight } from "@lucide/angular";
import { Card, Heading, Empty, Alert, Badge } from "../../shared/ui/display";
import { Button } from "../../shared/ui/button";
import { ReadState } from "../../core/read-state";
import { received } from "../../core/reference";
import { AuditApi, type AuditPage, type AuditEvent } from "./audit.api";
import { tones, action, short } from "./presentation";
import { Comparison } from "./comparison";
const defaults = { kind: "", limit: 25, actorId: "" };
@Component({
  imports: [
    RouterLink,
    Card,
    Heading,
    Empty,
    Alert,
    Badge,
    Button,
    Comparison,
    ReactiveFormsModule,
    LucideRefreshCw,
    LucideX,
    LucideChevronRight,
  ],
  providers: [AuditApi],
  templateUrl: "./audit.html",
  styleUrls: ["../filters.scss", "./audit.scss"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Audit {
  readonly action = action;
  readonly short = short;
  readonly tones = tones;
  readonly time = received;
  readonly form = inject(NonNullableFormBuilder).group(defaults);
  readonly state = new ReadState<AuditPage>();
  readonly selected = signal<AuditEvent | null>(null);
  readonly panel = viewChild.required<ElementRef<HTMLDialogElement>>("panel");
  readonly sizes = [10, 25, 50, 100];
  readonly kinds = ["moderation", "access", "campaign"];
  readonly cursors = signal<string[]>([]);
  private readonly api = inject(AuditApi);
  private readonly router = inject(Router);
  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((p) => {
        this.panelSafeClose();
        const kind = p.get("kind") ?? "",
          actorId = p.get("actorId") ?? "",
          limit = Number(p.get("limit"));
        this.form.setValue({
          kind: this.kinds.includes(kind) ? kind : "",
          actorId: /^[a-f0-9]{24}$/.test(actorId) ? actorId : "",
          limit: this.sizes.includes(limit) ? limit : 25,
        });
        this.load([]);
      });
  }
  private panelSafeClose() {
    if (this.selected()) this.panel().nativeElement.close();
  }
  open(e: AuditEvent) {
    this.selected.set(e);
    const dialog = this.panel().nativeElement;
    dialog.showModal();
    dialog.scrollTop = 0;
  }
  apply(actorId = this.form.controls.actorId.value) {
    this.panelSafeClose();
    const { kind, limit } = this.form.getRawValue();
    void this.router.navigate([], {
      queryParams: {
        kind: kind || null,
        limit: limit === 25 ? null : limit,
        actorId: actorId || null,
      },
    });
  }
  clear() {
    this.form.reset();
    this.apply();
    if (this.router.url === "/audit" && this.cursors().length) this.load([]);
  }
  load(stack: string[]) {
    this.cursors.set(stack);
    this.state.load(
      this.api.read(this.form.getRawValue(), stack.at(-1)),
      "This page link expired. Return to the first page.",
    );
  }
  next(cursor: string) {
    this.load([...this.cursors(), cursor]);
  }
}
