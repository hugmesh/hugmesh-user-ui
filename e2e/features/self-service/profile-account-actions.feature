# PROFILE EDITOR — the remaining BACKEND-dependent sub-functions the persist
# suite (profile-preferences-notifications.feature, #36) did not reach: it
# proved only the displayName round-trip. This file extends that to the OTHER
# editable profile fields (visibility / pronouns / timezone / vanity subdomain)
# as a real reload-readback round-trip, and covers the avatar upload
# (POST /bff/user/profile/avatar → the returned profile's avatarUrl replaces the
# local preview). Both need a live BFF, so they ship @cluster (config filters
# `not @cluster`); they COMPILE + DISCOVER offline like the rest of the suite.
#
# Verified against source before writing this file:
#   - profile.component.ts save() PUTs the WHOLE model via UserProfileService,
#     then re-adopts the server's response; ngOnInit re-loads on reload — so a
#     value read back after a reload is the server's, not in-memory form state.
#     Fields + testids: profile-visibility (select internal|public),
#     profile-pronouns / profile-timezone (text inputs), profile-vanity
#     (checkbox), profile-save, profile-status ("Profile saved.").
#   - profile-avatar.component.ts upload(): on a successful uploadAvatar() it
#     sets currentProfile (with the new avatarUrl) and CLEARS previewUrl; the
#     template then renders profile-avatar-image (server url) and drops
#     profile-avatar-preview. testids: profile-avatar-file, profile-avatar-image,
#     profile-avatar-preview.
#
# HONEST @cluster GAP (recorded here + in the PR): the change-password and
# change-email HAPPY paths (POST /bff/user/profile/password|email → Casdoor
# relay) are NOT driven here because they MUTATE the shared seed user's
# credentials — running them against the live seed stack would break every
# subsequent login in the suite. Their CLIENT-SIDE required-field validation IS
# covered offline in profile-edit-client-side.feature; the relay happy path
# needs a throwaway user fixture a later wave can add.
@cluster @user-ui @user-situational
Feature: Profile editor — field persistence and avatar upload (live BFF)
  As a user editing my own profile
  I must have every editable field and my avatar actually persist server-side
  So a reload shows exactly what I saved, not a local echo

  # ── The non-displayName fields persist across a reload ─────────────────────
  Scenario: visibility, pronouns, timezone and the vanity toggle persist across a reload
    Given "e2e-user" is logged in in their own context
    When "e2e-user" navigates to "/profile"
    Then "e2e-user" sees the "profile-view" view
    When "e2e-user" fills "profile-displayName" with "Alice E2E Fields"
    And "e2e-user" sets the "profile-visibility" select to "public"
    And "e2e-user" fills "profile-pronouns" with "they/them"
    And "e2e-user" fills "profile-timezone" with "Europe/London"
    And "e2e-user" checks the "profile-vanity" toggle
    And "e2e-user" saves their profile
    Then "e2e-user" sees the profile saved confirmation
    When "e2e-user" navigates to "/profile"
    Then "e2e-user" sees the "profile-visibility" field value "public"
    And "e2e-user" sees the "profile-pronouns" field value "they/them"
    And "e2e-user" sees the "profile-timezone" field value "Europe/London"
    And "e2e-user" sees the "profile-vanity" toggle checked

  # ── Avatar upload replaces the local preview with the server-stored image ───
  Scenario: uploading a valid PNG avatar stores it and replaces the local preview
    Given "e2e-user-2" is logged in in their own context
    When "e2e-user-2" navigates to "/profile"
    Then "e2e-user-2" sees the "profile-view" view
    When "e2e-user-2" uploads a valid PNG avatar
    Then "e2e-user-2" sees their stored avatar image
    And "e2e-user-2" does not see the "profile-avatar-preview" element
