import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { PreferencesService } from './preferences.service';
import { groupThemes, themeLabel } from './theme-picker.component';

export const PREF_CARD_THEME = 'card.theme';

/**
 * The colours of the member's public card page, picked from the same theme presets as the domains and
 * the member's own theme. Left empty, the card follows the member's own theme.
 */
@Component({
  selector: 'hug-card-theme-picker',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './card-theme-picker.component.html',
  styleUrl: './card-theme-picker.component.scss',
})
export class CardThemePickerComponent implements OnInit {
  private readonly prefs = inject(PreferencesService);

  readonly selected = signal('');
  readonly loaded = signal(false);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly messageIsError = signal(false);
  readonly groups = computed(() => groupThemes(null));

  async ngOnInit(): Promise<void> {
    try {
      const all = await firstValueFrom(this.prefs.load());
      this.selected.set(all[PREF_CARD_THEME] ?? '');
    } catch {
      this.say('Could not load your card theme.', true);
    }
    this.loaded.set(true);
  }

  async choose(id: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set('');
    try {
      await firstValueFrom(this.prefs.set(PREF_CARD_THEME, id));
      this.selected.set(id);
      this.say(id ? `Your card now uses ${themeLabel(id)}.` : 'Your card follows your own theme.', false);
    } catch (e) {
      this.say(e instanceof Error && e.message ? e.message : 'That theme could not be saved.', true);
    } finally {
      this.busy.set(false);
    }
  }

  private say(text: string, error: boolean): void {
    this.message.set(text);
    this.messageIsError.set(error);
  }
}
