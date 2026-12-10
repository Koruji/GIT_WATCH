import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PLANS, isPlanId } from '../../../core/data/plans';
import { AuthService } from '../../../core/services/auth.service';

/**
 * Inscription : crée le compte ET son espace de travail (un compte = un tenant).
 * Le plan choisi sur la page Tarifs arrive via `?plan=` (affiché ici, pas encore facturé).
 */
@Component({
  selector: 'app-signup',
  imports: [ReactiveFormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './signup.html',
  styleUrl: './signup.scss',
})
export class Signup {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly route = inject(ActivatedRoute);

  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly confirmationEmail = signal<string | null>(null);

  protected readonly plan = computed(() => {
    const id = this.route.snapshot.queryParamMap.get('plan');
    return isPlanId(id) ? (PLANS.find((p) => p.id === id) ?? null) : null;
  });

  protected readonly form = inject(FormBuilder).nonNullable.group({
    displayName: ['', [Validators.required, Validators.maxLength(80)]],
    workspaceName: ['', [Validators.required, Validators.maxLength(80)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  protected invalid(name: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[name];
    return control.touched && control.invalid;
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // Le focus va sur le premier champ en erreur : indispensable au clavier et aux lecteurs d'écran.
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
      return;
    }
    this.submitting.set(true);
    this.error.set(null);
    try {
      const value = this.form.getRawValue();
      const result = await this.auth.signUp({
        ...value,
        displayName: value.displayName.trim(),
        workspaceName: value.workspaceName.trim(),
      });
      if (result.needsEmailConfirmation) this.confirmationEmail.set(value.email);
      else await this.router.navigateByUrl('/app');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Inscription impossible.');
    } finally {
      this.submitting.set(false);
    }
  }

  protected async github(): Promise<void> {
    this.error.set(null);
    try {
      await this.auth.signInWithGitHub();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Connexion GitHub impossible.');
    }
  }
}
