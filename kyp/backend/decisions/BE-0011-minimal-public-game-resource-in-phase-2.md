# BE-0011 — A minimal public game resource comes in Phase 2

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | The team, at P2-FE-13 (the minimal game page needs a public read; all public endpoints were in Phase 3) |
| **Affects** | `apps/api/src/modules/games/games.routes.ts` and `games.public-*.ts`, `packages/validation/src/games/public-game.schemas.ts`, [../api-design.md](../api-design.md), [../plans/phase-2-game-management.md](../plans/phase-2-game-management.md) (P2-BE-27), [../plans/phase-3-public-experience.md](../plans/phase-3-public-experience.md) (P3-BE-02), [../../frontend/game-player.md](../../frontend/game-player.md) section 2 |

## Context

Phase 2 ends with a published game playable on the public site: P2-FE-13 builds a minimal `/games/{slug}`
page and is "done when a game published from the admin panel can be opened and played". The backend plan
put every public read endpoint in Phase 3 (P3-BE-02), so nothing gave the page the game.

The player needs every field of `PlayableGame` (`packages/game-adapters/src/types.ts`). Two of them,
`requiresKeyboard` and `requiresWebGL`, are not stored anywhere.

## Decision

- **One endpoint moves to Phase 2: `GET /v1/games/{slug}`**, with only what the minimal page shows: slug,
  title, short description, icon and artwork URLs, the primary category (when visible) and `play`. The list,
  `…/related`, `…/play` and the rest of the page stay in Phase 3, where P3-BE-02 grows this same resource.
- **`play` is the player's `PlayableGame`** without the page's own fields: a union on `integrationMethod`, a
  hosted game with `buildId`, `entryPoint` and `runtimeParameters`, an external game with `externalUrl`.
- **Public means:** `PUBLISHED`, not in the bin, not disabled, and something to play (a `READY` active
  build whose files exist and that has an entry point, or an external URL). Anything else is
  `404 NOT_FOUND`, the same answer as an unknown slug.
- **Its own repository select, service and mapper** (`games.public-repository.ts`,
  `games.public-service.ts`, `games.public-mapper.ts`; the route is in `games.routes.ts`, the module's public
  routes file). The
  select reads only columns the public may see; a unit test checks the output against a denylist of
  internal fields.
- **Derived fields:**
  - `requiresKeyboard` is the runtime configuration's `isDesktopOnly`, and a desktop-only game lists only
    `DESKTOP` among its devices. The player treats only a desktop as having a keyboard, so the two agree.
  - `requiresWebGL` is true for the engines that cannot draw without it: Unity, Godot, PlayCanvas and
    three.js. Phaser and plain HTML5 games can fall back to a 2D canvas. (Unity is checked for WebGL 2 by
    its adapter in any case.)
  - `engine` is the game type; a game whose type was never detected plays as `EXTERNAL_IFRAME` (external),
    `CUSTOM` (custom) or `HTML5`.
  - A game without a saved runtime configuration uses the defaults.
- **`Cache-Control: public, max-age=60`**, as for every public item ([../caching.md](../caching.md)
  section 8).

## Why

- The phase's goal (play a published game on the site) cannot be met without a public read.
- Moving one read is smaller and safer than building the whole public catalogue early.
- A separate select and mapper keep admin and public shapes apart, as [../api-design.md](../api-design.md)
  requires.
- Deriving the two requirements avoids two new admin fields that would say nearly the same as fields that
  exist.

## Other options

| Option | Why not |
|---|---|
| Build all of P3-BE-02 now | The list, filters, related games and `/play` are not needed yet and depend on P3-BE-01. |
| The website reads the admin API | The website has no admin session, and admin answers hold internal fields. |
| New `requires_keyboard` and `requires_webgl` columns | Two more settings for the admin that mostly repeat desktop-only and the engine. Can be added later if a game needs them. |

## Consequences

- Until P3-BE-07 wires the website's cache refresh, the website learns of a publish, an unpublish or an
  activation only when its cached copy runs out: one minute, set by P2-FE-13
  ([FE-0020](../../frontend/decisions/FE-0020-minimal-game-page-cache-index-and-player-loading.md)).
  *Update (P3-PL-02):* the API now refreshes the website on every change, and the website keeps a game for
  a day.
- P3-BE-02 extends `PublicGameSchema` and keeps the mapper's denylist test.
