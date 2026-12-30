import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

/** Which card shows at the member's own address: a card slug, or null for the profile card. */
export interface CardPageChoice {
  slug: string | null;
}

/** `/bff/user/card-page`: choose what your own card address shows. */
@Injectable({ providedIn: 'root' })
export class CardPageService {
  private readonly http = inject(HttpClient);
  private readonly url = '/bff/user/card-page';

  current(): Observable<CardPageChoice> {
    return this.http.get<CardPageChoice>(this.url);
  }

  /** Show this published card (already rendered and sanitised) at my address. */
  choose(slug: string, html: string): Observable<CardPageChoice> {
    return this.http.put<CardPageChoice>(this.url, { slug, html });
  }

  /** Show my profile card at my address again. */
  clear(): Observable<void> {
    return this.http.delete<void>(this.url);
  }
}
