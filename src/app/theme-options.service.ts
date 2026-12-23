import { Injectable, inject } from '@angular/core';
import { ApiConfiguration } from './api/api-configuration';

/** GET /bff/user/appearance/options: the theme this member gets and the set they may choose from. */
export interface ThemeOptions {
  theme: string;
  forced: boolean;
  source: string;
  allowedAll: boolean;
  allowed: string[];
}

@Injectable({ providedIn: 'root' })
export class ThemeOptionsService {
  private readonly config = inject(ApiConfiguration);

  async load(): Promise<ThemeOptions> {
    const r = await fetch(`${this.config.rootUrl}/bff/user/appearance/options`, {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!r.ok) throw new Error(`options ${r.status}`);
    return (await r.json()) as ThemeOptions;
  }
}
