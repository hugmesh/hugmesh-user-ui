import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SignInMethodsComponent, linkMessage } from './sign-in-methods.component';
import { SignInMethodsService } from './sign-in-methods.service';

describe('SignInMethodsComponent', () => {
  let fixture: ComponentFixture<SignInMethodsComponent>;
  let svc: jasmine.SpyObj<SignInMethodsService>;

  async function render(required = false) {
    svc.passwordRequired.and.resolveTo(required);
    fixture = TestBed.createComponent(SignInMethodsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    svc = jasmine.createSpyObj<SignInMethodsService>('SignInMethodsService',
      ['list', 'startUrl', 'unlink', 'passwordRequired', 'setFirstPassword']);
    svc.list.and.resolveTo([{ provider: 'google', linked: true }, { provider: 'discord', linked: false }]);
    svc.startUrl.and.callFake((p: string) => `/bff/user/linked-accounts/${p}/start`);
    svc.unlink.and.resolveTo();
    svc.setFirstPassword.and.resolveTo();
    await TestBed.configureTestingModule({
      imports: [SignInMethodsComponent],
      providers: [{ provide: SignInMethodsService, useValue: svc }],
    }).compileComponents();
  });

  it('offers Turn off for a linked method and a plain link to turn one on', async () => {
    await render();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="turn-off-google"]')).toBeTruthy();
    const on = el.querySelector('[data-testid="turn-on-discord"]') as HTMLAnchorElement;
    expect(on.getAttribute('href')).toBe('/bff/user/linked-accounts/discord/start');
  });

  it('turning a method off unlinks it, says the password stays, and reloads the list', async () => {
    await render();
    (fixture.nativeElement.querySelector('[data-testid="turn-off-google"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    expect(svc.unlink).toHaveBeenCalledWith('google');
    expect(fixture.componentInstance.status()).toContain('password still works');
    expect(svc.list).toHaveBeenCalledTimes(2);
  });

  it('asks an account with no password for one first, and checks the two match', async () => {
    await render(true);
    const c = fixture.componentInstance;
    expect(fixture.nativeElement.querySelector('[data-testid="first-password-form"]')).toBeTruthy();
    c.newPassword = 'correct-horse';
    c.confirmPassword = 'different-pass';
    await c.savePassword();
    expect(svc.setFirstPassword).not.toHaveBeenCalled();
    c.confirmPassword = 'correct-horse';
    await c.savePassword();
    expect(svc.setFirstPassword).toHaveBeenCalledWith('correct-horse');
    expect(c.needsPassword()).toBeFalse();
  });

  it('explains the ?link= result in words', () => {
    expect(linkMessage('ok')).toContain('Added');
    expect(linkMessage('taken')).toContain('already linked');
    expect(linkMessage('failed')).toContain('did not work');
    expect(linkMessage(null)).toBe('');
  });
});
