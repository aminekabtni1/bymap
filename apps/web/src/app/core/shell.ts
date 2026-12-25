import { AccountMenu } from "./account";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
  HostListener,
} from "@angular/core";
import { NgTemplateOutlet } from "@angular/common";
import { RouterOutlet } from "@angular/router";
import {
  LucidePanelLeft,
  LucideShieldCheck,
  LucideChartNoAxesCombined,
  LucideHistory,
  LucideMegaphone,
  LucideBlocks,
  LucideX,
} from "@lucide/angular";
import { Button } from "../shared/ui/button";
import {
  navigation,
  type Permission,
  type Item,
  type Account,
} from "./navigation";
const key = "bymap.sidebar.collapsed";
function preference() {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}
@Component({
  selector: "app-shell",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Button,
    RouterOutlet,
    NgTemplateOutlet,
    LucidePanelLeft,
    LucideShieldCheck,
    LucideChartNoAxesCombined,
    LucideHistory,
    LucideMegaphone,
    LucideBlocks,
    LucideX,
    AccountMenu,
  ],
  templateUrl: "./shell.html",
  styleUrl: "./shell.scss",
  host: { "[class.compact]": "collapsed()" },
})
export class Shell {
  readonly permissions = input.required<readonly Permission[]>();
  readonly extra = input<readonly Item[]>([]);
  readonly active = input.required<string>();
  readonly account = input<Account>();
  readonly logout = output<void>();
  readonly navigate = output<Item>();
  readonly items = computed(() => [
    ...navigation.filter((item) =>
      this.permissions().includes(item.permission),
    ),
    ...this.extra(),
  ]);
  readonly collapsed = signal(preference());
  readonly mobile = signal(matchMedia("(max-width:1023px)").matches);
  readonly drawer = viewChild.required<ElementRef<HTMLDialogElement>>("drawer");
  @HostListener("window:resize") resize() {
    this.mobile.set(matchMedia("(max-width:1023px)").matches);
    if (!this.mobile()) this.drawer().nativeElement.close();
  }
  toggle() {
    if (this.mobile()) {
      this.drawer().nativeElement.showModal();
      return;
    }
    this.collapsed.update((value) => !value);
    try {
      localStorage.setItem(key, String(this.collapsed()));
    } catch {
      /* Session-only layout when storage is blocked. */
    }
  }
  select(item: Item) {
    this.drawer().nativeElement.close();
    this.navigate.emit(item);
  }
}
