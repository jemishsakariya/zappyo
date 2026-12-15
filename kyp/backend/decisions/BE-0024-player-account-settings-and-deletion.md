# BE-0024 — Player account: name and preferences, and deletion that leaves nothing behind

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-14 (account settings and deletion) |
| **Affects** | `apps/api/src/modules/player-auth/account.*`, the player session (`common/auth/player-session.ts`, `player-sessions.*`), `packages/validation/src/player-auth/` (`PlayerSchema`, `player-preferences.schemas.ts`), [../api-design.md](../api-design.md) (player-auth), the website's `/account` page (P3-FE-15) |

## Context

The plan asks for changing the display name and preferences, and for deleting an account with its
favorites, history, saved progress and votes, ending every session, so that no personal data of the player
remains and the vote counters stay right. `player_users.preferences` (jsonb, default `{}`) exists since
P3-BE-01 but nothing defined what goes in it. Open points: what the preferences are, how the website reads
them, whether deletion needs the password, and whether the account is soft- or hard-deleted.

## Decision

- **Preferences** are a small, fixed object, `{ theme }` (`dark` or `light`, `dark` by default, as the design
  system's default theme), defined in `player-preferences.schemas.ts`. A stored field that is unknown or no
  longer valid reads as its default (`playerPreferencesOf`), so a row never breaks a session. New fields are
  added there with a default.
- **The website reads them with the player**: `PlayerSchema` gains `preferences`, so login,
  `GET /v1/auth/session` and the account change all answer them. The session (and its 60-second Redis copy)
  carries them like the display name.
- **`PATCH /v1/auth/account`** takes `{ displayName?, preferences? }` (at least one; unknown fields refused).
  Only the preference keys sent change. It answers the player. Every open session of the player reloads on
  its next request (`refreshAllOf`), so other devices see the change at once.
- **`DELETE /v1/auth/account`** needs the current password (`{ password }`, `401 INVALID_CREDENTIALS` when
  wrong) and is rate limited with `player-login`, so a session left open on a shared computer cannot delete
  the account. It ends every session first (their Redis copies too), then in one transaction locks the
  account row, deletes the favorites and the votes while lowering `favorites_count`, `likes_count` and
  `dislikes_count` of their games in the same statements, and **hard-deletes** the account; the foreign
  keys remove the sessions, emailed tokens, play history and saved progress. It answers `204` and clears the
  cookie. No email is sent.
- **Hard delete, not `deleted_at`.** The plan's "no personal data remains" and "the email can register
  again" both hold only if the row goes. `deleted_at` stays unused for players.
- `plays_count` is not lowered: a play happened whoever played it, and the count holds no personal data.

## Why

- The lock on the account row makes a favorite or vote sent at the same moment wait and then fail on the
  missing account, so no counter is raised for a row that is about to go.
- Asking for the password is the usual guard for an action that cannot be undone.
- A fixed preferences object, checked on the way in and read leniently, keeps the jsonb column from
  becoming a place for any data at all.

## Consequences

- The website's `/account` page (P3-FE-15) changes the name and theme with `PATCH` and offers deletion with
  the password; after deletion it clears the device lists like a logout.
- Cached public reads show the lowered counters when their cache time ends (as for any vote,
  [BE-0022](./BE-0022-ratings-and-the-anonymous-voter.md)).
- The anonymous voter cookie is not the player's and stays as it is.

## Alternatives considered

| Option | For | Against |
|---|---|---|
| Soft delete with `deleted_at` | The row could be restored | Personal data would remain; the email could not register again without extra rules |
| Delete without the password | One click | An open session on a shared device could delete the account |
| A separate `GET /v1/auth/account` for preferences | Keeps the session small | One more request on every page; the session already carries the name |
