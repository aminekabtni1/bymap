import { reportReturn } from "../../features/reports/filters";
import { inject } from "@angular/core";
import { Router, type CanActivateFn } from "@angular/router";
import { AuthService } from "./session";
import type { Permission } from "../navigation";
export const home = "/reports";
export function destination(value: string | null) {
  if (value && /^\/campaigns(\/[a-f0-9]{24})?$/.test(value)) return value;
  if (value && /^\/(stats|audit)(\?[a-zA-Z0-9=&-]*)?$/.test(value)) {
    const url = new URL(value, "https://local.invalid");
    const keys =
      url.pathname === "/stats"
        ? ["from", "to", "cityId"]
        : ["kind", "actorId", "limit"];
    if ([...url.searchParams.keys()].every((k) => keys.includes(k)))
      return value;
  }
  return reportReturn(value);
}
export const guest: CanActivateFn = () =>
  inject(AuthService).check() ? inject(Router).parseUrl(home) : true;
export function requires(permission: Permission): CanActivateFn {
  return (_, state) => {
    const auth = inject(AuthService),
      router = inject(Router);
    if (!auth.check())
      return router.createUrlTree(["/login"], {
        queryParams: { returnUrl: destination(state.url) },
      });
    return auth.hasPermission(permission) || router.parseUrl(home);
  };
}
