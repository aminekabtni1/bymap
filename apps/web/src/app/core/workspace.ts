import {
  Component,
  ChangeDetectionStrategy,
  inject,
  computed,
} from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import { filter, map } from "rxjs";
import { toSignal } from "@angular/core/rxjs-interop";
import { Shell } from "./shell";
import { Geography } from "./reference";
import { AuthService } from "./auth/session";
import { navigation, type Item } from "./navigation";
@Component({
  imports: [Shell],
  providers: [Geography],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (auth.currentUser(); as person) {
    <app-shell
      [account]="person"
      [permissions]="links()"
      [active]="active()"
      (navigate)="go($event)"
      (logout)="auth.logout()"
    />
  }`,
})
export class Workspace {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  readonly links = this.auth.permissions;
  readonly active = computed(
    () =>
      navigation.find(
        (n) => "path" in n && n.path === "/" + this.url().split(/[/?#]/)[1],
      )?.label ?? "Moderation",
  );
  go(item: Item) {
    if ("path" in item && item.label !== this.active())
      void this.router.navigateByUrl(item.path);
    document.getElementById("content")?.focus();
    window.scrollTo(0, 0);
  }
}
