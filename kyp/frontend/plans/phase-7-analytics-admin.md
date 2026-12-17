# Phase 7 — Analytics and Administration · Frontend

| | |
|---|---|
| **Status** | Blocked (built and tested, CI green 2026-12-17; ad revenue numbers wait for the providers' approval, the per-region consent rule for the legal review) |
| **Area** | Frontend |
| **Depends on** | Frontend Phases 2, 3 and 5 done (player events, pages, consent state). Backend Phase 7: analytics ingestion endpoint, popularity and trending calculations. |
| **Last updated** | 2026-12-17 |

## Goal

At the end of this plan the public website reports what visitors do — page views, play clicks, launch
attempts, successful and failed loads, load time, sessions, favorites, votes, searches — to our own
analytics endpoint, in a privacy-conscious way. Trending, popular and most-played lists and the badges show
real, calculated data. Google Analytics can be turned on by admins and loads only with consent.

Most of this phase is backend and admin panel work. The frontend part is small but touches many pages.

## Read first

- [../../backend/analytics.md](../../backend/analytics.md) — event names and payloads are defined there
- [../game-player.md](../game-player.md) (section 12, player events)
- [../ads-and-consent.md](../ads-and-consent.md) (section 6, consent)
- [../performance.md](../performance.md) (section 9, how we measure)
- [../security.md](../security.md)

## In scope / Out of scope

- **In:** the analytics event client, page view tracking, player event wiring, feature events, ad outcome
  events, the optional Google Analytics adapter, switching lists and badges to real
  calculated data.
- **Out:** storing, aggregating and bot-filtering events (backend); dashboards and reports (admin panel);
  revenue reporting (backend, after provider approval). The maintenance page is not part of this phase: it
  was built in Phase 4 (P4-FE-13: `apps/web/lib/maintenance.ts`, `maintenance-page.ts`, `proxy.ts`, and
  `apps/web/tests/site-wide/maintenance.spec.ts`).

## Checked against the code (P6-PL-05, 2026-12-16)

The Phase 6 phase review read this plan against the code; each step has a "Checked against the code" line.
In short: no analytics client exists, but every hook it needs does (player events, the ad outcome
callback, the consent state), and the lists, counts and badges already come from the API. Open questions
are listed in [../../plans/phase-7-analytics-admin.md](../../plans/phase-7-analytics-admin.md); P7-PL-01
settles them.

## Steps

### Event client

- [x] **P7-FE-01 — Analytics event client**
  - **Do:** Build one small client: a typed `track(eventName, payload)` whose names and payloads come from
    the shared Zod schemas; a queue that sends batches to the ingestion endpoint, and flushes with
    `sendBeacon` when the page is hidden; a random per-tab session id kept in memory; no cookies and no
    personal data. It never throws and never blocks the UI. It sends nothing for automated browsers and
    prerendering, and respects the analytics setting and the consent rules defined by the backend doc.
  - **Where:** `apps/web/features/analytics/`.
  - **Depends on:** backend ingestion endpoint and event schemas.
  - **Done when:** any feature can record an event with one typed call, and a failed send is silent.
  - **Tests:** unit — batching by size and time; flush on page hide; invalid payload is dropped and logged
    in development; network failure does not throw and does not retry forever; nothing sent for an
    automated browser; nothing sent when analytics is off.
  - **Checked against the code (P6-PL-05, 2026-12-16):** `apps/web/features/analytics/` does not exist. The
    browser calls the API through `/api` (`BROWSER_API_BASE_URL` in `apps/web/services/api-base-url.ts`,
    rewritten in `apps/web/next.config.ts`), so `connect-src 'self'` already covers
    `/api/v1/analytics/events` and no CSP change is needed. The consent state comes from `useConsent()`
    and `effectiveConsent()` (`apps/web/features/consent/`, `analyticsAllowed`), with the admins' consent
    rules from `GET /v1/ads/config`. Two things to settle at P7-PL-01: (1) analytics.md section 4 counts
    unique visitors with a random first-party id kept for the day, but this step keeps only a per-tab id in
    memory and stores nothing; what the browser stores, and from when (consent), is an owner question that
    also waits for the legal review. (2) Playwright drives an automated browser, so "nothing for automated
    browsers" also silences P7-FE-02 to P7-FE-06, P7-PL-02 and P7-PL-03; they need a test-only way through.
  - **Decided (P7-PL-01, 2026-12-17):** nothing is stored on the device: a random per-tab id in memory only, sent
    with each batch; no id under DNT/GPC (events still sent). No consent needed for counting; nothing is
    sent when public settings say `analyticsCollecting` is false. Automated browsers send nothing unless
    the website config sets `ANALYTICS_COUNT_AUTOMATED_BROWSERS=true` (Playwright website servers only).
    See [decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) sections 3 and 6.
  - **Contracts (2026-12-17, [BE-0030](../../backend/decisions/BE-0030-phase-7-contract-details.md)):**
    `AnalyticsEventBatchBodySchema` (`{ tabId?, entry?, events }`, 1–20 events), `BROWSER_EVENT_NAMES` and
    one properties schema per event in `packages/validation/src/analytics/events.schemas.ts`. Besides the tab
    id, keep in memory how the tab arrived (`entry`: the referrer's host and `utm_source` / `utm_medium` of the
    first page) and send it with each batch: the API reads the traffic source from it. Public settings give
    `analyticsCollecting`, `googleAnalyticsMeasurementId` and `features`.
  - **Built (2026-12-17):** `apps/web/features/analytics/lib/analytics-client.ts` (typed `track`, schema
    check, batches of 20 or after one second, beacon on leaving with a keep-alive fallback, never throws or
    retries), `analytics-page.ts` (one client per page, early events kept until the root layout starts it,
    prerendering waits), `analytics.ts` (browser wiring: `pagehide` and hidden tab flush), `tab-identity.ts`
    (16 random bytes in memory, none under DNT/GPC), `arrival-entry.ts`, `analytics-gate.ts`;
    `services/analytics.service.ts` (`/api/v1/analytics/events`, `keepalive` option added to `apiRequest`);
    `ANALYTICS_COUNT_AUTOMATED_BROWSERS` in `lib/config.ts`, `.env.example` and both Playwright configs'
    website servers; `lib/analytics-settings.ts` (collecting, maintenance; off when settings fail);
    `AnalyticsRoot` in the root layout. [FE-0031](../decisions/FE-0031-analytics-client-page-markers-and-public-ids.md).
  - **Tests (passed, 2026-12-17):** unit `analytics-client.test.ts` (batching by time and size, beacon on
    leaving, fallback, invalid event dropped, never throws on a rejected or throwing send or beacon, no
    retry, bodies parse with `AnalyticsEventBatchBodySchema`), `tab-identity.test.ts` (id matches
    `AnalyticsTabIdSchema`, none under DNT/GPC), `analytics-page.test.ts` (nothing when collecting is off,
    in maintenance or automated unless configured; early events; no tab id under DNT/GPC; cookie, local and
    session storage never written, spied), `page-view.test.tsx` (gate, arrival entry), `config.test.ts`,
    `api-client.test.ts`; Playwright `tests/analytics.spec.ts` (one tab id per tab, nothing in storage) and
    `tests/site-wide/analytics-settings.spec.ts` (collecting off sends nothing).

- [x] **P7-FE-02 — Page views**
  - **Do:** Send `page_view` on first load and on every client navigation, with the page type (home, game,
    category, …), the content id where there is one, the device class and the referrer's host only.
  - **Where:** `apps/web/features/analytics/`, root layout.
  - **Depends on:** P7-FE-01.
  - **Done when:** one view is counted per page shown, including back and forward navigation.
  - **Tests:** Playwright — one event per navigation; correct page type and id on a game page; no full
    referrer URL and no query string values in the payload.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the device class is decided by the API from the
    user agent (analytics.md section 3, P7-BE-03); the browser does not send it. Pages are rendered and
    cached on the server, so the view must be sent by a small client component placed in the root layout
    (`apps/web/app/layout.tsx`) that follows the path.
  - **Built (2026-12-17):** `PageViewTracker` (in `AnalyticsRoot`) sends `page_view` after each committed
    navigation (first load, links, back and forward, a new query on the same path) with the path only, the
    page type and the referrer's host (the first page's referrer, then our own host); `AnalyticsPageMarker`
    on the game page (game id), the category page (category id, plus `category_view`) and the 404 page;
    `page-types.ts`, `page-details.ts`, `page-view.ts`. `/preview/*` and `/internal/*` send nothing. The
    public game and category resources now carry their `id` (`packages/validation`, the API's public
    mappers; FE-0031).
  - **Tests (passed, 2026-12-17):** unit `page-view.test.tsx` (every page type, uncounted paths, marker
    reading, page views parse with `PageViewEventSchema`, referrer host only); Playwright
    `tests/analytics.spec.ts` "a page view for the first page, each client navigation and back, with one tab
    id" (no query string, campaign in `entry`), "a category page also sends category_view…" and "an admin
    preview sends nothing"; the game page view with its id in the player test.

