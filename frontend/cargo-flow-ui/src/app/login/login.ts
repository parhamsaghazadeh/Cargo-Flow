import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../auth/auth.service';

const ERROR_TEXT = {
  unreachable: 'اتصال به سرور برقرار نشد. لطفاً از در دسترس بودن سرویس‌ها مطمئن شوید و دوباره تلاش کنید.',
  invalidCredentials: 'نام کاربری یا رمز عبور صحیح نیست.',
  duplicate: 'این نام کاربری یا ایمیل قبلاً ثبت شده است.',
  notFound: 'مورد مورد نظر پیدا نشد.',
  invalidInput: 'اطلاعات واردشده معتبر نیست.',
  serverError: 'سرور در حال حاضر در دسترس نیست. لطفاً کمی بعد تلاش کنید.',
  generic: 'عملیات انجام نشد. لطفاً دوباره تلاش کنید.',
} as const;

const FIELD_LABELS: Record<string, string> = {
  username: 'نام کاربری',
  firstName: 'نام',
  lastName: 'نام خانوادگی',
  email: 'ایمیل',
  password: 'رمز عبور',
  phone: 'تلفن',
  age: 'سن',
  role: 'نقش',
};

/**
 * The three signup password rules (Requirement 2). Shared by the live
 * strength indicator AND the Angular form validator, so the meter can never
 * drift from what actually blocks submission.
 *  (a) length >= 8 (passwords longer than 8 are allowed)
 *  (b) mixed case: /[a-z]/ and /[A-Z]/
 *  (c) at least one special character: /[^A-Za-z0-9]/
 */
const PASSWORD_RULES = [
  { test: (v: string) => v.length >= 8, label: 'حداقل ۸ کاراکتر' },
  { test: (v: string) => /[a-z]/.test(v) && /[A-Z]/.test(v), label: 'حروف کوچک و بزرگ' },
  { test: (v: string) => /[^A-Za-z0-9]/.test(v), label: 'کاراکتر خاص' },
] as const;

/**
 * Angular validator enforcing the exact 3 rules above; submit stays blocked
 * until all three pass. Example: 'Parham86sa@' (11 chars) passes all three.
 */
