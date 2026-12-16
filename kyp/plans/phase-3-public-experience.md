# Phase 3 — Public Gaming Experience · Platform overview

| | |
|---|---|
| **Status** | Done (2026-12-16) |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phase 2 done |
| **Last updated** | 2026-12-16 |

## Goal

At the end of Phase 3 a visitor can open Zappyo, browse the homepage, categories and lists, search, open a
game page, press Play and play — on desktop, tablet and phone — and keep favourites and recently played
games. The site looks and behaves like the owner's prototype, built on real data that admins control.

## Read first

- [../project-understanding.md](../project-understanding.md) — sections 5.3 and 5.4
- [../frontend/prototype-reference.md](../frontend/prototype-reference.md) and
  [../frontend/ui-ux-design-system.md](../frontend/ui-ux-design-system.md)
- [../frontend/routing-and-rendering.md](../frontend/routing-and-rendering.md), [../frontend/performance.md](../frontend/performance.md)
- [../frontend/game-player.md](../frontend/game-player.md)
- [../backend/caching.md](../backend/caching.md)

## Area plans for this phase

| Area | Plan | Builds |
|---|---|---|
| Backend | [backend/plans/phase-3-public-experience.md](../backend/plans/phase-3-public-experience.md) | Public read endpoints, search, homepage sections, collections, favourites, ratings, recently played, player accounts, cache refresh signals |
| Frontend | [frontend/plans/phase-3-public-experience.md](../frontend/plans/phase-3-public-experience.md) | Homepage, listing pages, category, tag and collection pages, the full game page, search, favourites, recently played, account screens, responsive polish |
| Admin panel | [adminpanel/plans/phase-3-public-experience.md](../adminpanel/plans/phase-3-public-experience.md) | Homepage section editor, collections, featured and ordering controls |

## In scope / Out of scope

- **In:** everything a visitor sees and does to find and play games; on-demand cache refresh between the
  API and the website; performance measurement; end-to-end scenarios 8 and 12.
- **Out:** metadata, sitemaps, structured data, CMS pages and blog (Phase 4) — pages built here must leave
  clean places for them; ads (Phase 5) — pages reserve the ad slot spaces from the prototype but show
  nothing; analytics events beyond what trending needs (Phase 7).

## Order of work

```text
1. Platform: PL-01              (phase review)
2. Backend: public endpoints → search → homepage sections and collections → player features
3. Admin panel: homepage sections, collections, ordering   (needs the backend endpoints)
   Frontend: listing pages → game page → homepage → search → favourites/recent → accounts
4. Platform: PL-02 → PL-05     (cache refresh check, performance baseline, e2e, phase review)
```

## Steps

