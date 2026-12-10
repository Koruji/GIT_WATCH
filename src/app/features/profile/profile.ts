import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { ROLE_LABELS } from '../../core/models/user.model';
import { AuthService } from '../../core/services/auth.service';

const passwordsMatch: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const next = group.get('newPassword')?.value;
  const confirm = group.get('confirmPassword')?.value;
  return next && confirm && next !== confirm ? { mismatch: true } : null;
};

interface Feedback {
  readonly kind: 'success' | 'error';
  readonly text: string;
}

/** Gestion du compte : informations personnelles, mot de passe, session. */
@Component({
  selector: 'app-profile',
  imports: [ReactiveFormsModule, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './profile.html',
  styleUrl: './profile.scss',
})
export class Profile {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder).nonNullable;

  protected readonly roles = ROLE_LABELS;
  protected readonly savingProfile = signal(false);
  protected readonly savingPassword = signal(false);
  protected readonly profileFeedback = signal<Feedback | null>(null);
  protected readonly passwordFeedback = signal<Feedback | null>(null);

  protected readonly profileForm = this.fb.group({
    displayName: [this.auth.user()?.displayName ?? '', [Validators.required]],
    email: [this.auth.user()?.email ?? '', [Validators.required, Validators.email]],
    workspaceName: [
      this.auth.user()?.tenantName ?? '',
      [Validators.required, Validators.maxLength(80)],
    ],
  });

  protected readonly passwordForm = this.fb.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: passwordsMatch },
  );

  protected async saveProfile(): Promise<void> {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    this.savingProfile.set(true);
    try {
      const { displayName, email, workspaceName } = this.profileForm.getRawValue();
      await this.auth.updateProfile({ displayName, email });
      const user = this.auth.user();
      if (user && user.role !== 'member' && workspaceName.trim() !== user.tenantName) {
        await this.auth.updateWorkspaceName(workspaceName.trim());
      }
      this.profileForm.markAsPristine();
      this.profileFeedback.set({ kind: 'success', text: 'Profil mis à jour.' });
    } catch (e) {
      this.profileFeedback.set({ kind: 'error', text: this.messageOf(e) });
    } finally {
      this.savingProfile.set(false);
    }
  }

  protected async savePassword(): Promise<void> {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    this.savingPassword.set(true);
    try {
      const { currentPassword, newPassword } = this.passwordForm.getRawValue();
      await this.auth.changePassword(currentPassword, newPassword);
      this.passwordForm.reset();
      this.passwordFeedback.set({ kind: 'success', text: 'Mot de passe modifié.' });
    } catch (e) {
      this.passwordFeedback.set({ kind: 'error', text: this.messageOf(e) });
    } finally {
      this.savingPassword.set(false);
    }
  }

  protected async logout(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/');
  }

  private messageOf(e: unknown): string {
    return e instanceof Error ? e.message : 'Une erreur est survenue.';
  }
}
