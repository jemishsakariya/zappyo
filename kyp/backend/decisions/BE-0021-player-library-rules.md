# BE-0021 — The player's library: games by slug, counters in SQL, syncs that merge

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-10 (favorites) and P3-BE-11 (recently played) |
| **Affects** | `apps/api/src/modules/player-library/`, `packages/validation/src/player-library/`, [../api-design.md](../api-design.md) (player-library), the website's favorites and recently played (P3-FE-10, P3-FE-11, P3-FE-16) |

## Context

The plan lists favorites (list, add, remove, sync once after login, an atomic `favorites_count`) and recently
played (list and sync, capped at 50). The route table named games by `{gameId}`, but the public API never
shows game ids: the website knows games by slug. Open points: how to name games, how to keep the counter
right, what a sync does with games players cannot see, and how a new play reaches the account.

## Decision

- **Games are named by slug** in the routes and bodies (`/v1/me/favorites/{slug}`, `{ slugs }`,
  `{ plays: [{ slug, playedAt }] }`). The rows keep the game's id, so a renamed game stays in the lists; the
  browser's own copy may lose a renamed game, which the next sync repairs from the account.
- **Only public games** can be added, and lists show only public games (tiles from the public games service).
  A favorite or play whose game is hidden later stays in the database and shows again when the game comes
  back. Unknown and hidden slugs in a sync are ignored, not refused.
- **Favorites need a confirmed email** (auth-and-permissions.md section 11); `403 EMAIL_NOT_VERIFIED`
  otherwise. Recently played works for every logged-in player.
- **The counter moves in the same SQL statement as the rows** (`INSERT … ON CONFLICT DO NOTHING RETURNING`
  feeding `UPDATE games SET favorites_count = favorites_count + 1`, and the same for delete), so requests
  at once never miscount. Plain SQL also leaves the game's `updated_at` alone: it is the admin panel's
  stale check, and a visitor's favorite must not make an admin's open form stale.
- **At most 1,000 favorites** per player (`FAVORITES_MAX`): adding one more is `422 FAVORITES_LIMIT`; a sync
  adds what fits and drops the rest. Add and remove are idempotent (`204` either way).
- **Favorites list** is paginated, newest first. **Sync** answers every favorite slug (newest first, up to the
  limit), so the browser can keep a copy for the hearts on game tiles.
- **Recently played** keeps one row per game with its latest time; a sync never moves a game back to an older
  time, a time in the future counts as now, and only the newest 50 games stay (`RECENTLY_PLAYED_LIMIT`).
  The website records a new play by syncing that one play; there is no separate "add" route.
  `play_count` stays at its first value: plays are counted in Phase 7 analytics.

## Why

- Slugs are what the website has; exposing ids only for this would add a second public name for games.
- Counting in the statement that changes the rows is the simplest way to be right under concurrency, without
  locks or a recount job.

## Consequences

- The website keeps favorites and recent plays by slug in the browser (P3-FE-10, P3-FE-11) and syncs them
  after login (P3-FE-16).
- Account deletion (P3-BE-14) must lower `favorites_count` for the player's favorites.
