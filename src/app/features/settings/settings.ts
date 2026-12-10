import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { URGENCIES, URGENCY_LABELS, Urgency } from '../../core/models/git-event.model';
import { Density, Language, ThemeMode } from '../../core/models/user.model';
import { SettingsService } from '../../core/services/settings.service';

const valueOf = (event: Event): string => (event.target as HTMLSelectElement).value;
const checkedOf = (event: Event): boolean => (event.target as HTMLInputElement).checked;

/** Paramètres de l'interface. Chaque changement est appliqué et enregistré immédiatement. */
@Component({
  selector: 'app-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
})
export class Settings {
  protected readonly settings = inject(SettingsService);
  protected readonly s = this.settings.settings;

  protected readonly urgencies = URGENCIES;
  protected readonly urgencyLabels = URGENCY_LABELS;

  protected readonly themes: readonly { value: ThemeMode; label: string; icon: string }[] = [
    { value: 'light', label: 'Clair', icon: '☀' },
    { value: 'dark', label: 'Sombre', icon: '☾' },
    { value: 'system', label: 'Système', icon: '⚙' },
  ];
  protected readonly densities: readonly { value: Density; label: string }[] = [
    { value: 'comfortable', label: 'Confortable' },
    { value: 'compact', label: 'Compacte' },
  ];

  protected readonly valueOf = valueOf;
  protected readonly checkedOf = checkedOf;
  protected readonly asLanguage = (v: string): Language => (v === 'en' ? 'en' : 'fr');
  protected readonly asUrgency = (v: string): Urgency => v as Urgency;
}