- [x] **P3-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 3 plans against the code from Phases 1–2 and correct them. Confirm the
    `Proposed` decisions this phase depends on. The owner supplied the Zappyo logo on 2026-12-05
    (`kyp/reference/brand/`); use it from the start, with no placeholder.
  - **Where:** `kyp/plans/`, the three area `plans/` folders.
  - **Depends on:** Phase 2.
  - **Done when:** each plan's change log has a "reviewed at phase start" line.
  - **Tests:** none (documentation step).
  - **Done (2026-12-15):** started at the owner's request while Phase 2 waits only for the owner's builds (a
    Unity WebGL build with the decompression fallback, one with our Unity bridge, and Construct); nothing in
    Phase 3 needs them. No decision this phase uses is still `Proposed` (FE-0005, FE-0006, FE-0007, BE-0002,
    BE-0003 and the rest are `Accepted`). The logo is already in the header (`features/navigation/components/logo.tsx`).
    Plan changes: database-design.md gains a `CATEGORY` homepage section type (a row of one category's
    games, which the admin plan's "category row" needs); notes on P3-BE-05 (collection covers in the media
    "in use" check), P3-BE-06 (section types against the prototype, Most played until Phase 7), P3-BE-12
    (anonymous votes need a stable voter id), P3-FE-03 (no invented play counts), P3-FE-09 (where the search
    box lives), P3-AD-03 (type names) and P3-AD-06 (the featured flag's permission), and on P3-PL-03 below.

- [x] **P3-PL-02 — Prove on-demand cache refresh end to end**
  - **Do:** Wire the path "admin changes something → API signals the website → the cached page refreshes".
    Protect the website's refresh endpoint with a shared secret. Cover publish, unpublish, edit, slug
    change, category change and homepage section change.
  - **Where:** `apps/api` cache signals, `apps/web` refresh endpoint, `.env.example`.
  - **Depends on:** backend and frontend cache steps of this phase.
  - **Done when:** a published change is visible on the public page within seconds without a redeploy, and
    an unpublished game returns `404` immediately.
  - **Tests:** integration test for the signal; end-to-end test: edit a game title in admin, reload the
    public page, see the new title; a refresh call without the secret is refused.
  - **Plan change (P2-PL-07 review, 2026-12-14):** the website half exists since Phase 1:
    `POST /internal/revalidate` (`apps/web/app/internal/revalidate/route.ts`, `lib/revalidate.ts`) refreshes
    the tags it is sent and refuses a call without the `REVALIDATE_SECRET` header (FE-0012). Nothing in the API
    or worker calls it yet (the Phase 2 end-to-end tests call it themselves, `refreshGameOnWebsite` in
    `tests/e2e/fixtures/website.ts`); this step proves the sending side that P3-BE-07 builds.
  - **Plan change (P3-BE-07, 2026-12-15):** the sending side is built (BE-0018) and the browser tests' worker
    has `WEB_INTERNAL_URL`. Once the end-to-end test passes, set the website's game-page lifetime
    (`GAME_LIFETIME_SECONDS` in `apps/web/services/games.service.ts`, 60 seconds since P2-FE-13) back to
    `CACHE_LIFETIME_SECONDS.item`, and drop `refreshGameOnWebsite` where the API's own refresh now covers it.
  - **Built (2026-12-16):** the website keeps a game for a day again (`CACHE_LIFETIME_SECONDS.item` in
    `apps/web/services/games.service.ts`); the API's refresh brings changes in. `refreshGameOnWebsite` is now
    called only where a test publishes straight in the database (`publishRealBuild` with a database publish);
    scenario 15 and every panel publish rely on the API. `tests/e2e/public-site/cache-refresh.spec.ts`: a game
    and its category page are read once (so they are cached), then a title edit, a slug change (the new path
    shows the game, the old one answers `404`), a category rename and hiding the game (the page answers `404`)
    each reach the website on their own, read again until the change is there (up to 30 seconds, in practice
    a few seconds); a refresh call with no secret or a wrong one is refused with `401`. Publish, unpublish and a
    homepage section change are covered end to end by scenarios 7 and 11 and `public-site/` (P3-AD-09); the
    signal itself by the API's `cache-refresh.integration.test.ts` and the worker's
    `revalidate-web-cache.integration.test.ts` (P3-BE-07).
  - **Tests (passed, 2026-12-16):** `public-site/cache-refresh.spec.ts` 2 passed on Desktop Chromium and on
    Phone Chromium; `real-builds/game-page.spec.ts` 11 passed on Desktop Chromium (every real build, the Unity
    brotli build published through the panel); `games.service.test.ts` 8 passed; e2e `tsc` and ESLint clean.

- [x] **P3-PL-03 — Performance baseline**
  - **Do:** Add Lighthouse CI for the homepage, a category page and a game page (before Play), on mobile
    and desktop profiles, against the Core Web Vitals targets. Start as a report; it becomes a hard gate in
    Phase 8. Seed enough realistic games (with real images) for the measurement to mean something.
  - **Where:** `.github/workflows/`, `scripts/` (seed data).
  - **Depends on:** frontend homepage, listing and game page steps.
  - **Done when:** every pull request shows the three pages' scores, and the numbers are recorded in
    [../frontend/performance.md](../frontend/performance.md).
  - **Tests:** the Lighthouse run itself; a check that layout shift stays at or under 0.1 with empty ad slots.
  - **Plan change (P3-PL-01 review, 2026-12-15):** no demo content exists yet: `pnpm db:seed`
    (`packages/database/prisma/seed/seed.ts`) seeds permissions and roles, settings and the first admin
    only. The "Demo categories and games" seed of [../backend/database-design.md](../backend/database-design.md)
    section 15 (development only) is built here, with images we are allowed to use (made by us or
    generated), never copied from other sites.
  - **Built (2026-12-16, decision 0024):** `pnpm db:seed:demo` (`scripts/seed-demo.ts`, `scripts/src/demo/`)
    adds 8 categories and 40 published games with invented names and numbers; each game is the SDK's Canvas
    example as a READY build, with an icon and a thumbnail the script draws (shapes, no text) and the worker's
    real `process-image` job turns into WebP and AVIF. It runs again safely and refuses production.
    `pnpm lighthouse` (`scripts/lighthouse.ts`, `scripts/src/lighthouse/`, `@lhci/cli`) measures `/`,
    `/category/action` and `/games/neon-runner` three times each on the phone and desktop profiles, writes
    the table to the console, `lighthouse-report/summary.md` and the GitHub job summary, and keeps the
    reports as the CI artifact `lighthouse-report`. CLS over 0.1 (median, with the empty ad slots drawn) fails
    the job; LCP, TBT, performance and accessibility warn. CI job "Lighthouse (website)" builds the website,
    starts the worker, seeds the demo catalogue, starts the API and the website and runs it on every pull
    request and push. The baseline is in [../frontend/performance.md](../frontend/performance.md) section 11.
  - **Tests (passed):** `scripts` unit tests for the catalogue (unique slugs and keys, every category used,
    numbers stable), the drawn pictures (sizes, PNG) and the Lighthouse configuration (pages, profiles,
    assertions, summary table): 14 tests, 52 in the package; type check and lint clean. The demo seed run
    locally published 40 games (80 pictures processed by the worker) and reported "all there already" on the
    second run. `pnpm lighthouse` run locally: CLS 0.000 to 0.001 on all six page and profile pairs (exit
    code 0); scores in performance.md section 11.

- [x] **P3-PL-04 — End-to-end scenarios for the public site**
  - **Do:** Write Playwright scenario 8 (a visitor discovers a game from the homepage, from a category and
    from search, opens it and plays it) and scenario 12 (after unpublishing, the game page, its list
    entries, search results and its game host all stop serving it). Add: favourites and recently played
    survive a reload; the game does not load before Play is pressed; the sidebar collapses; the theme
    switch works; a phone in the wrong orientation sees the rotate hint.
  - **Where:** `tests/e2e/`.
  - **Depends on:** all backend, frontend and admin steps of this phase.
  - **Done when:** the scenarios pass on desktop browsers and mobile viewports.
  - **Tests:** the scenarios themselves, plus an axe accessibility check on each page type.
  - **Plan change (P2-PL-07 review, 2026-12-14):** use the Phase 2 harness in `tests/e2e/`: it starts the
    API, the worker, the admin panel and the website (ports 4101, 4102, 3101, 3102), the game-host proxy, and
    publishes real builds through the admin panel (`fixtures/website.ts`: `publishRealBuild`, `pressPlay`).
    Its five browser projects are the desktop and phone runs this step needs. The "game does not load before
    Play" check exists for the minimal page (`real-builds/game-page.spec.ts`); keep it on the full page.
  - **Built (2026-12-16):** `scenarios/08-visitor-discovers-and-plays-a-game.spec.ts`: a real build published
    through the panel and put in a hand-picked homepage section is found from the homepage, its category page
    and the header search; each time its page opens with nothing of the game loaded (no frame, no request to
    the game host); Play loads and plays it; hearted, it is in Favorites, and it is in Recently played, both
    still there after a reload. `scenarios/12-an-unpublished-game-is-gone-everywhere.spec.ts`: a published
    real build is on its page, a homepage section, its category page, search and its game host; hidden from
    the Publication tab, its page answers `404` (and draws no player), the lists and the homepage drop it, and
    the game host answers `404` for its files. `public-site/visitor-features.spec.ts`: the sidebar collapses
    to the 64px rail and stays so after a reload (the drawer opens and closes on a phone); the theme switch
    keeps its choice after a reload; a phone held upright is asked to turn for a landscape game, which starts
    once turned; axe finds nothing on the whole page of the home, category, game, search, favourites,
    recently played and not-found pages. `homepage-and-settings.spec.ts` moved to a "Site-wide Chromium"
    project that runs after the five browser projects, because the new scenarios add homepage sections while
    it saves the order (kyp/testing.md section 6).
  - **Tests (passed, 2026-12-16):** the three files on all five browser projects: Desktop Chromium, Firefox,
    WebKit, Phone Chromium and Phone WebKit, 27 passed and 3 skipped by design (the rotate test is for
    phones; one desktop sidebar run first failed on its animated width and was fixed to read the final CSS
    width); "Site-wide Chromium" (`--no-deps`) 5 passed; e2e `tsc` and ESLint clean.

- [x] **P3-PL-05 — Phase review and kyp update**
  - **Do:** Compare each built screen with the prototype screenshots and the design system; list and fix
    differences, or record the reason in the design system. Update the roadmap and "Current state". Review
    the Phase 4 plans.
  - **Where:** `kyp/`.
  - **Depends on:** all other Phase 3 steps.
  - **Done when:** `kyp` matches the code, and the prototype comparison is written down.
  - **Tests:** none (documentation step).
  - **Built (2026-12-16):** every page was compared with the prototype at 1440, 820 and 390px in dark and
    light. Two differences were fixed in code: on a phone the player's start screen clipped its poster, so
    the big icon is left out on stages under 320px high (a container query in `GamePlayerStage`); the
    trending chips' tap areas overlapped when they wrapped on a narrow phone, so the chip rows get a 10px gap
    on touch screens. The rest is written down as accepted differences in
    [prototype-reference.md](../frontend/prototype-reference.md) ("Phase review (P3-PL-05)"): HOT and TOP
    badges (Phase 7), no Log in button while player registration is off (FE-0025), the footer and menus as a
    fixed default until admins manage them (P4-FE-11), More like this, and the stage shape. Three read-only reviews
    (website, backend, admin panel) compared kyp with the code; the docs they found out of date were fixed
    (routing-and-rendering, ui-ux-design-system, both folder-structure files, caching, api-design,
    database-design, security rate limits, auth-and-permissions, BE-0003, the admin screens and roles, and
    every README), and the Phase 4 plans got notes for what Phase 3 left them (P4-FE-01, 02, 07, 10, 11, 12,
    14; P4-BE-04, 11, 13; P4-AD-02, 15). The roadmap and "Current state" say Phase 3 is done. CI's
    Lighthouse run on the review commit showed a layout shift of 0.137 on the phone game page: the player
    came through `next/dynamic`, so the server streamed a placeholder first. The player is now imported
    directly (FE-0020 update), and `@zappyo/validation` is marked free of side effects, which drops the admin
    schemas from the website. The JavaScript size was checked by hand: 279 KiB shared against the 110 kB
    budget, handed to P8-FE-02 ([performance.md](../frontend/performance.md) section 11).
  - **Tests (passed, 2026-12-16):** for the two fixes, a new website test that every part of the start
    screen lies inside the stage on a phone (Phone Chromium), and one that the trending chips wrap on a 360px
    phone with no tap area overlapping another; both pass locally and in CI (website job on acd14ef), with
    the `game-adapters` player tests (200), ESLint and `tsc`. Not done: a test on a real phone; the phone
    checks ran in Playwright's emulated Pixel 7 and iPhone. For the player fix: a website test that the
    server HTML has the Play screen before the page content and no placeholder (Desktop Chromium); the
    layout shift measured on the phone game page went from 0.135 to 0.001 in three runs, and the local
    `pnpm lighthouse` shows 0.001; website unit tests (87 files, 440 tests), ESLint, `tsc` and the admin
    panel build pass.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Search query building, list sorting and paging, favourites and recent-list logic, player state machine (in the area plans) | Vitest |
| Integration | Public endpoints return published data only; search; cache refresh signal | Vitest + real services |
| End-to-end | Scenarios 8 and 12; favourites; lazy game loading; responsive layouts; accessibility checks | Playwright + axe |
| Performance | Homepage, category page, game page | Lighthouse CI |
| Manual checks | Side-by-side comparison with the prototype; real phone test of the game player | — |

## Exit criteria — Phase 3 is done when

- [x] All steps in this plan and the three area plans are ticked.
- [x] Every homepage section in the prototype exists, runs on real data, and can be reordered, renamed and hidden from the admin panel (P3-BE-06, P3-FE-04, P3-AD-02 and P3-AD-03; `homepage-and-settings.spec.ts`).
- [x] A game never starts downloading before the visitor presses Play (scenario 8 and `real-builds/game-page.spec.ts` check no frame and no request to the game host before Play).
- [x] Unpublished, draft and hidden games are unreachable on every public route (scenario 12; the backend's public-endpoint integration tests).
- [x] Pages work at phone, tablet and desktop widths, in dark and light themes, with keyboard only (P3-FE-17 and P3-FE-18 tests, `visitor-features.spec.ts` with axe on every page type; emulated phones, not a real one).
- [x] Lighthouse results are recorded for the three key pages ([frontend/performance.md](../frontend/performance.md) section 11; CI keeps each run's reports).

## Docs to update when this plan is finished

- [../frontend/ui-ux-design-system.md](../frontend/ui-ux-design-system.md),
  [../frontend/prototype-reference.md](../frontend/prototype-reference.md),
  [../frontend/routing-and-rendering.md](../frontend/routing-and-rendering.md),
  [../frontend/performance.md](../frontend/performance.md), [../backend/api-design.md](../backend/api-design.md),
  [../backend/caching.md](../backend/caching.md), [../README.md](../README.md), [README.md](./README.md).

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| None | — | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | Recorded the owner's answer of 2026-12-05: the logo is supplied, so branding is no longer blocked. |
| 2026-12-14 | Reviewed against Phase 2 as built (P2-PL-07): notes on P3-PL-02 (the website's refresh endpoint and secret exist; only the sending side is missing) and P3-PL-04 (use the `tests/e2e/` harness). P3-PL-01 still runs at phase start. |
| 2026-12-15 | **Reviewed at phase start (P3-PL-01).** Phase 3 started at the owner's request with Phase 2 waiting only for the owner's builds. No `Proposed` decisions. Plan changes in the four plans and a `CATEGORY` homepage section type in database-design.md (see the P3-PL-01 note). |
| 2026-12-16 | P3-PL-02 done: an end-to-end test shows a title, slug, category and visibility change reaching the cached website on its own, and a refresh without the secret refused; the game page is kept for a day again. |
| 2026-12-16 | P3-PL-04 done: scenarios 8 and 12, the visitor features (sidebar, theme, rotate hint, axe on each page type) on all five browser projects; the homepage tests run in their own project after the others. |
| 2026-12-16 | P3-PL-03 done: the demo catalogue seed and the Lighthouse report on three pages and two profiles, with layout shift as the one gate (decision 0024); baseline recorded in frontend/performance.md. |
| 2026-12-16 | P3-PL-05 done: the phase review fixed the phone player's start screen and the trending chips' tap areas, recorded the accepted differences, brought kyp up to date and left notes in the Phase 4 plans. Exit criteria met; **Phase 3 is done**. |
| 2026-12-16 | Phase review follow-up: the player is rendered in place (no `next/dynamic`) after CI showed a 0.137 layout shift on the phone game page; the shared JavaScript size goes to P8-FE-02. |
