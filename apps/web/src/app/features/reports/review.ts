import { injectAfterView } from "../../shared/after-view";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from "@angular/core";
import { ReactiveFormsModule } from "@angular/forms";
import {
  LucideX,
  LucideMapPin,
  LucideTrash2,
  LucideCircleCheck,
  LucideTriangleAlert,
  LucideUserX,
} from "@lucide/angular";
import { AuthService } from "../../core/auth/session";
import { canModerate } from "../../core/navigation";
import { Badge, Alert } from "../../shared/ui/display";
import { Button } from "../../shared/ui/button";
import { Decision, options, quantity } from "./decision";
import {
  received,
  reasons,
  statuses,
  type Detail,
  type Receipt,
  type Action,
} from "./reports.api";

@Component({
  selector: "app-review",
  imports: [
    ReactiveFormsModule,
    Badge,
    Alert,
    Button,
    LucideX,
    LucideMapPin,
    LucideTrash2,
    LucideCircleCheck,
    LucideTriangleAlert,
    LucideUserX,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: "./review.html",
  styleUrl: "./review.scss",
})
export class Review {
  private readonly afterView = injectAfterView();
  readonly data = input.required<Detail | null>();
  readonly names = input.required<Map<string, string>>();
  readonly error = input.required<string>();
  readonly dismiss = output<void>();
  readonly retry = output<void>();
  readonly conflict = output<void>();
  readonly done = output<Receipt>();
  readonly decision = inject(Decision);
  private readonly auth = inject(AuthService);
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>("field");
  readonly allowed = computed(() => {
    const item = this.data();
    return item?.report.status === "open"
      ? item.allowedActions.filter((action) =>
          canModerate(this.auth.currentRole(), action),
        )
      : [];
  });
  readonly initials = computed(() =>
    this.data()
      ?.author.alias.split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0])
      .join("")
      .toUpperCase(),
  );
  readonly received = received;
  readonly reasons = reasons;
  readonly statuses = statuses;
  readonly options = options;
  readonly quantity = quantity;
  choose(action: Action) {
    this.decision.choose(action);
    this.afterView(() => {
      const field = this.field()?.nativeElement;
      field?.focus({ preventScroll: true });
      field?.form?.scrollIntoView({ block: "nearest" });
    });
  }
  submit() {
    const item = this.data(),
      action = this.decision.action();
    if (item && action && this.allowed().includes(action))
      this.decision.submit(
        item,
        (receipt) => this.done.emit(receipt),
        () => this.conflict.emit(),
      );
  }
}
