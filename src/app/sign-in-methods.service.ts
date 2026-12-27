import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

/** One way of signing in that a person can turn on or off for their own account. */
export interface SignInMethod {
  provider: 'google' | 'discord';
  linked: boolean;
  /** False when this is the account's last way to sign in (no password, no other method). Absent means unknown. */
  canTurnOff?: boolean;
}

/** The caller's sign-in methods and whether the account has a password. */
export interface SignInState {
  methods: SignInMethod[];
  /** Absent from an older user-bff; treated as unknown, and the server still refuses the last way in. */
  passwordSet?: boolean;
}

/**
 * The caller's own Google / Discord sign-in methods (user-bff `LinkedAccountController`) and the first-password
 * calls for an account that was made from a provider sign-in. The password always stays; unlinking only removes
 * the provider. Turning off the last way to sign in is refused by the server (409) until the account has a password.
 * Adding a method is a full-page navigation to {@link startUrl}, never a fetch.
 */
@Injectable({ providedIn: 'root' })
export class SignInMethodsService {
  private readonly http = inject(HttpClient);

  async list(): Promise<SignInState> {
    const r = await firstValueFrom(
      this.http.get<{ methods?: SignInMethod[]; passwordSet?: boolean }>('/bff/user/linked-accounts'));
    return {
      methods: (r.methods ?? []).filter((m) => m.provider === 'google' || m.provider === 'discord'),
      passwordSet: r.passwordSet,
    };
  }

  startUrl(provider: string): string {
    return `/bff/user/linked-accounts/${provider}/start`;
  }

  async unlink(provider: string): Promise<void> {
    await firstValueFrom(this.http.delete(`/bff/user/linked-accounts/${provider}`));
  }

  /** True while the account still has to choose its first password. */
  async passwordRequired(): Promise<boolean> {
    const r = await firstValueFrom(this.http.get<{ required?: boolean }>('/bff/user/profile/password/required'));
    return r.required === true;
  }

  async setFirstPassword(newPassword: string): Promise<void> {
    await firstValueFrom(this.http.post('/bff/user/profile/password/initial', { newPassword }));
  }
}
