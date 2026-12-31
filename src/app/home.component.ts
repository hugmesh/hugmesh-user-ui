import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { UserProfileService, HOME_GUIDE } from './user-profile.service';
import { readBrandName } from './brand-name';

/**
 * User role-home: the welcome / getting-started guide shown to ROLE_USER on
 * their first visit. Reads the per-user `home-guide-dismissed` preference
 * (`GET /bff/user/home-guide?guide=home`) to decide whether to show the guide.
 * Provides:
 * - A "don't show again" control that writes the dismissal
 *   (`POST /bff/user/home-guide/dismiss?guide=home`).
 * - A "show again" control that un-dismisses it
 *   (`DELETE /bff/user/home-guide/dismiss?guide=home`).
 *
 * If the preference load fails, the component **fails open** (shows the guide)
 * so first-time users always see the welcome content rather than a blank page.
 *
 * @see {@link UserProfileService.loadHomeGuide}   — fetches the dismissal status.
 * @see {@link UserProfileService.dismissHomeGuide} — writes the dismissal.
 * @see {@link UserProfileService.resetHomeGuide}  — un-dismisses the guide.
 */
@Component({
  selector: 'hug-user-home',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent implements OnInit {
  /** What this page calls itself: the theme's wordmark (a domain with its own look), else
   *  the name it always said. */
  readonly brand = readBrandName('hugmesh.net');

  /** Every account page, with what it is for. These used to be reachable only by typing the URL. */
  readonly sections: readonly { path: string; label: string; what: string }[] = [
    { path: 'assistant', label: 'Assistant', what: "Ask this mesh's own AI model a question." },
    { path: 'profile', label: 'Profile', what: 'Display name, screen-reader name, pronouns, timezone and visibility.' },
    { path: 'characters', label: 'Characters and stickers', what: 'Your 2D and 3D characters and all your stickers, in one place.' },
    { path: 'notifications', label: 'Notifications', what: 'Your in-app inbox.' },
    { path: 'notification-preferences', label: 'Notification preferences', what: 'Choose which kinds of notification you receive.' },
    { path: 'preferences', label: 'Preferences', what: 'Your saved settings, kept across devices.' },
    { path: 'cards', label: 'Federation cards', what: 'Publish and manage your own federation bundles.' },
    { path: 'blocks', label: 'Blocks', what: 'Accounts you have muted or blocked on Matrix, Mastodon or internally.' },
    { path: 'self-silence', label: 'Hide myself', what: 'Become invisible to others until a time you choose. Not a ban; you come back on your own.' },
    { path: 'recommend-instance-block', label: 'Recommend an instance block', what: 'Flag a problem server for moderators to review.' },
    { path: 'sign-in-methods', label: 'Sign-in methods', what: 'Turn Google and Discord sign-in on or off. Your password always stays.' },
    { path: 'sessions', label: 'Active sessions', what: 'See where you are signed in and sign other devices out.' },
    { path: 'connected-apps', label: 'Connected apps', what: 'Review and revoke external apps and device sessions (needs an external-client role).' },
  ];

  private readonly profiles = inject(UserProfileService);

  /**
   * Whether the guide has been dismissed by this user. `null` while the
   * preference is loading; `false` if load fails (fail-open — show the guide);
   * `true` once the user has dismissed it.
   */
  readonly dismissed = signal<boolean | null>(null);

  /** Status announced to screen readers in a polite live region. */
  readonly statusMessage = signal('');

  /** Load the guide dismissal status on init; fail open on error. */
  async ngOnInit(): Promise<void> {
    try {
      const status = await firstValueFrom(this.profiles.loadHomeGuide(HOME_GUIDE));
      this.dismissed.set(status.dismissed);
    } catch {
      // If the preference can't be loaded, fail open so the guide is always
      // shown — a blank role-home is worse than a repeated guide.
      this.dismissed.set(false);
    }
  }

  /**
   * Dismiss ("don't show again") the guide for this user. Writes the dismissal
   * to the BFF and hides the guide locally.
   */
  async dismiss(): Promise<void> {
    await firstValueFrom(this.profiles.dismissHomeGuide(HOME_GUIDE));
    this.dismissed.set(true);
    this.statusMessage.set('Getting-started guide dismissed. You can re-open it any time.');
  }

  /**
   * Un-dismiss the guide so it shows again for this user. Deletes the dismissal
   * on the BFF and re-shows the guide locally.
   */
  async showAgain(): Promise<void> {
    await firstValueFrom(this.profiles.resetHomeGuide(HOME_GUIDE));
    this.dismissed.set(false);
    this.statusMessage.set('Getting-started guide re-opened.');
  }
}
