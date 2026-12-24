import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

/** One way of signing in that a person can turn on or off for their own account. */
export interface SignInMethod {
  provider: 'google' | 'discord';
  linked: boolean;
}

/**
 * The caller's own Google / Discord sign-in methods (user-bff `LinkedAccountController`) and the first-password
 * calls for an account that was made from a provider sign-in. The password always stays; unlinking only removes
 * the provider. Adding a method is a full-page navigation to {@link startUrl}, never a fetch.
 */
@Injectable({ providedIn: 'root' })
export class SignInMethodsService {
  private readonly http = inject(HttpClient);

  async list(): Promise<SignInMethod[]> {
    const r = await firstValueFrom(this.http.get<{ methods?: SignInMethod[] }>('/bff/user/linked-accounts'));
    return (r.methods ?? []).filter((m) => m.provider === 'google' || m.provider === 'discord');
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
