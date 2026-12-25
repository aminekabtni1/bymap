import { injectAfterView } from "../../shared/after-view";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  computed,
  viewChild,
  ElementRef,
  HostListener,
} from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { FormsModule } from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { forkJoin, Subscription, timer } from "rxjs";
import {
  LucideInbox,
  LucideRefreshCw,
  LucideChevronLeft,
  LucideChevronRight,
  LucideChevronsLeft,
  LucideRotateCcw,
} from "@lucide/angular";
import { retryDelay } from "../../core/auth/http";
import { Badge, Card, Empty, Alert, Heading } from "../../shared/ui/display";
import { Button } from "../../shared/ui/button";
import {
  ReportsApi,
  reasons,
  statuses,
  received,
  issue,
  errorCode,
  type Report,
  type Receipt,
  type Filters,
  type Detail,
} from "./reports.api";
import { Decision, options, quantity } from "./decision";
import { defaults, parseFilters, query } from "./filters";
import { Review } from "./review";
@Component({
  imports: [
    FormsModule,
    Heading,
    Badge,
    Button,
    Card,
    Empty,
    Alert,
    LucideInbox,
    LucideRefreshCw,
    LucideChevronLeft,
    LucideChevronRight,
    LucideChevronsLeft,
    LucideRotateCcw,
    Review,
  ],
  providers: [ReportsApi, Decision],
  templateUrl: "./queue.html",
  styleUrl: "./queue.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Queue {
  private readonly afterView = injectAfterView();
  readonly decision = inject(Decision);
  private readonly api = inject(ReportsApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  readonly filters = signal(defaults);
  readonly reasons = Object.entries(reasons);
  readonly statuses = Object.entries(statuses);
  readonly cities = signal<{ id: string; name: string }[]>([]);
  readonly names = signal(new Map<string, string>());
  readonly limit = signal(25);
  readonly history = signal([""]);
  readonly position = computed(() => this.history().length);
  readonly next = signal<string | null>(null);
  readonly rows = signal<Report[]>([]);
  readonly loading = signal(false);
  readonly error = signal("");
  readonly waiting = signal(false);
  readonly notice = signal("");
  readonly success = signal("");
  readonly selected = signal("");
  readonly detail = signal<Detail | null>(null);
  readonly detailError = signal("");
  readonly panel = viewChild.required<ElementRef<HTMLDialogElement>>("panel");
  readonly received = received;
  readonly categories = reasons;
  readonly labels = statuses;
  private pageRequest?: Subscription;
  private detailRequest?: Subscription;
  private readonly narrow = matchMedia("(max-width:1199px)");
  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.filters.set(parseFilters(params));
      this.first();
    });
  }
  filter(key: keyof Filters, value: string) {
    this.change(
      parseFilters(new URLSearchParams({ ...this.filters(), [key]: value })),
    );
  }
  change(filters = defaults) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: query(filters),
    });
  }
  first() {
    this.page([""]);
  }
  page(stack: string[], keepPanel = false, focus = false) {
    if (!keepPanel && !this.decision.locked()) this.close(false);
    if (!keepPanel && !this.decision.locked() && this.rows().length)
      window.scrollTo(0, 0);
    this.pageRequest?.unsubscribe();
    this.loading.set(true);
    this.error.set("");
    this.notice.set("");
    if (!focus) this.success.set("");
    this.pageRequest = forkJoin({
      geo: this.api.geography,
      page: this.api.page(this.filters(), this.limit(), stack.at(-1) ?? ""),
    })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ geo, page }) => {
          if (!page.items.length && stack.length > 1) {
            this.page([""], keepPanel, focus);
            return;
          }
          this.history.set(stack);
          this.next.set(page.nextCursor);
          this.cities.set(geo.cities);
          this.names.set(geo.names);
          this.rows.set(page.items);
          this.loading.set(false);
          if (focus)
            this.afterView(() => {
              (
                document.querySelector<HTMLElement>("tbody button") ??
                document.getElementById("queue-top")
              )?.focus();
            });
        },
        error: (e: unknown) => {
          if (stack.length > 1 && errorCode(e) === "INVALID_CURSOR") {
            this.page([""], keepPanel, focus);
            this.notice.set("The page link expired. Showing the first page.");
            return;
          }
          this.loading.set(false);
          this.error.set(issue(e));
          this.rows.set([]);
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
  forward() {
    const cursor = this.next();
    if (cursor && !this.loading()) this.page([...this.history(), cursor]);
  }
  previous() {
    if (this.position() > 1 && !this.loading())
      this.page(this.history().slice(0, -1));
  }
  resize(value: string) {
    this.limit.set(Number(value));
    this.first();
  }
  open(id: string) {
    if (this.decision.locked() || this.selected() === id) return;
    this.decision.reset();
    this.success.set("");
    this.selected.set(id);
    this.read();
    this.showPanel();
    const panel = this.panel().nativeElement;
    panel.scrollTop = 0;
    this.afterView(() => {
      if (this.selected() !== id) return;
      if (!this.narrow.matches)
        document
          .getElementById("review-" + id)
          ?.closest("tr")
          ?.scrollIntoView({ block: "nearest" });
      panel.querySelector("button")?.focus({ preventScroll: true });
    });
  }
  @HostListener("window:resize") showPanel() {
    if (!this.selected()) return;
    const panel = this.panel().nativeElement;
    if (panel.open && panel.matches(":modal") === this.narrow.matches) return;
    panel.close();
    if (this.narrow.matches) panel.showModal();
    else panel.open = true;
  }
  read() {
    this.detailRequest?.unsubscribe();
    this.detail.set(null);
    this.detailError.set("");
    this.detailRequest = this.api
      .detail(this.selected())
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (data) => this.detail.set(data),
        error: (e: unknown) => this.detailError.set(issue(e)),
      });
  }
  @HostListener("document:keydown.escape")
  escape() {
    if (this.selected()) this.close();
  }
  close(restore = true) {
    const id = this.selected();
    if (!id || this.decision.locked()) return;
    this.detailRequest?.unsubscribe();
    this.selected.set("");
    this.detail.set(null);
    this.decision.reset();
    this.panel().nativeElement.close();
    if (restore)
      this.afterView(() =>
        (
          document.getElementById("review-" + id) ??
          document.getElementById("queue-top")
        )?.focus(),
      );
  }
  conflict() {
    this.panel().nativeElement.scrollTop = 0;
    this.read();
    this.page([""], true);
  }
  complete(result: Receipt) {
    this.success.set(
      options[result.action].done +
        ". " +
        quantity(result.closedCount) +
        " closed.",
    );
    this.page([""], false, true);
  }
}
