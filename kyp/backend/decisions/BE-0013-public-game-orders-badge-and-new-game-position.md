# BE-0013 — Public game orders, the badge rule and where a new game ranks

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-02 (the public game list needs orders and badges before Phase 7 counts plays) |
| **Affects** | `apps/api/src/modules/games/games.public-*.ts` and `games.routes.ts`, `games.service.ts` and `games.repository.ts` (create and duplicate), `packages/validation/src/games/public-game.schemas.ts`, [../api-design.md](../api-design.md), [../plans/phase-3-public-experience.md](../plans/phase-3-public-experience.md) (P3-BE-02), [../../frontend/routing-and-rendering.md](../../frontend/routing-and-rendering.md) section 4 |

## Context

`GET /v1/games` feeds the website's game lists: all games, new, popular, trending, a category, a tag. The
website's sort switch offers Popular, Newest and Top rated (`?sort=popular|new|rated`, routing-and-rendering.md
section 4), and `/trending-games` needs a trending order. The design system says badges (NEW, HOT, TOP)
"follow real rules" and numbers are real.

Nothing measures popularity, trends or ratings yet: `plays_count`, `popularity_score` and `trending_score`
stay 0 until Phase 7, and votes arrive with P3-BE-12. The only real ranking signal today is the admins'
manual order (`games.sort_order`, P2-BE-24), in which every game nobody placed holds the same number, after
the placed ones. A game created after the last save of that order held the default `0`, so it ranked with
the placed games.

## Decision

- **One `sort` parameter with named orders:** `popular` (the default), `new`, `trending`, `rated`. They are
  ranking rules, not columns, so they do not use the `-field` form of [../../api-design.md](../../api-design.md)
  section 6. The `list` filter the API table first named is this parameter. Anything else is `400`.
- **The orders until Phase 7:**
  - `new`: `published_at` descending.
  - `popular` and `trending`: `sort_order` ascending, then `published_at` descending (placed games in the
    admins' order, then the rest newest first).
  - `rated`: `likes_count` descending, `dislikes_count` ascending, then the Popular order. Until votes exist
    (P3-BE-12) it is the Popular order.
  - Every order ends with the id, so pages never overlap or skip a game.
- **One badge, from real rules only:** `NEW` for a game published 14 days ago or less
  (`NEW_BADGE_DAYS`). `HOT` and `TOP` are in the contract but never given until Phase 7 calculates trending
  and ratings; the field is `null` when no rule applies.
- **A new or copied game takes the position of the games nobody placed** (the largest `sort_order`), read
  under the same lock as an order save, so it ranks with them, newest first, until an admin places it.
- **The related games** (`…/related?limit=`, default 12, at most 24) score 1 for the same primary category
  and 1 per shared visible tag; ties follow the Popular order. Only games with a score above 0 are listed.
  It is a short ranked list, so it has a limit and no pages.
- **Filters:** `category` matches any of a game's categories, `tag` any of its tags; a hidden or deleted
  category or tag matches nothing. `device` matches the stored devices, and a desktop-only game matches only
  `DESKTOP` (as `commonGamePlay` decides).

## Why

- Named orders match the website's own `?sort=` values one for one, and say what they mean; a column form
  would expose columns that Phase 7 replaces.
- The manual order is the only honest popularity signal before analytics. Falling back to newest first for
  games nobody placed keeps fresh games visible.
- A badge computed from the publication date is real; HOT and TOP have no data behind them yet.
- Without a position for new games, every new game jumped to the top of Popular until the next order save.

## Other options

| Option | Why not |
|---|---|
| `?list=new|popular|trending` plus `?sort=-field` | Two parameters for one choice, and the field form exposes columns. |
| A new game gets the largest `sort_order` + 1 | It would rank after every unplaced game, while unplaced games are meant to be newest first. |
| HOT for the newest few games, TOP for the most liked | Rules that only imitate the real ones; the design system forbids invented signals. |
| Related games by full-text similarity | Heavier, and category and tags are what admins curate. |

## Consequences

- Phase 7 (P7-BE and P7-FE-07) replaces the Popular, Trending and Top rated rules and gives HOT and TOP
  from the calculated scores; the parameter and the contract stay.
- When every game was placed by an order save, the largest `sort_order` is the last placed game's, so a new
  game ranks just above it (newest first) until the next save. A rare case, and a harmless one.
- `games.public-mapper.test.ts` keeps the denylist; `playsCount` is public now (shown only when above 0).
