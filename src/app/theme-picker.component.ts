import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { PreferencesService } from './preferences.service';
import { ThemeOptions, ThemeOptionsService } from './theme-options.service';
import { THEMES } from './theme-catalogue';

export const PREF_THEME = 'appearance.theme';
/** The shell listens for this and re-reads its options, so a pick shows at once. */
export const THEME_CHANGED_EVENT = 'hug:theme-changed';

interface Group { label: string; themes: { id: string; label: string }[]; }

/** Groups the themes a member may pick, in catalogue order. `allowed` null means every theme. */
export function groupThemes(allowed: ReadonlySet<string> | null): Group[] {
  const groups = new Map<string, Group>();
  for (const [id, label, group] of THEMES) {
    if (allowed && !allowed.has(id)) continue;
    const g = groups.get(group) ?? { label: group || 'Other', themes: [] };
    g.themes.push({ id, label });
    groups.set(group, g);
  }
  return [...groups.values()];
}

export function themeLabel(id: string): string {
  return THEMES.find((t) => t[0] === id)?.[1] ?? id;
}

/**
 * The member's own theme choice (hugmesh-generator#1583). What they may choose, and whether a rule forces
 * one, comes from the domain's theme policy via the options route; the server enforces the same answer
 * on save, so this picker never offers what would be refused.
 */
@Component({
  selector: 'hug-theme-picker',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './theme-picker.component.html',
  styleUrl: './theme-picker.component.scss',
})
export class ThemePickerComponent implements OnInit {
  private readonly options = inject(ThemeOptionsService);
  private readonly prefs = inject(PreferencesService);

  readonly loaded = signal<ThemeOptions | null>(null);
  readonly loadError = signal('');
  readonly busy = signal(false);
  readonly message = signal('');
  readonly messageIsError = signal(false);

  readonly forced = computed(() => this.loaded()?.forced === true);
  readonly groups = computed(() => {
    const o = this.loaded();
    return o ? groupThemes(o.allowedAll ? null : new Set(o.allowed)) : [];
  });
  /** What the select shows: the member's own pick, or '' for "use my domain's theme". */
  readonly selected = computed(() => {
    const o = this.loaded();
    return o && o.source === 'own' ? o.theme : '';
  });
  readonly forcedLabel = computed(() => themeLabel(this.loaded()?.theme ?? ''));
  readonly label = themeLabel;

  async ngOnInit(): Promise<void> {
    try {
      this.loaded.set(await this.options.load());
    } catch {
      this.loadError.set('Could not load your theme options. Try again later.');
    }
  }

  async choose(id: string): Promise<void> {
    if (this.busy() || this.forced()) return;
    this.busy.set(true);
    this.message.set('');
    try {
      await firstValueFrom(this.prefs.set(PREF_THEME, id));
      this.loaded.set(await this.options.load());
      window.dispatchEvent(new CustomEvent(THEME_CHANGED_EVENT));
      this.say(id ? `Theme set to ${themeLabel(id)}.` : 'Using your domain\u2019s theme.', false);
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
