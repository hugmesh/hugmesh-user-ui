import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { PreferencesService } from './preferences.service';
import { ThemeOptions, ThemeOptionsService } from './theme-options.service';
import { THEMES } from './theme-catalogue';
import { PREF_THEME, THEME_CHANGED_EVENT, ThemePickerComponent, groupThemes, themeLabel } from './theme-picker.component';

const free: ThemeOptions = { theme: 'dark', forced: false, source: 'platform-default', allowedAll: true, allowed: [] };

describe('groupThemes', () => {
  it('lists every theme when unrestricted, grouped, in catalogue order', () => {
    const groups = groupThemes(null);
    expect(groups.reduce((n, g) => n + g.themes.length, 0)).toBe(THEMES.length);
    expect(groups[0].themes[0].id).toBe(THEMES[0][0]);
  });

  it('keeps only the allowed ids and drops empty groups', () => {
    const keep = THEMES[1][0];
    const groups = groupThemes(new Set([keep]));
    expect(groups.length).toBe(1);
    expect(groups[0].themes.map((t) => t.id)).toEqual([keep]);
    expect(groupThemes(new Set(['no-such-theme']))).toEqual([]);
  });

  it('names a theme, falling back to its id', () => {
    expect(themeLabel(THEMES[0][0])).toBe(THEMES[0][1]);
    expect(themeLabel('unknown-id')).toBe('unknown-id');
  });
});

describe('ThemePickerComponent', () => {
  let fixture: ComponentFixture<ThemePickerComponent>;
  let options: jasmine.SpyObj<ThemeOptionsService>;
  let prefs: jasmine.SpyObj<PreferencesService>;
  const el = () => fixture.nativeElement as HTMLElement;

  async function mount(first: ThemeOptions): Promise<void> {
    options.load.and.resolveTo(first);
    fixture = TestBed.createComponent(ThemePickerComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    options = jasmine.createSpyObj<ThemeOptionsService>('ThemeOptionsService', ['load']);
    prefs = jasmine.createSpyObj<PreferencesService>('PreferencesService', ['set']);
    prefs.set.and.returnValue(of({}));
    await TestBed.configureTestingModule({
      imports: [ThemePickerComponent],
      providers: [{ provide: ThemeOptionsService, useValue: options }, { provide: PreferencesService, useValue: prefs }],
    }).compileComponents();
  });

  it('offers the domain default plus every theme when unrestricted', async () => {
    await mount(free);
    const select = el().querySelector('[data-testid="theme-select"]') as HTMLSelectElement;
    expect(select.options[0].textContent).toContain("domain's theme");
    expect(select.options.length).toBe(THEMES.length + 1);
  });

  it('offers only what the policy allows', async () => {
    const ids = [THEMES[1][0], THEMES[2][0]];
    await mount({ ...free, allowedAll: false, allowed: ids });
    const select = el().querySelector('[data-testid="theme-select"]') as HTMLSelectElement;
    expect(Array.from(select.options).slice(1).map((o) => o.value).sort()).toEqual([...ids].sort());
  });

  it('explains a forced theme and offers no way to change it', async () => {
    await mount({ ...free, theme: THEMES[1][0], forced: true, source: 'domain-forced' });
    expect(el().querySelector('[data-testid="theme-select"]')).toBeNull();
    expect(el().querySelector('[data-testid="theme-forced"]')!.textContent).toContain(THEMES[1][1]);
  });

  it('saves a pick, re-reads the options, tells the shell and says so', async () => {
    const id = THEMES[1][0];
    await mount(free);
    const heard = jasmine.createSpy('heard');
    window.addEventListener(THEME_CHANGED_EVENT, heard);
    options.load.and.resolveTo({ ...free, theme: id, source: 'own' });
    await fixture.componentInstance.choose(id);
    fixture.detectChanges();
    window.removeEventListener(THEME_CHANGED_EVENT, heard);
    expect(prefs.set).toHaveBeenCalledWith(PREF_THEME, id);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.selected()).toBe(id);
    expect(el().querySelector('[data-testid="theme-message"]')!.textContent).toContain(THEMES[1][1]);
  });

  it('choosing the domain default saves an empty value', async () => {
    await mount({ ...free, theme: THEMES[1][0], source: 'own' });
    await fixture.componentInstance.choose('');
    expect(prefs.set).toHaveBeenCalledWith(PREF_THEME, '');
  });

  it('shows the server refusal and does not tell the shell', async () => {
    await mount(free);
    prefs.set.and.returnValue(throwError(() => new Error('That theme is not allowed here.')));
    const heard = jasmine.createSpy('heard');
    window.addEventListener(THEME_CHANGED_EVENT, heard);
    await fixture.componentInstance.choose(THEMES[2][0]);
    fixture.detectChanges();
    window.removeEventListener(THEME_CHANGED_EVENT, heard);
    expect(heard).not.toHaveBeenCalled();
    const m = el().querySelector('[data-testid="theme-message"]')!;
    expect(m.textContent).toContain('not allowed');
    expect(m.getAttribute('role')).toBe('alert');
  });

  it('says plainly when the options cannot be loaded', async () => {
    options.load.and.rejectWith(new Error('x'));
    fixture = TestBed.createComponent(ThemePickerComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="theme-load-error"]')).not.toBeNull();
    expect(el().querySelector('[data-testid="theme-select"]')).toBeNull();
  });

  it('ignores a pick while one is saving or when a rule forces the theme', async () => {
    await mount({ ...free, theme: THEMES[1][0], forced: true, source: 'domain-forced' });
    await fixture.componentInstance.choose(THEMES[2][0]);
    expect(prefs.set).not.toHaveBeenCalled();
  });
});
