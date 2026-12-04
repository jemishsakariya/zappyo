# FE-0005 — Anonymous favorites and recently played live in localStorage, with optional account sync

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner |
| **Affects** | `apps/web/features/favorites`, `apps/web/features/recently-played`, `apps/web/features/account` |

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

## When to revisit

If the owner wants recommendations based on anonymous history, or if registration becomes required for
other reasons.