### Game events

- [x] **P7-FE-03 — Player events**
  - **Do:** Wire the player's events to analytics, keeping them clearly separate: play button click,
    launch attempt (iframe created), successful load with duration, failed load with a reason code,
    timeout, unsupported (as its own event, not a failure), session end with duration measured by the
    host. For SDK games with the lifecycle capability, also record started, paused, resumed and game over.
  - **Where:** `apps/web/features/player/`.
  - **Depends on:** P7-FE-01; Phase 2 player events.
  - **Done when:** an admin can tell apart "clicked Play", "tried to load", "loaded" and "actually played".
  - **Tests:** unit — mapping from each player event to the event name and payload. Playwright — play a
    fixture: click, attempt and success events in order with a duration; the never-ready fixture sends a
    timeout event; the desktop-only fixture on a phone sends unsupported and no failure; leaving the page
    sends session end; the SDK fixture sends lifecycle events only when the capability is on.
  - **Plan change (P2-FE-10):** the player ends a session on Restart, on an error and when it leaves the
    page in the app (`onSessionEnd`), but not when the tab is hidden: it pauses the game instead
    ([FE-0017](../decisions/FE-0017-player-controller-hook-and-stage.md)). A tab that is closed while a game
    plays sends no `onSessionEnd`. Send that session's length here, with `sendBeacon` on `pagehide`, from the
    time of the last `ready`; add a test that closing the page while playing sends one session end.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the player events exist in
    `packages/game-adapters/src/player/` (`GamePlayerEvents` in `use-game-player.ts`: `onPlayClick`,
    `onLoadStart` with its cause `play`, `retry` or `restart`, `onReady` with `loadMs`, `onError` with a
    reason, `onTimeout`, `onSessionEnd` with `durationMs` and cause, `onMessage`, and `onEvent`, which also
    carries `unsupported`). The website wrapper is `apps/web/features/player/components/game-page-player.tsx`
    (it already uses `onReady` for recently played, saved progress and the report dialog): wire analytics
    there only, so the admin and submission previews, which use the same player, send nothing. **Where** is
    therefore `apps/web/features/player/` for the wiring, not the player package. The `ready` event has no
    signal, while analytics.md wants `SDK_READY` or `FRAME_LOAD`: the hosted adapter knows which one fired
    (`hosted-html5.adapter.ts`), so add it to `ready`. Lifecycle messages arrive through `onMessage`; their
    types are `LIFECYCLE_TYPES` in `packages/game-sdk/src/messages.ts` (`game_ready`, `game_started`,
    `game_paused`, `game_resumed`, `game_over`); the "recorded only with `LIFECYCLE`" rule is written in a
    comment there but has no helper yet.
  - **Decided (P7-PL-01, 2026-12-17):** there is no `game_completed`; `game_started` and `game_over` are relayed from
    the SDK. Events are sent only from the public game page's player, never from previews.
  - **Built (2026-12-17):** `packages/game-adapters`: `ready` carries `signal` (`sdk-ready`,
    `frame-load`) from the hosted adapter; `apps/web/features/analytics/lib/player-analytics.ts` maps the
    player's events (`game_player_load`, `game_play_click`, `game_launch_attempt`, `game_load_success`,
    `game_load_failure`, `game_session_end`, `game_started`/`game_over` only with `LIFECYCLE`; `unsupported`
    sends nothing) and `usePlayerAnalytics` sends a running session on `pagehide`; wired in
    `GamePagePlayer` only (`events` prop of `PlayerFrame`), so previews send nothing.
  - **Tests (passed, 2026-12-17):** unit `player-analytics.test.ts` (each mapping, schema-valid, limits,
    timeout and load errors, no failure for an error while playing, lifecycle only with the capability,
    pagehide session once, adapter-name lists equal by value and type), `game-page-player.test.tsx` (events
    only with an id), `packages/game-adapters` suite (537 tests); Playwright `tests/analytics.spec.ts` "the
    game page sends the player funnel, the lifecycle events and the session when left" (Canvas SDK
    example). **Plan change:** the never-ready timeout and the phone's unsupported state are covered by the
    unit tests, not by new Playwright fixtures; leaving is tested by firing the page's own `pagehide`
    (Playwright cannot catch a beacon sent while a page really unloads).

