# AD-0012 — Featuring a game is a game edit, for published games

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | Team (P3-AD-06) |
| **Affects** | `apps/admin/features/games` (`lib/featuring.ts`, `game-featured-section.tsx`, the games list), [../roles-and-permissions.md](../roles-and-permissions.md), [../screens.md](../screens.md), [../../backend/api-design.md](../../backend/api-design.md) |

## Context

The Phase 3 plan gated the featured toggle by `games.publish`. The API built in Phase 2 saves `isFeatured`
with `PATCH /v1/admin/games/{gameId}`, which needs `games.edit`. P3-PL-01 asked this step to make the API and
the panel agree. The plan also says an unpublished game cannot be featured.

## Decision

- Featuring stays a game edit: the switch on the Publication tab and Feature / Unfeature in the games list's
  row menu need `games.edit`, and save with the same `PATCH` (`isFeatured` and the `updatedAt` read).
- Only a published game can be featured. The panel says why for any other status ("Only a published game can
  be featured: the homepage shows published games only. Publish it first.") and sends nothing. A featured
  game can always be unfeatured, whatever its status.
- The API keeps accepting the flag for any status: the homepage and every public list show published games
  only, so a flag on a hidden game shows nothing.

## Why

- Every built-in role with `games.edit` also has `games.publish` (Game Manager, Administrator, Super
  Admin), so the choice only matters for custom roles. Featuring changes where a public game is shown, not
  whether it is public: that is what `games.publish` guards.
- One route for the game's fields keeps one stale-update rule and one cache refresh. A route of its own would
  add a second way to change the same row for no gain in safety.
- Refusing on the API too would block a harmless case (unfeaturing after a hide that went through another
  admin) or need its own exception. The public filter already makes the flag safe.

## Consequences

- [../roles-and-permissions.md](../roles-and-permissions.md) lists the featured toggle under `games.edit`.
- If featuring ever needs its own permission, add a route for it and remove `isFeatured` from
  `UpdateGameBodySchema` in the same change.
