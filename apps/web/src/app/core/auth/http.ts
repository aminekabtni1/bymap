import {
  HttpErrorResponse,
  type HttpInterceptorFn,
} from "@angular/common/http";
import { inject } from "@angular/core";
import { tap } from "rxjs";
import { AuthService } from "./session";
import { protectedUrl } from "./trust";
export const bearer: HttpInterceptorFn = (request, next) => {
  if (
    request.headers.has("Authorization") ||
    !protectedUrl(request.url, location.href)
  )
    return next(request);
  const auth = inject(AuthService);
  const token = auth.authorization();
  if (!token) return next(request);
  return next(
    request.clone({ setHeaders: { Authorization: "Bearer " + token } }),
  ).pipe(
    tap({
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 401)
          auth.invalidate(token);
      },
    }),
  );
};
export function retryDelay(error: unknown) {
  if (!(error instanceof HttpErrorResponse) || error.status !== 429) return 0;
  const value = error.headers.get("Retry-After");
  if (!value) return 0;
  const ms = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}
export function feedback(error: unknown, login = false) {
  const status = error instanceof HttpErrorResponse ? error.status : null;
  switch (status) {
    case 0:
      return "Unable to connect to the server. Check your connection and try again.";
    case 400:
    case 401:
      return login
        ? "Incorrect username or password."
        : "Your session has expired. Please sign in again.";
    case 403:
      return "You do not have permission to access this information.";
    case 429: {
      const seconds = Math.ceil(retryDelay(error) / 1000);
      return (
        (login ? "Too many sign-in attempts." : "Too many requests.") +
        (seconds
          ? " Try again in " + seconds + " seconds."
          : " Please try again later.")
      );
    }
    default:
      return "The service is temporarily unavailable. Please try again.";
  }
}
