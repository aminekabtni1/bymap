import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from "@angular/forms";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";
import { finalize, timer } from "rxjs";
import {
  LucideUser,
  LucideLockKeyhole,
  LucideEye,
  LucideEyeOff,
  LucideArrowRight,
  LucideShieldCheck,
} from "@lucide/angular";
import { Button } from "../../shared/ui/button";
import { Alert } from "../../shared/ui/display";
import { AuthService } from "../../core/auth/session";
import { feedback, retryDelay } from "../../core/auth/http";
import { destination } from "../../core/auth/guards";
@Component({
  imports: [
    ReactiveFormsModule,
    Button,
    Alert,
    LucideUser,
    LucideLockKeyhole,
    LucideEye,
    LucideEyeOff,
    LucideArrowRight,
    LucideShieldCheck,
  ],
  templateUrl: "./login.html",
  styleUrl: "./login.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly userField =
    viewChild.required<ElementRef<HTMLInputElement>>("userField");
  private readonly passField =
    viewChild.required<ElementRef<HTMLInputElement>>("passField");
  readonly pending = signal(false);
  readonly waiting = signal(false);
  readonly visible = signal(false);
  readonly expired = this.auth.sessionExpired;
  readonly message = signal("");
  readonly username = new FormControl("", {
    nonNullable: true,
    validators: [
      Validators.required,
      Validators.pattern(/\S/),
      Validators.maxLength(80),
    ],
  });
  readonly password = new FormControl("", {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(256)],
  });
  readonly form = new FormGroup({
    username: this.username,
    password: this.password,
  });
  submit() {
    if (this.pending() || this.waiting()) return;
    this.message.set("");
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      (this.username.invalid
        ? this.userField()
        : this.passField()
      ).nativeElement.focus();
      return;
    }
    this.pending.set(true);
    this.visible.set(false);
    this.auth
      .login(this.username.value, this.password.value)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: () => {
          this.password.reset();
          void this.router.navigateByUrl(
            destination(this.route.snapshot.queryParamMap.get("returnUrl")),
            { replaceUrl: true },
          );
        },
        error: (error: unknown) => {
          this.password.reset();
          this.message.set(feedback(error, true));
          const delay = retryDelay(error);
          if (delay) {
            this.waiting.set(true);
            timer(delay)
              .pipe(takeUntilDestroyed(this.destroy))
              .subscribe(() => {
                this.waiting.set(false);
                this.message.set("");
              });
          }
          this.passField().nativeElement.focus();
        },
      });
  }
}
