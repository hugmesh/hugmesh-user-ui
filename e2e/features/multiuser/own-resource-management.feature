# MULTIUSER-SITUATIONAL coverage — two users each manage their OWN resources
# concurrently, in their own contexts, and each sees only their own list.
#
# Every /bff/user/** read is owner-scoped server-side, so alice's self-block
# list never carries bob's entries and vice-versa even when both are live in the
# same scenario. The display layer mirrors that: the table is fed by an
# owner-scoped fetch, so a row added by one user never leaks into the other's
# table. This is the "no collision" half of multi-user — distinct from the
# cross-user DENY (which is the BFF refusing a cross-owner read).
#
# The write scenarios use REAL logins ("is logged in in their own context") —
# each context holds its own HttpOnly bff_ cookie, so the UI writes actually
# reach the BFF (a seeded localStorage session carries no cookie and would 401).
#
# @cluster — ships dark; config filters `not @cluster` so no live stack is needed.
@cluster @user-ui @multiuser
Feature: Concurrent own-resource management — two users, two owner-scoped lists
  As the user-ui platform
  I must scope every self-service list to its owner
  So two users managing their resources at the same time never see each other's

  Scenario: two users add their own self-block and each sees only their own entry
    Given "e2e-user" is logged in in their own context
    And "e2e-user-2" is logged in in their own context
    When "e2e-user" navigates to "/blocks"
    And "e2e-user-2" navigates to "/blocks"
    And "e2e-user" fills "self-block-target" with "@spammer-a:bad.example.org"
    And "e2e-user" clicks the "self-block-add" control
    And "e2e-user-2" fills "self-block-target" with "@spammer-b:other.example.org"
    And "e2e-user-2" clicks the "self-block-add" control
    Then "e2e-user" sees a row for "@spammer-a:bad.example.org"
    And "e2e-user-2" sees a row for "@spammer-b:other.example.org"
    And "e2e-user" does not see a row for "@spammer-b:other.example.org"
    And "e2e-user-2" does not see a row for "@spammer-a:bad.example.org"

  # The finished cards multiuser proof: BOTH users REALLY publish (server-issued
  # contentHash captured), each list gains its owner's slug, and NEITHER list
  # ever shows the other's — the owner-scoped "mine" read at the display layer's
  # source of truth. (The earlier version only typed a slug into the form and
  # asserted the view rendered, which proved nothing.)
  Scenario: two users publish their own card and each lists only their own slug
    Given "e2e-user" is logged in in their own context
    And "e2e-user-2" is logged in in their own context
    When "e2e-user" publishes a card "alice-welcome" with visibility "internal" via the BFF
    And "e2e-user-2" publishes a card "bob-notes" with visibility "internal" via the BFF
    Then the card "alice-welcome" appears in "e2e-user"'s cards list within 15 seconds
    And the card "bob-notes" appears in "e2e-user-2"'s cards list within 15 seconds
    And the card "bob-notes" does not appear in "e2e-user"'s cards list
    And the card "alice-welcome" does not appear in "e2e-user-2"'s cards list

  # Self-silence INDEPENDENCE (P4): one user hiding themselves changes NOTHING
  # for the other — bob's status stays clear, his activate control stays enabled
  # (no aria-disabled "already hidden" gate), and his view shows no active
  # readback. Alice un-hides at the end (own ALLOW + state cleanup).
  Scenario: one user's self-silence does not affect another user's state or controls
    Given "e2e-user" is logged in in their own context
    And "e2e-user-2" is logged in in their own context
    When "e2e-user" activates a self-silence ending in 10 minutes via the BFF
    Then "e2e-user" has an active self-silence
    And "e2e-user-2" has no active self-silence
    When "e2e-user-2" navigates to "/self-silence"
    Then "e2e-user-2" sees the "self-silence-view" view
    And "e2e-user-2" sees the "self-silence-activate" control enabled
    And "e2e-user-2" does not see the "self-silence-active" element
    When "e2e-user" cancels their own self-silence via the BFF
    Then "e2e-user" has no active self-silence

  Scenario: two users each read their own connected-apps list via the BFF (owner-scoped 200)
    Given "e2e-matrix-external-client" is logged in in their own context
    And "e2e-mastodon-external-client" is logged in in their own context
    When "e2e-matrix-external-client" GETs "/bff/user/connected-clients"
    Then the response status is 200
    When "e2e-mastodon-external-client" GETs "/bff/user/connected-clients"
    Then the response status is 200