- [x] **P7-FE-04 — Feature events**
  - **Do:** Record: search (query length and result count, plus the query text only if the backend doc
    allows it), favorite added and removed, vote, category and tag opened, share, report sent, related
    game clicked, ad slot outcomes from the `AdSlot` callback, and in-game ad outcomes.
  - **Where:** the features that own each action.
  - **Depends on:** P7-FE-01.
  - **Done when:** every event listed in the backend analytics doc that starts in the browser is sent from
    exactly one place.
  - **Tests:** unit — one test per event for name and payload. Playwright — favorite, vote and search each
    produce one event.
  - **Checked against the code (P6-PL-05, 2026-12-16):** every slot and in-game ad break already reports
    its outcome to `reportAdOutcome` (`apps/web/features/ads/lib/ad-outcome-report.ts`, P5-FE-04), which
    sends nothing yet: wire the ad events there, in one place. analytics.md says `search_performed`,
    `rating_set` and `game_report_submitted` are sent by the API, while this step sends search, vote and
    report from the browser: each event needs one sender. The search page is rendered on the website's
    server (`searchGames` in `apps/web/services/search.service.ts`), so the API sees the website server
    there, not the visitor (BE-0025), and cannot count searches per visitor; the browser has to send
    `search_performed`. Votes (`/v1/games/{slug}/rating`) and reports come from the browser, so the API can
    record those. Tag opened, share, related game clicked and in-game ad outcomes are not in analytics.md
    section 2: part of the owner question on which events are collected.
  - **Decided (P7-PL-01, 2026-12-17):** `search_performed` is sent from the browser when the search page is shown;
    `ad_slot_rendered` from `reportAdOutcome`, in one place. Ratings and reports are counted by the API
    (`rating_set`, `game_report_submitted`); the browser does not send them. No tag/share/related events.
    Turning a feature flag off (`ratings`, `favorites`, `gameReports`) hides its control.
  - **Built (2026-12-17):** `SearchPerformed` on the search page (first page of results only; the schema
    normalises the text); `favorite_added` / `favorite_removed` from `FavoriteButton`; `ad_slot_rendered` from
    `reportAdOutcome` (`adSlotEventOf`: display slots only, never in test mode). `lib/feature-flags.ts`: the
    game page leaves out the vote buttons, the heart and the report dialog of a switched-off feature; a flag
    switched off after the page was drawn (`403 FEATURE_DISABLED`, `isFeatureDisabled` in
    `services/api-errors.ts`) hides the vote buttons with a toast and makes the report form say reports are
    off; a refused account favorite is put back on the device as before.
  - **Tests (passed, 2026-12-17):** unit `ad-slot-event.test.ts`, `favorite-button.test.tsx` (events with
    and without an id), `game-actions.test.tsx` (controls hidden by flag), `rating-buttons.test.tsx` and
    `report-game-dialog.test.tsx` (`FEATURE_DISABLED`); Playwright `tests/analytics.spec.ts` (search,
    favorites) and `tests/site-wide/analytics-settings.spec.ts` "a feature switched off has no control on
    the game page". Votes are counted by the API, so no browser vote event.

