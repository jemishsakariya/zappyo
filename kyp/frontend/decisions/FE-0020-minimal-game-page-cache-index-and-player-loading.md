# FE-0020 — The minimal game page: a one-minute cache, no indexing, and the player in its own file

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | The team, at P2-FE-13 |
| **Affects** | `apps/web/app/(catalog)/games/[slug]/page.tsx`, `apps/web/services/games.service.ts`, `apps/web/features/player/`, [../routing-and-rendering.md](../routing-and-rendering.md), [../performance.md](../performance.md) section 5 |

## Context

P2-FE-13 puts the first public game page on the site, before the rest of the public experience. Three
rules from the docs do not fit it yet:

- A game page is cached under `game:{slug}` for a day, and the API refreshes the tag on every change. The
  API does not send refreshes until P3-BE-07.
- A game page is indexed. The minimal page has only a title and one short sentence.
- The performance budget says the player core is "loaded on Play". The player's idle screen (artwork, Play
  button, the device line and warnings) is part of the player core (`GamePlayerStage`, P2-FE-10).

## Decision

- **The website keeps a game for 60 seconds** (`GAME_LIFETIME_SECONDS` in `games.service.ts`), under
  `game:{slug}`, until P3-BE-07 refreshes the tag. Then it becomes `CACHE_LIFETIME_SECONDS.item`.
  *Update (P3-PL-02, 2026-12-16):* done. The API refreshes the tag on every change (P3-BE-07), shown end to
  end by `tests/e2e/public-site/cache-refresh.spec.ts`, so the game is kept for `CACHE_LIFETIME_SECONDS.item`
  (a day) and `GAME_LIFETIME_SECONDS` is gone.
- **The minimal page is `noindex, follow`.** The full page (Phase 3) is indexed.
- **The player is its own JavaScript file**, loaded with `next/dynamic` and still rendered on the server,
  so the Play screen is in the HTML. Its file loads with the page, not on Play. Measured at this step
  (gzipped): the page adds 1.9 KiB to the home page's 52.7 KiB, and the player file is 11.8 KiB, so the
  game page needs 13.7 KiB more than the home page before Play, against a budget of 40 kB.
  *Update (P3-PL-05, 2026-12-16):* `next/dynamic` is gone; `GamePagePlayer` imports `PlayerFrame`
  directly. A dynamic boundary suspends on the server while its file loads, so the HTML streamed a 16:9
  placeholder first and the player about 50 KB later. A browser that painted in between saw the player card
  (stage and action bar, 447px on a phone) replace a 216px placeholder: a layout shift of 0.135 on the
  phone game page, every run in CI's Lighthouse job. Next.js already splits client code by route and only
  the game page imports the player, so its code still loads on that page alone (checked: no chunk of the
  home page holds it), and the game page still needs 14 KiB more than the home page.
  `tests/game-page-content.spec.ts` checks the server HTML has the Play screen before the page content and
  no placeholder.

## Why

- One minute is short enough for an admin to see a publish, an unpublish or a new build, and long enough
  that the API is not asked on every visit.
- A thin page in search results is worse than none; it is indexed once it has its content.
- The player is far below the budget, so splitting its idle screen from the core would add code and a
  second Play screen to keep in step, for no gain the visitor would notice. The file is separate, so only
  the game page loads it.

## Other options

| Option | Why not |
|---|---|
| Keep the one-day cache now | A published, hidden or rolled-back game would show the old state for up to a day. |
| Render the page with no cache | Every visit would call the API; the tagged cache is how every page works (FE-0012). |
| Load the player only on Play, with a light idle screen in the website | A second idle screen and its warnings to maintain, to save 11.8 KiB that is within budget. |

## Consequences

- P3-BE-07 must refresh `game:{slug}` on every change that affects the page; then the lifetime goes back to
  a day (noted in that step).
- The bundle check of Phase 8 measures the game page with the player file included. If the player grows
  past the budget, its idle screen moves out of the core then.
