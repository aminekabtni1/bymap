import { HttpErrorResponse } from "@angular/common/http";
import {
  DestroyRef,
  inject,
  Injectable,
  signal,
  computed,
} from "@angular/core";
import { FormControl, Validators } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";

import { retryDelay } from "../../core/auth/http";
import {
  ReportsApi,
  errorCode,
  issue,
  type Action,
  type Command,
  type Detail,
  type Receipt,
} from "./reports.api";

export const options = {
  dismiss: {
    label: "Dismiss report",
    verb: "Dismiss",
    impact: "Keep the post",
    done: "Report dismissed",
  },
  remove: {
    label: "Remove post",
    verb: "Remove post",
    impact: "Remove the post",
    done: "Post removed",
  },
  warn: {
    label: "Warn author",
    verb: "Warn author",
    impact: "Add one warning to the author’s account",
    done: "Author warned",
  },
  suspend: {
    label: "Suspend author",
    verb: "Suspend author",
    impact: "Suspend the author’s account",
    done: "Author suspended",
  },
};
export const quantity = (n: number) => n + " report" + (n === 1 ? "" : "s");
type Attempt = { id: string; body: Command; key: string };
@Injectable()
export class Decision {
  private readonly api = inject(ReportsApi);
  private readonly destroy = inject(DestroyRef);
  private attempt?: Attempt;
  readonly reason = new FormControl("", {
    nonNullable: true,
    validators: [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(500),
    ],
  });
  readonly action = signal<Action | null>(null);
  readonly error = signal("");
  readonly draft = signal("");
  readonly saving = signal(false);
  readonly uncertain = signal(false);
  readonly locked = computed(() => this.saving() || this.uncertain());
  readonly waiting = signal(false);
  readonly conflict = signal("");
  private delay?: number;
  constructor() {
    this.destroy.onDestroy(() => clearTimeout(this.delay));
  }
  reset() {
    this.action.set(null);
    this.reason.reset();
    this.error.set("");
    this.conflict.set("");
    this.draft.set("");
    this.attempt = undefined;
    this.uncertain.set(false);
    this.waiting.set(false);
    clearTimeout(this.delay);
  }
  choose(action: Action) {
    if (this.locked()) return;
    this.error.set("");
    this.action.set(action);
  }
  submit(
    detail: Detail,
    done: (receipt: Receipt) => void,
    refresh: () => void,
  ) {
    const action = this.action();
    if (
      !action ||
      this.reason.invalid ||
      this.saving() ||
      this.waiting() ||
      !detail.allowedActions.includes(action)
    )
      return;
    const id = detail.report.id;
    const body = {
      action,
      reason: this.reason.value.trim(),
      expectedVersion: detail.post.version,
    };
    const last = this.attempt;
    if (
      !last ||
      last.id !== id ||
      last.body.action !== action ||
      last.body.reason !== body.reason ||
      last.body.expectedVersion !== body.expectedVersion
    ) {
      if (this.uncertain()) return;
      this.attempt = { id, body, key: crypto.randomUUID() };
    }
    const attempt = this.attempt;
    if (!attempt) return;
    this.saving.set(true);
    this.error.set("");
    this.api
      .decide(attempt.id, attempt.body, attempt.key)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (receipt) => {
          this.saving.set(false);
          this.reset();
          done(receipt);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          if (status === 409 || status === 404) {
            const text = attempt.body.reason;
            this.reset();
            this.draft.set(text);
            this.conflict.set(
              status === 404
                ? issue(error)
                : errorCode(error) === "IDEMPOTENCY_CONFLICT"
                  ? "This request key belongs to another decision. Check the current state before choosing again."
                  : "This report has already been handled or updated by another moderator.",
            );
            refresh();
            return;
          }
          const delay = retryDelay(error);
          if (delay) {
            this.waiting.set(true);
            this.delay = window.setTimeout(
              () => this.waiting.set(false),
              delay,
            );
          }
          if (!status || status >= 500 || status === 408)
            this.uncertain.set(true);
          this.error.set(
            issue(error) +
              (this.uncertain()
                ? " Outcome unknown. Retry the original decision to confirm it."
                : ""),
          );
        },
      });
  }
}
