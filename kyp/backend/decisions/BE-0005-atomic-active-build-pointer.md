# BE-0005 — Publishing a version and rolling back are one atomic pointer change

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `games` and `game_builds` tables, the `games` and `game-builds` modules, storage key layout, website cache refresh |

## Context

The spec requires: independent build versions per game, private preview of a version, publishing a new
version without interrupting the current one, rollback to an older version, immutable build URLs and an
atomic active-version update.

Game files are cached hard by the CDN, so replacing files in place is not an option: visitors would get a
mix of old and new files.

## Decision

- Every build is stored under its own immutable prefix:
  `games/{gameKey}/builds/{buildId}/…`, served at `https://{gameKey}.<GAME_DOMAIN>/{buildId}/…`.
  Files of a `READY` build never change.
- A game points at its live build with one column: **`games.active_build_id`**.
- **Activating** a build is one database transaction: lock the game row, check the build is `READY` and
  belongs to the game, set `active_build_id`, write the audit log. Then refresh the game's website cache tag.
  *As built (P2-BE-20):* activation also refuses a build whose files were deleted, and sets the game's
  engine and the build's `activated_at`. The website cache refresh is not sent yet: nothing in the API or
  worker calls the website's `/internal/revalidate` until P3-BE-07 adds the sender (the Phase 2 game page
  keeps a game for one minute, FE-0020).
  *Update (P3-BE-07, P3-PL-02):* activation now refreshes the game's tag through the cache invalidator, and
  the website keeps a game for a day.
- **Rollback is the same action** with an older build id. There is no separate rollback mechanism.
- Publishing a *game* (making its page public) is a separate action from activating a *build*.

## Why

- The switch is truly atomic: at any instant the game has exactly one active build.
- Files can be cached for a year with `immutable`, because a URL's content never changes.
- A visitor who is already playing keeps loading the old build's files; nothing breaks under them.
- Rollback is instant and needs no file copying.
- Uploading and processing a new build cannot affect the live game by construction.
- Two admins activating at once are serialised by the row lock.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Immutable prefixes + pointer column (chosen) | Atomic, cache-friendly, instant rollback | Old builds use storage until cleaned up |
| A stable URL (`/current/…`) whose files are replaced | One URL forever | Not atomic; CDN and browser caches serve mixed versions; rollback means re-uploading |
| A pointer file in storage (`active-build-reference`) read by the proxy | Works without the database | A second source of truth; needs cache control on the pointer; harder to make transactional with the audit log |
| Copy the build to a "live" prefix on publish | Simple URL | Slow for large builds; not atomic; doubles storage |

## Consequences

- The game page must get the current build id from the API. The website's cache for that game is refreshed
  on every activation, and the `/play` endpoint has a short cache time.
- Old builds accumulate. A retention job keeps the newest N inactive builds and deletes the rest; the active
  build can never be deleted.
- Because the game key (not the build id) is the origin, a game keeps its browser storage (saved progress in
  `localStorage`) across versions and rollbacks.
- The spec's `active-build-reference` in storage is replaced by the database column.

## As built (P2-BE-20, 2026-12-06)

The lock is `SELECT … FOR UPDATE` on the game row (`lockGame` in `game-builds.repository.ts`). A test
starts two activations at once, five times over, and each time the second sees the first's result as its
previous build. Removing the lock makes that test fail. A second activation is not refused; it simply runs
after the first.

## When to revisit

If builds must be promoted gradually (for example 10% of visitors on the new version), the pointer would
become a small table of weighted pointers. That would be a new decision.
