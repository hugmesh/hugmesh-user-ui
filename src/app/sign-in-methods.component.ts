import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { SignInMethod, SignInMethodsService } from './sign-in-methods.service';

const NAMES: Record<string, string> = { google: 'Google', discord: 'Discord' };

/** What a `?link=` result from the provider round trip means, in words. */
export function linkMessage(code: string | null): string {
  switch (code) {
    case 'ok':
      return 'Added. You can now sign in that way too.';
    case 'taken':
      return 'That account is already linked to someone else.';
    case 'exists':
      return 'This account already has a different one linked. Turn it off first, then add the new one.';
    case 'failed':
      return 'That did not work. Please try again.';
    case 'unavailable':
      return 'That sign-in method is not offered on this site.';
    default:
      return '';
  }
}

/**
 * Sign-in methods: turn Google and Discord on or off for your own account. Your password always stays, and the
 * last way to sign in cannot be turned off until the account has a password, so you cannot lock yourself out. An
 * account made from a provider sign-in starts with no password of its own and is asked to choose one here first.
 */
@Component({
  selector: 'hug-user-sign-in-methods',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sign-in-methods.component.html',
  styleUrl: './sign-in-methods.component.scss',
})
export class SignInMethodsComponent implements OnInit {
  private readonly svc = inject(SignInMethodsService);

  readonly methods = signal<SignInMethod[]>([]);
  /** False only when the server says the account has no password; unknown counts as having one. */
  readonly passwordSet = signal(true);
  readonly status = signal('');
  readonly statusIsError = signal(false);
  readonly needsPassword = signal(false);
  readonly busy = signal(false);
  newPassword = '';
  confirmPassword = '';

  async ngOnInit(): Promise<void> {
    const back = new URLSearchParams(globalThis.location?.search ?? '').get('link');
    if (back) {
      this.say(linkMessage(back), back !== 'ok');
    }
    try {
      this.needsPassword.set(await this.svc.passwordRequired());
    } catch {
      this.needsPassword.set(false);
    }
    await this.refresh();
  }

  name(provider: string): string {
    return NAMES[provider] ?? provider;
  }

  startUrl(provider: string): string {
    return this.svc.startUrl(provider);
  }

  /** A linked method the server says is the last way in shows no Turn off button. */
  canTurnOff(m: SignInMethod): boolean {
    return m.linked && m.canTurnOff !== false;
  }

  async turnOff(m: SignInMethod): Promise<void> {
    this.busy.set(true);
    try {
      await this.svc.unlink(m.provider);
      this.say(`${this.name(m.provider)} sign-in is off. Your password still works.`, false);
      await this.refresh();
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 409) {
        this.say(`${this.name(m.provider)} is your only way to sign in, so it stays on until you have a password.`, true);
        await this.refresh();
      } else {
        this.say(`Could not turn ${this.name(m.provider)} off. Please try again.`, true);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async savePassword(): Promise<void> {
    if (this.newPassword.length < 8) {
      this.say('Choose a password of at least 8 characters.', true);
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.say('The two passwords are not the same.', true);
      return;
    }
    this.busy.set(true);
    try {
      await this.svc.setFirstPassword(this.newPassword);
      this.newPassword = this.confirmPassword = '';
      this.needsPassword.set(false);
      this.say('Password saved. It always works, even if you turn a provider off.', false);
      await this.refresh();
    } catch {
      this.say('Could not save that password. Try a longer one.', true);
    } finally {
      this.busy.set(false);
    }
  }

  private async refresh(): Promise<void> {
    try {
      const st = await this.svc.list();
      this.methods.set(st.methods);
      this.passwordSet.set(st.passwordSet !== false);
    } catch {
      this.say('Could not load your sign-in methods.', true);
    }
  }

  private say(text: string, error: boolean): void {
    this.status.set(text);
    this.statusIsError.set(error);
  }
}
