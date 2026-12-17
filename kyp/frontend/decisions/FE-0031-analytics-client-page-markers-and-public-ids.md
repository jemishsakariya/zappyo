# FE-0031 — The analytics client, page markers, public ids and the Google Analytics adapter

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | The team, while building P7-FE-01 to P7-FE-04, P7-FE-06 and P7-FE-07 |
| **Affects** | `apps/web/features/analytics/`; `apps/web/app/layout.tsx`, the game, category, search and 404 pages; `apps/web/features/player/`, `features/favorites/`, `features/game/`, `features/ads/lib/ad-outcome-report.ts`; `apps/web/lib/` (config, analytics settings, feature flags, Google Analytics CSP, security headers), `proxy.ts`; `packages/game-adapters` (the `ready` signal); `packages/validation` and `apps/api` (public `id`); refines [decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) and [BE-0030](../../backend/decisions/BE-0030-phase-7-contract-details.md) |

## Context

Decision 0030 and BE-0030 fix what the browser sends (event names, properties, the batch body with `tabId`
and `entry`) and the privacy rules (a per-tab id in memory only, none under DNT/GPC, no consent needed,
nothing from automated browsers unless the website's configuration says so, nothing while collecting is off
or during maintenance). They leave open how the client is shaped, how a page view learns what the page is,
how the player tells `SDK_READY` from `FRAME_LOAD`, and where the ids the events name come from.

## Decision

- **One client per page, plain code.** `createAnalyticsClient` (typed `track(name, properties)`, checked
  with `BrowserAnalyticsEventSchema`, a queue sent one second after its first event or at once at 20
  events, `sendBeacon` when the page is hidden or left, a keep-alive `fetch` otherwise or when the beacon is
  refused) never throws and never retries: a refused event is dropped alone, a lost batch is lost.
  `createAnalyticsPage` holds the page's state: events recorded before the root layout's effect starts
  analytics wait (at most 50) and are then sent or dropped; the decision is taken once per page load; a
  prerendered page starts when shown. The tab id (16 random bytes from `crypto.getRandomValues`, 22
  URL-safe characters) and the arrival (`entry`: referrer host and `utm_source` / `utm_medium`, each checked
  with the batch's schema) live in that object only. Features call `trackEvent`.
- **The page tells the page view what its path cannot.** `AnalyticsRoot` in the root layout draws
  `PageViewTracker`, which sends a `page_view` after each committed navigation (path, query changes, back
  and forward). Its page type comes from the path (`pageTypeOfPath`); a page that knows more draws a hidden
  server-rendered `AnalyticsPageMarker` (`data-analytics-page-type`, `-game-id`, `-category-id`): the game
  page (its id), the category page (its id, which also sends `category_view`) and the 404 page. This works
  because no route has a `loading.tsx`, so a page and its address commit together. `/preview/*` and
  `/internal/*` send nothing.
- **Public ids.** The public game and category resources had no `id` (BE-0011 kept it internal), but the
  events name `gameId` and `categoryId`. Both now carry `id` (UUID), read as `null` from an answer cached
  before (the page then sends no game or category events). A UUID v7 says when the row was made and nothing
  else; the slug is already public.
- **The ready signal.** The player's `ready` event carries `signal: 'sdk-ready' | 'frame-load'` from the
  hosted adapter (SDK `game_ready`, or the frame's load and grace period), mapped to `SDK_READY` /
  `FRAME_LOAD`.
- **Player events only from the game page.** `GamePagePlayer` uses `usePlayerAnalytics`; the session of a
  tab closed while playing is sent on `pagehide` with the beacon, timed from the page's own last `ready`.
  An error while playing is not a failed load. `ANALYTICS_GAME_ADAPTERS` repeats the player's
  `AdapterName`; a unit test (value and type) keeps them equal.
- **Search, favorites, ads.** `SearchPerformed` sends `search_performed` on the first page of results only;
  the favorite heart sends `favorite_added` / `favorite_removed`; `reportAdOutcome` sends
  `ad_slot_rendered` for display slots only, never in test mode. Votes and reports are counted by the API.
- **Feature flags.** The game page reads `features` and leaves out the vote buttons, the heart and the
  report dialog of a switched-off feature. When the flag changes after the page was drawn, the API's
  `403 FEATURE_DISABLED` is handled: the vote buttons disappear with a toast, the report form says reports
  are off, and a favorite change on the account is put back on the device (as for any refused change).
- **Google Analytics.** A small adapter (`providers/google-analytics.ts`) adds the Google tag only with a
  real measurement id (`G-…`) and settled consent with `analyticsAllowed`, configures it with
  `send_page_view: false` and sends page views itself (address without query). The proxy adds Google's
  hosts to the CSP only while an id is set (`lib/google-analytics-csp.ts`, `analyticsSources` in the CSP
  builder). No new library.
- **Tests.** Website servers started by the Playwright configs set `ANALYTICS_COUNT_AUTOMATED_BROWSERS=true`;
  tests answer the analytics route themselves (`tests/support/analytics-state.ts`) and fake Google's tag.

## Alternatives considered

- **Page type and ids from React context or props through the layout.** The root layout cannot see the
  page's data; a context provider per page would make every page a client boundary. The hidden marker is
  server-rendered and costs one empty element.
- **Sending page views from each page.** Easy to forget on a new page; one tracker in the layout counts every
  page by default.
- **Looking up the game id by slug in the browser.** An extra request per game page; the API already has
  the id.
- **A third-party analytics library.** Not in the tech stack, and decision 0030 keeps our own counting
  first-party.

## Consequences

- A new page type needs a line in `pageTypeOfPath` or a marker; a new browser event needs only the shared
  schema and a `trackEvent` call.
- The public game and category answers carry one more field; API mapper tests changed to allow it.
- Until the backend's ingestion route is live, the browser's batches get `404` and are dropped silently.