- [x] **P7-FE-05 — Web vitals reporting** — **dropped at P7-PL-01** (the owner chose no web vitals, [decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md)). Nothing is built; kept here for the record.
  - **Do:** Measure LCP, INP and CLS with the `web-vitals` library on real visits and send them through
    the event client with the page type and device class.
  - **Where:** `apps/web/features/analytics/`.
  - **Depends on:** P7-FE-01.
  - **Done when:** the admin panel can show the 75th percentile per page type from real visits.
  - **Tests:** unit — metric mapping. Playwright — a vitals event is sent when the page is hidden.
  - **Checked against the code (P6-PL-05, 2026-12-16):** `web-vitals` is not in `apps/web/package.json`
    and not in `kyp/tech-stack.md` (only performance.md section 9 names it). Use Next.js's own
    `useReportWebVitals` (`next/web-vitals`), or write a decision record before adding the library. No
    backend step stores vitals or answers the 75th percentile, and no admin step shows it; analytics.md has
    no vitals event. Either add those steps at P7-PL-01 or change "Done when" (part of the owner question
    on which events are collected).

### Third-party analytics

- [x] **P7-FE-06 — Optional Google Analytics**
  - **Do:** Add a Google Analytics adapter behind the same consent gate as ads: off unless an admin has
    set the id, loaded only when `analyticsAllowed` is true, with Consent Mode signals, and its hosts added
    to the CSP only when enabled. Page views are forwarded on navigation.
  - **Where:** `apps/web/features/analytics/providers/`, CSP builder.
  - **Depends on:** P7-FE-01; Phase 5 consent state; backend analytics settings.
  - **Done when:** turning it on in the admin panel is enough, and without consent no request is made.
  - **Tests:** unit — no load without an id; no load without consent; CSP hosts only when enabled.
    Playwright (host mocked) — consent refused: zero requests; consent given: the script loads and a page
    view is sent on navigation.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the Consent Mode defaults, including
    `analytics_storage` from `analyticsAllowed`, are already written first in `<head>`
    (`consent-mode-script.tsx`, `consent-mode.ts` in `apps/web/features/consent/`). The measurement id goes
    in the backend's `analytics` settings group (not `seo`: decision 0025 point 7) and reaches the website
    as a new field of `GET /v1/settings`, as `adSources` does. Its hosts are site-wide, so they go through
    `apps/web/lib/security-headers.ts` and `proxy.ts` like the ad hosts, not through `page-csp-sources.ts`,
    which adds sources per page. **Where:** `apps/web/features/analytics/providers/`,
    `apps/web/lib/security-headers.ts`, `apps/web/proxy.ts`.
  - **Decided (P7-PL-01, 2026-12-17):** loads only after consent and only when the public
    `googleAnalyticsMeasurementId` is set.
  - **Built (2026-12-17):** `features/analytics/providers/google-analytics.ts` and `GoogleAnalytics` (in
    `AnalyticsRoot`): the tag only with a real id and settled consent with `analyticsAllowed`, configured
    with `send_page_view: false`, a page view per navigation without the query string;
    `lib/google-analytics-csp.ts` and `analyticsSources` in `lib/security-headers.ts`, fed by `proxy.ts` from
    the settings read (`googleAnalyticsMeasurementId` added to `fetchCspSettings`).
  - **Tests (passed, 2026-12-17):** unit `google-analytics.test.ts` (no load without an id or consent,
    loaded once, page view without query), `google-analytics-csp.test.ts`, `proxy.test.ts` (hosts only
    while an id is set), `trusted-domains.service.test.ts`; Playwright
    `tests/site-wide/analytics-settings.spec.ts` (no request without an id even with consent; with an id,
    none before the STUB banner's answer, the tag and page views after "Accept all"; Google's host faked
    with `page.route`).

