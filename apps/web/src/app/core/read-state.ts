import { signal, inject, DestroyRef } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { type Observable, Subscription, timer } from "rxjs";
import { feedback, retryDelay } from "./auth/http";

export class ReadState<T> {
  readonly data = signal<T | null>(null);
  readonly loading = signal(false);
  readonly error = signal("");
  readonly waiting = signal(false);
  private request = new Subscription();
  constructor() {
    inject(DestroyRef).onDestroy(() => this.request.unsubscribe());
  }
  clear() {
    this.request.unsubscribe();
    this.waiting.set(false);
    this.data.set(null);
    this.error.set("");
    this.loading.set(false);
  }
  load(source: Observable<T>, badRequest: string, missing?: string) {
    this.clear();
    this.loading.set(true);
    this.request = source.subscribe({
      next: (value) => {
        this.data.set(value);
        this.loading.set(false);
      },
      error: (e: unknown) => {
        this.loading.set(false);
        this.error.set(
          e instanceof HttpErrorResponse && e.status === 400
            ? badRequest
            : missing && e instanceof HttpErrorResponse && e.status === 404
              ? missing
              : feedback(e),
        );
        const delay = retryDelay(e);
        if (delay) {
          this.waiting.set(true);
          this.request = timer(delay).subscribe(() => this.waiting.set(false));
        }
      },
    });
  }
}
