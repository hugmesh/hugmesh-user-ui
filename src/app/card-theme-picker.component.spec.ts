import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { PreferencesService } from './preferences.service';
import { THEMES } from './theme-catalogue';
import { CardThemePickerComponent, PREF_CARD_THEME } from './card-theme-picker.component';

describe('CardThemePickerComponent', () => {
  let fixture: ComponentFixture<CardThemePickerComponent>;
  let prefs: jasmine.SpyObj<PreferencesService>;
  const el = () => fixture.nativeElement as HTMLElement;
  const select = () => el().querySelector('[data-testid="card-theme-select"]') as HTMLSelectElement;

  async function mount(stored: Record<string, string>): Promise<void> {
    prefs.load.and.returnValue(of(stored));
    fixture = TestBed.createComponent(CardThemePickerComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    prefs = jasmine.createSpyObj<PreferencesService>('PreferencesService', ['load', 'set']);
    TestBed.configureTestingModule({
      imports: [CardThemePickerComponent],
      providers: [{ provide: PreferencesService, useValue: prefs }],
    });
  });

  it('offers "Same as my theme" plus every catalogue theme, and shows the saved pick', async () => {
    const pick = THEMES[3][0];
    await mount({ [PREF_CARD_THEME]: pick });
    expect(select().options.length).toBe(1 + THEMES.length);
    expect(select().options[0].textContent).toContain('Same as my theme');
    expect(select().value).toBe(pick);
  });

  it('saves the chosen theme under card.theme and says so', async () => {
    await mount({});
    prefs.set.and.returnValue(of({}));
    const id = THEMES[2][0];
    select().value = id;
    select().dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(prefs.set).toHaveBeenCalledWith(PREF_CARD_THEME, id);
    expect(el().querySelector('[data-testid="card-theme-message"]')?.textContent).toContain(THEMES[2][1]);
  });

  it('clears the pick with the first choice', async () => {
    await mount({ [PREF_CARD_THEME]: THEMES[1][0] });
    prefs.set.and.returnValue(of({}));
    select().value = '';
    select().dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(prefs.set).toHaveBeenCalledWith(PREF_CARD_THEME, '');
  });

  it('reports a refused save as an alert', async () => {
    await mount({});
    prefs.set.and.returnValue(throwError(() => new Error('nope')));
    select().value = THEMES[1][0];
    select().dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('nope');
  });
});
