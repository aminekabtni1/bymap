import { injectAfterView } from "../shared/after-view";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { LucideChevronDown, LucideLogOut } from "@lucide/angular";
import { Badge } from "../shared/ui/display";
import type { Account } from "./navigation";
@Component({
  selector: "app-account",
  imports: [Badge, LucideChevronDown, LucideLogOut],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button
      #trigger
      [attr.aria-expanded]="open()"
      (click)="toggle()"
      (keydown.arrowdown)="$event.preventDefault(); toggle(true)"
    >
      <b class="sr">Account</b><strong>{{ person().initials }}</strong
      ><span>{{ person().username }}</span>
      <ui-badge tone="accent">{{ label }}</ui-badge><svg
        lucideChevronDown
        aria-hidden="true"
      />
    </button>
    @if (open()) {
      <section>
        <b>{{ person().username }}</b><small>{{ label }}</small>
        <button #exit (click)="logout.emit()">
          <svg lucideLogOut aria-hidden="true" />Sign out
        </button>
      </section>
    }`,
  styles: `
    :host {
      position: relative;
      min-width: 0;
    }
    button {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 44px;
      border-radius: var(--radius);
      max-width: 100%;
      font-weight: 600;
    }
    strong {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      color: var(--hover);
      background: var(--active);
    }
    span {
      max-width: 15ch;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    section {
      position: absolute;
      inset-inline-end: 0;
      top: calc(100% + 8px);
      padding: 16px;
      width: min(240px, 90vw);
      border: 1px solid var(--border);
      border-radius: var(--lg);
      background: white;
      box-shadow: var(--elevated);
    }
    small {
      display: block;
      margin-bottom: 10px;
    }
    section button {
      width: 100%;
      padding-inline: 10px;
      background: var(--background);
    }
    button:hover {
      color: var(--primary);
    }
    @media (max-width: 670px) {
      span {
        display: none;
      }
    }
  `,
})
export class AccountMenu {
  private readonly afterView = injectAfterView();
  readonly person = input.required<Account>();
  readonly logout = output<void>();
  readonly open = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly trigger =
    viewChild.required<ElementRef<HTMLButtonElement>>("trigger");
  private readonly exit = viewChild<ElementRef<HTMLButtonElement>>("exit");
  get label() {
    return this.person().role === "admin" ? "Administrator" : "Moderator";
  }
  toggle(show = !this.open()) {
    this.open.set(show);
    if (show)
      this.afterView(() => {
        if (this.open()) this.exit()?.nativeElement.focus();
      });
    else this.trigger().nativeElement.focus();
  }
  @HostListener("document:keydown.escape") escape() {
    if (this.open()) this.toggle(false);
  }
  @HostListener("document:click", ["$event"])
  @HostListener("document:focusin", ["$event"])
  outside(event: Event) {
    if (
      event.target instanceof Node &&
      !this.host.nativeElement.contains(event.target)
    )
      this.open.set(false);
  }
}