function passwordStrengthValidator(control: AbstractControl): ValidationErrors | null {
  const value: string = control.value ?? '';
  if (!value) {
    return null; // empty → Validators.required already reports it
  }
  const failing = PASSWORD_RULES.filter((rule) => !rule.test(value)).map((rule) => rule.label);
  return failing.length === 0 ? null : { passwordStrength: failing };
}

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login implements OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  constructor() {
    const roleParam = this.route.snapshot.queryParamMap.get('role');
    if (roleParam === 'DRIVER' || roleParam === 'CUSTOMER') {
      this.authService.setSelectedRole(roleParam);
    }

    // Mirror the password control into the signal the strength meter reads.
    // Runs after field initializers, so the form exists and the initial value
    // is seeded too (fixes the stale frozen-red bars: see passwordValue).
    const control = this.signupForm.get('password');
    this.passwordValue.set(control?.value ?? '');
    this.passwordSub = control?.valueChanges.subscribe((value) => {
      this.passwordValue.set(typeof value === 'string' ? value : '');
    });
  }

  protected readonly mode = signal<'login' | 'signup'>(
    this.route.snapshot.queryParamMap.get('role') === 'DRIVER' ||
      this.route.snapshot.queryParamMap.get('role') === 'CUSTOMER'
      ? 'signup'
      : 'login',
  );
  protected readonly showPassword = signal(false);
  protected readonly showConfirmPassword = signal(false);
  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);

  /**
   * Requirement 1 — live 3-rule password evaluation for the strength meter.
   *
   * BUG FIX: `passwordRules` used to read `signupForm.get('password').value`
   * directly inside a computed. `FormControl.value` is a plain property, not
   * a signal — so the computed registered NO reactive dependency on the form
   * value. Angular evaluates such a computed once, caches the all-unmet
   * result, and nothing (typing, valueChanges, blur) ever invalidates it:
   * the three bars stayed frozen red forever — `Parham86sa@` never turned
   * them green.
   *
   * Fix: the password value is mirrored into an explicit signal via
   * `valueChanges` in the constructor (class-field initializers run before
   * the constructor body, so the form is fully built by then; the initial
   * value is seeded there too). Every keystroke sets `passwordValue` →
   * invalidates `passwordRules` → the bars re-render under OnPush/change
   * detection. No stale value, no blur-only update.
   */
  protected readonly passwordValue = signal('');
  private readonly passwordSub?: Subscription;

  protected readonly passwordRules = computed(() => {
    const value = this.passwordValue();
    return PASSWORD_RULES.map((rule) => ({ met: rule.test(value), label: rule.label }));
  });

  protected readonly loginForm = this.fb.nonNullable.group({
    identifier: ['', Validators.required],
    password: ['', Validators.required],
  });

  protected readonly signupForm = this.fb.nonNullable.group(
    {
      firstName: ['', Validators.required],
      lastName: ['', Validators.required],
      username: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      phone: ['', [Validators.required, Validators.minLength(9)]],
      age: ['', [Validators.required, Validators.min(18), Validators.max(120)]],
      password: ['', [Validators.required, passwordStrengthValidator]],
      confirmPassword: ['', Validators.required],
    },
    { validators: Login.mustMatch('password', 'confirmPassword') },
  );

  private timer?: ReturnType<typeof setTimeout>;

  ngOnDestroy(): void {
    this.passwordSub?.unsubscribe();
    if (this.timer) {
      clearTimeout(this.timer);
    }
  }

  protected togglePasswordVisibility(): void {
    this.showPassword.update((value) => !value);
  }

  protected toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.update((value) => !value);
  }

  protected setMode(mode: 'login' | 'signup'): void {
    this.mode.set(mode);
    this.errorMessage.set(null);
    this.successMessage.set(null);
  }

  protected async onLogin(): Promise<void> {
    if (this.loginForm.invalid || this.submitting()) {
      return;
    }
    const identifier = this.loginForm.get('identifier')?.value ?? '';
    const password = this.loginForm.get('password')?.value ?? '';
    this.submitting.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    try {
      await this.authService.loginWithPassword(identifier, password);
      this.authService.setLoginSuccess();
      this.successMessage.set('ورود با موفقیت انجام شد');
      const roleParam = this.route.snapshot.queryParamMap.get('role');
      this.timer = setTimeout(() => {
        if (roleParam === 'DRIVER') {
          void this.router.navigate(['/driver-dashboard']);
        } else if (roleParam === 'CUSTOMER') {
          void this.router.navigate(['/customer-dashboard']);
        } else {
          void this.router.navigate(['/']);
        }
      }, 1200);
    } catch (error: unknown) {
      this.errorMessage.set(this.extractError(error));
    } finally {
      this.submitting.set(false);
    }
  }

  protected async onSignup(): Promise<void> {
    if (this.signupForm.invalid || this.submitting()) {
      return;
    }
    const values = this.signupForm.getRawValue();
    // Age is validated 18–120 by the form; coerce to a number so the payload is
    // never sent as an empty string or a wrongly-typed value (requirement 4).
    const parsedAge = Number(values.age);
    this.submitting.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);
    try {
      await this.authService.signup({
        username: values.username,
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: values.phone,
        password: values.password,
        age: Number.isFinite(parsedAge) ? parsedAge : 0,
        role: this.authService.getSelectedRole() ?? undefined,
      });
      this.successMessage.set('ثبت‌نام با موفقیت انجام شد. اکنون وارد شوید.');
      this.setMode('login');
      this.loginForm.patchValue({ identifier: values.username });
    } catch (error: unknown) {
      this.errorMessage.set(this.extractError(error));
    } finally {
      this.submitting.set(false);
    }
  }

  private extractError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      return this.describeHttpError(error);
    }
    if (error instanceof Error && /failed to fetch|network|keycloak/i.test(error.message)) {
      return ERROR_TEXT.unreachable;
    }
    return ERROR_TEXT.generic;
  }

  /**
   * The backend answers in English (ErrorResponse { status, error, message, validationErrors }),
   * so the UI maps the status to a Persian sentence instead of showing the raw payload.
   */
  private describeHttpError(error: HttpErrorResponse): string {
    if (error.status === 0) {
      return ERROR_TEXT.unreachable;
    }
    if (error.status === 401 || error.status === 403) {
      return ERROR_TEXT.invalidCredentials;
    }
    if (error.status === 409) {
      return ERROR_TEXT.duplicate;
    }
    if (error.status === 404) {
      return ERROR_TEXT.notFound;
    }
    if (error.status === 400) {
      const validationErrors = (error.error as { validationErrors?: Record<string, string> } | null)
        ?.validationErrors;
      const fields = validationErrors ? Object.keys(validationErrors) : [];
      if (fields.length > 0) {
        const labels = fields.map((field) => FIELD_LABELS[field] ?? field).join('، ');
        return `اطلاعات واردشده معتبر نیست: ${labels}.`;
      }
      return ERROR_TEXT.invalidInput;
    }
    if (error.status >= 500) {
      return ERROR_TEXT.serverError;
    }
    return ERROR_TEXT.generic;
  }

  static mustMatch(controlName: string, matchingName: string) {
    return (group: AbstractControl): ValidationErrors | null => {
      const control = group.get(controlName);
      const matching = group.get(matchingName);
      if (!control || !matching) {
        return null;
      }
      if (control.value !== matching.value) {
        matching.setErrors({ mismatch: true });
        return { mismatch: true };
      }
      matching.setErrors(null);
      return null;
    };
  }
}