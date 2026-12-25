import { HttpClient } from "@angular/common/http";
import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
} from "@angular/core";
import { Router } from "@angular/router";
import { map } from "rxjs";
import { permissionsFor, type Account, type Permission } from "../navigation";

export const loginUrl = "/api/v1/auth/login";
interface Receipt {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  role: Account["role"];
  staffId: string;
}
interface Session {
  account: Account & { staffId: string };
  token: string;
  expiresAt: number;
}

@Injectable({ providedIn: "root" })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  readonly #session = signal<Session | null>(null);
  private timer?: number;
  private readonly expired = signal(false);
  readonly sessionExpired = this.expired.asReadonly();
  readonly currentUser = computed(() => this.#session()?.account ?? null);
  readonly currentRole = computed(() => this.currentUser()?.role);
  readonly isAuthenticated = computed(() => !!this.currentUser());
  readonly permissions = computed(() => permissionsFor(this.currentRole()));
  constructor() {
    const lifecycle = new AbortController();
    const check = () => this.check();
    document.addEventListener("visibilitychange", check, {
      signal: lifecycle.signal,
    });
    window.addEventListener("pageshow", check, { signal: lifecycle.signal });
    inject(DestroyRef).onDestroy(() => {
      lifecycle.abort();
      clearTimeout(this.timer);
    });
  }
  hasPermission(permission: Permission) {
    return this.permissions().includes(permission);
  }
  login(username: string, password: string) {
    username = username.trim().toLowerCase();
    this.expired.set(false);
    return this.http.post<Receipt>(loginUrl, { username, password }).pipe(
      map((receipt) => {
        const { accessToken, expiresIn, role, staffId, tokenType } = receipt;
        if (
          !accessToken ||
          tokenType !== "Bearer" ||
          !Number.isSafeInteger(expiresIn) ||
          expiresIn <= 0 ||
          !staffId ||
          !permissionsFor(role).length
        )
          throw Error("Invalid sign-in response");
        clearTimeout(this.timer);
        const session = {
          token: accessToken,
          expiresAt: Date.now() + expiresIn * 1000,
          account: {
            username,
            staffId,
            role,
            initials: username.slice(0, 2).toUpperCase(),
          },
        };
        this.#session.set(session);
        this.timer = window.setTimeout(
          () => this.invalidate(session.token),
          expiresIn * 1000,
        );
      }),
    );
  }
  check() {
    const session = this.#session();
    if (session && Date.now() >= session.expiresAt)
      this.invalidate(session.token);
    return this.isAuthenticated();
  }
  authorization() {
    return this.check() ? this.#session()?.token : undefined;
  }
  invalidate(token: string) {
    if (token === this.#session()?.token) this.logout(true);
  }
  logout(expired = false) {
    clearTimeout(this.timer);
    this.#session.set(null);
    this.expired.set(expired);
    void this.router.navigateByUrl("/login", { replaceUrl: true });
  }
}