### Real data on the site

- [x] **P7-FE-07 — Lists and badges from real calculations**
  - **Do:** Point "Trending now", "Most played", "Popular right now", `/popular-games` and
    `/trending-games` at the calculated lists. Show the play count and rating exactly as the API returns
    them (hidden when absent). Take the NEW / HOT / TOP badge from the API. Remove any interim ordering
    left from Phase 3.
  - **Where:** `apps/web/features/home/`, `features/catalog/`, `features/game/`, services.
  - **Depends on:** backend popularity and trending resources.
  - **Done when:** no list order, count, rating or badge on the site is decided in frontend code.
  - **Tests:** component — count and rating hidden when the API gives none; the badge follows the API
    field. Playwright — with seeded statistics, the most-played order matches the seeded play counts; a
    code search check in CI confirms no badge or popularity rule lives in `apps/web`.
  - **Checked against the code (P6-PL-05, 2026-12-16):** most of this is already true. `/popular-games` and
    `/trending-games` ask the API for their order (`FixedListPage` with `list="popular"` or `"trending"`,
    `apps/web/features/fixed-lists/`), as do "Popular right now" (`features/game/components/popular-strip.tsx`)
    and the homepage sections; "Most played" and the game page show the play count only when it is above 0
    (`features/home/components/most-played-row.tsx`, `features/game/components/game-info-panel.tsx`); the
    badge is the API's (`features/catalog/components/game-badge.tsx`); no list is sorted in
    `apps/web/features`. So the order changes in the backend (P7-BE-06) and this step is mainly its tests:
    the seeded most-played order and the CI code-search check. Change the website only if the API's fields
    change.
  - **Decided (P7-PL-01, 2026-12-17):** `HOT` = top 12 by trending, `TOP` = top 12 by popularity (settings); one
    badge per card in the order `HOT`, `NEW`, `TOP`; the API gives the badge.
  - **Built (2026-12-17, partly):** checked again: the website draws the API's order, counts, rating and
    badge and decides none of them; nothing needed changing. Added
    `features/catalog/lib/ranking-rules.test.ts`, which fails on a badge or a sort by plays or votes in
    website code, and a `GameCard` test for each badge.
  - **Tests (passed, 2026-12-17):** unit `ranking-rules.test.ts`, `game-surfaces.test.tsx` (one badge per
    card: HOT, TOP, NEW). **Still open:** the Playwright check that the most-played order follows seeded
    statistics needs the backend's calculations (P7-BE-06); the step is ticked with it.
  - **Built (2026-12-17): the seeded-statistics browser test; the step is done.**
    `apps/web/tests/site-wide/rankings.spec.ts` with `tests/support/rankings-state.ts`: six games of the
    test's own get daily summary rows and all-time play counts, the badge counts are set to 2 (`HOT`) and
    3 (`TOP`), and the worker's real `compute-trending` runs once (`pnpm --filter @zappyo/worker run-job`,
    [BE-0034](../../backend/decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md));
    the API's and website's caches are refreshed as the refresh route and the worker's revalidation would.
    It runs in "Site-wide Chromium" because the job scores every public game and the test replaces the
    homepage; every game's scores and badges, the homepage and the `analytics` settings are put back. The
    test found that the homepage's `CATEGORY` section still used the Phase 3 manual order; fixed in the API
    (P7-BE-06 note). The website code needed no change.
  - **Tests (passed, 2026-12-17):** Playwright `site-wide/rankings.spec.ts` in "Site-wide Chromium" (Desktop
    Chromium's device; `--project="Site-wide Chromium" --no-deps`): `/popular-games` follows the
    popularity scores with `TOP`, `NEW` (a new game with `TOP`) and `HOT` (a game in both tops) and no badge
    for the rest; `/trending-games` puts the two trending games first with `HOT`; the homepage's trending
    tiles, "Most played" (order and "9.4M plays") and a category section follow the same orders and badges;
    a Pixel 7 context (Phone Chromium's device) shows the same order and badges. A check run around it
    confirmed a game's scores outside the test are put back, and no test game, statistic, homepage section
    or setting is left. The file does not run in the "Phone Chromium" project itself (that project skips
    `tests/site-wide/`), so its phone check is the Pixel 7 context.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Event client queue and safety, event mappings, consent and settings gates, CSP for Google Analytics | Vitest |
| Component | Count, rating and badge rendering from API fields | Vitest + Testing Library |
| End-to-end | Page views, player events in order, failure and unsupported events, feature events, vitals, Google Analytics gate, real list order | Playwright |
| Manual checks | Watch the network tab for a full visit and confirm no personal data leaves; compare event counts with the admin dashboard | — |

## Definition of done

- [x] All steps ticked (P7-FE-05 dropped).
- [x] All tests listed above pass in CI.
- [x] Lint and type-check pass.
- [x] No event contains personal data, a full referrer URL, a cookie value or a login id.
- [x] kyp docs updated (see below).

## Docs to update when this plan is finished

- [../game-player.md](../game-player.md) — the final event mapping in section 12.
- [../performance.md](../performance.md) — real-user monitoring as built.
- [../ads-and-consent.md](../ads-and-consent.md) — analytics consent as built.
- [../security.md](../security.md) — CSP entry for Google Analytics.
- [../prototype-reference.md](../prototype-reference.md) — note that lists and badges now use real data.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P7-FE-06 (live check only) | A Google Analytics id from the owner, if they want it. Optional. | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-06 | Note added to P7-FE-03 by P2-FE-10: a hidden tab pauses the game and ends no session, so this step sends the session of a closed tab. |
| 2026-12-16 | P6-PL-05: checked against the code after Phase 6; a "Checked against the code" line on every step names the hooks that exist (player events in `packages/game-adapters`, `reportAdOutcome`, `useConsent`, the `/api` rewrite) and what P7-FE-07 no longer needs to change. Noted that the maintenance page was built in Phase 4, that the device class comes from the API, that `web-vitals` is not in the tech stack, and the open points for P7-PL-01 (visitor id storage, automated browsers in tests, one sender per event). |
| 2026-12-17 | P7-PL-01: reviewed at phase start; owner answers and team choices recorded in decision 0030 and written into the steps as "Decided (P7-PL-01)" lines. P7-FE-05 (web vitals) dropped by the owner's answer. Status In progress. |
| 2026-12-17 | Phase 7 contracts written ([BE-0030](../../backend/decisions/BE-0030-phase-7-contract-details.md)); a note on P7-FE-01 about the batch body and `entry`. The badge enum is in precedence order (`HOT`, `NEW`, `TOP`). |
| 2026-12-17 | P7-FE-01 to P7-FE-04 and P7-FE-06 built and ticked ([FE-0031](../decisions/FE-0031-analytics-client-page-markers-and-public-ids.md)); the public game and category resources gained `id`; the player's `ready` carries its signal; `403 FEATURE_DISABLED` handled on votes and reports. P7-FE-07 checked (nothing to change) with a ranking-rules unit test; its seeded-order Playwright check waits for P7-BE-06. Plan change on P7-FE-03: timeout and unsupported unit-tested, leaving tested with the page's own `pagehide`. |
| 2026-12-17 | P7-FE-07 ticked: the seeded-statistics browser test (`site-wide/rankings.spec.ts`) runs the worker's `compute-trending` through `run-job` (BE-0034) and checks the list pages, the homepage sections and the badges; it found the homepage category section's old order, fixed in the API. Every step of this plan is ticked; the plan stays In progress until CI runs the new test. |
| 2026-12-17 | P7-PL-04: every step ticked (P7-FE-05 dropped); events carry no personal data. Status In progress until the phase passes CI. |
| 2026-12-17 | CI run 50013349272 on adfa342 green on all 10 jobs. Status Blocked: only the ad revenue numbers (provider approval) and the per-region consent rule (legal review) are left. |
