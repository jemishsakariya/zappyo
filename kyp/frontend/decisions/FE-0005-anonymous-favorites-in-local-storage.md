# FE-0005 — Anonymous favorites and recently played live in localStorage, with optional account sync

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner |
| **Affects** | `apps/web/features/favorites`, `apps/web/features/recently-played`, `apps/web/features/account` |
| **Amended** | 2026-12-27: the header no longer shows the number of favorites ([FE-0037](./FE-0037-header-search-beside-the-logo-and-a-plain-heart.md)) |

## Context

The spec says visitors can play without registering, that anonymous favorites and recently played history
should use local storage, and that registered accounts are optional and add cloud-synced favorites, history
and preferences. The prototype does the same: it keeps favorites and recently played in `localStorage` and
tells the visitor "Stored on this device until you log in."

## Decision

For anonymous visitors, favorites and recently played are stored in `localStorage` on the device. Nothing
about them is sent to the server. When a visitor logs in to a player account, the device lists are merged
into the account once, and from then on the account (through the API) is the source of truth.

Rules that follow:

1. One small typed storage module per feature. All reads are validated with a Zod schema; bad data is
   discarded. Storage errors never crash the page.
2. Keys use the prefix `zappyo:` and a version number.
3. Recently played keeps the latest 50 games. Favorites has a generous limit (500).
4. Only game ids (and a timestamp for recently played) are stored. Game cards are fetched from the API by
   id, so unpublished games simply disappear from the lists.
5. On login: device favorites and history are sent to the API once and merged (union for favorites, newest
   timestamp wins for history). The device copy is then kept as a cache of the account.
6. On logout: the device lists are cleared, so the next person on a shared device does not see them.
7. The pages `/favorites` and `/recently-played` are rendered in the browser and are `noindex`.
8. The same hook (`useFavorites`, `useRecentlyPlayed`) is used by every component, so components do not
   know where the data lives.

## Why

- No account wall: the main product works for everyone immediately.
- No personal data is collected from anonymous visitors, which keeps privacy obligations small.
- Zero server cost for anonymous favorites.
- The upgrade path to an account is smooth: nothing is lost on first login.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| localStorage, synced on login (chosen) | No login needed; private; cheap | Lost when the browser data is cleared; not shared between devices until login |
| Anonymous server-side profile with a cookie id | Survives across sessions on that browser | Creates server data and a tracking identifier for anonymous people; consent questions |
| Accounts required for favorites | Simple model | Adds friction the spec explicitly avoids |

## Consequences

- The favorites count in the header and the "Continue playing" strip appear after hydration. Their space is
  reserved to avoid layout shift.
- Server-rendered game cards cannot know whether a game is a favorite; the heart marker is added by a small
  island.
- The merge rule on login must be tested (duplicates, limits, unpublished games).

## As built (P3-FE-10, 2026-12-15)

- Games are kept by **slug**, not id: the API names public games by slug. The tiles come from
  `POST /v1/games/lookup` (backend P3-BE-15), which leaves out games players cannot see.
- A full list (500) refuses a new game; nothing is dropped unseen. A game that is no longer public leaves
  the page but stays on the device, in case it comes back; the header counts saved games.
- The header count is empty at zero, so the server HTML and the hydrated page look the same for a visitor
  without favorites.
- The homepage's favorites section is drawn only when there is a game to show. Its space is not reserved:
  that would leave an empty gap for every visitor without favorites, who are most visitors. The header
  count's space is reserved (two digits).

## As built (P3-FE-11, 2026-12-15)

- Recently played keeps `{ slug, playedAt }` per game, newest first; playing a game again moves it to the
  front with the new time, and the oldest game leaves past 50 (the account's limit too).
- A play is recorded when the game reaches its ready screen (the player's `onReady`), not when its page
  opens or Play is pressed: a game that never loads was not played.
- The homepage's "Continue playing" strip is drawn only when there is a game to show, like favorites.
- Until the login steps, plays stay on the device; the account sync (`POST /v1/me/recently-played/sync`)
  comes with them.

## When to revisit

If the owner wants recommendations based on anonymous history, or if registration becomes required for
other reasons.
