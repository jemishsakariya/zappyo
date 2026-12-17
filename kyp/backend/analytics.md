# Analytics

First-party analytics for Zappyo: what we record, how it is stored cheaply, and how popularity and trending
are calculated. We use PostgreSQL with daily summary tables, not a separate analytics system
([BE-0006](./decisions/BE-0006-analytics-buffer-and-daily-summaries.md)).

> **Status:** the pipeline is built (Phase 7, P7-BE-01 to P7-BE-07 and the raw-event purge of P7-BE-12):
> ingestion, the Redis buffer, the flush, the daily rollup, the scores and badges, and the reports. The code
> is in `apps/api/src/modules/analytics/` and `apps/worker/src/analytics/`; how the raw events live beside
> Prisma is [BE-0032](./decisions/BE-0032-analytics-raw-events-and-day-partitions.md). The owner's answers
> and the team choices for Phase 7 are in
> [decision 0030](../decisions/0030-phase-7-analytics-and-administration-rules.md).

## 1. Principles

1. **Privacy first.** We collect the minimum needed to run the site. No raw IP addresses, no cross-site
   tracking, no selling of data.
2. **Honest numbers.** A page view, an iframe load, a play-button click and real gameplay are four different
   things and are stored as four different events.
3. **Never slow the site.** The ingestion endpoint answers at once. Writing happens in the background.
4. **Platform numbers and provider numbers are separate.** What we measure ourselves is never mixed with
   revenue numbers reported by ad providers, and we never invent revenue.
5. **Legitimate activity only.** Bots and abuse are filtered before numbers reach reports or rankings.

## 2. Events

Event names are snake_case and fixed in `packages/validation` (`ANALYTICS_EVENT_NAMES` in
`analytics/events.schemas.ts`, with one strict properties schema per event). Unknown names are refused. The
browser may send `BROWSER_EVENT_NAMES`; `rating_set` and `game_report_submitted` (`API_EVENT_NAMES`) are
recorded by the API itself, and the public endpoint drops them.

| Event | Sent when | Sent by | Main properties |
|---|---|---|---|
| `page_view` | A public page is shown | Website | `path` (no query string or fragment), `pageType` (`ANALYTICS_PAGE_TYPES`), `referrerHost` (host only, or `null`), `gameId` on a game page |
| `game_player_load` | The game player component appears on a game page (before Play) | Website | `gameId` |
| `game_play_click` | The visitor presses Play | Website | `gameId` |
| `game_launch_attempt` | The player starts loading the game frame | Website | `gameId`, `buildId` (`null` for a game on another site), `adapter` (the player adapter's name) |
| `game_load_success` | The game reports ready (SDK) or the frame finished loading (no SDK) | Website | `gameId`, `buildId`, `loadMs`, `signal` (`SDK_READY` or `FRAME_LOAD`) |
| `game_load_failure` | Timeout or error while loading | Website | `gameId`, `buildId`, `reason` (`TIMEOUT`, `FRAME_FAILED`, `GAME_ERROR`) |
| `game_session_end` | The visitor leaves the game or the page | Website | `gameId`, `durationSeconds` |
| `game_started` / `game_over` | The game reports it through the SDK | Website (relayed from the SDK) | `gameId` |
| `favorite_added` / `favorite_removed` | Favorite toggled | Website | `gameId` |
| `rating_set` | Like or dislike set, changed or taken back | API (on the rating endpoint) | `gameId`, `value` and `previousValue` (`1`, `-1` or `null`) |
| `search_performed` | A search results page is shown | Website (from the browser: the search page is rendered on the website's server, so the API cannot tell a person from a render) | `query` (normalised, see section 4), `resultCount` |
| `category_view` | A category page is shown | Website | `categoryId` |
| `ad_slot_rendered` | A placement tried to show an ad | Website (from `reportAdOutcome`) | `placementKey`, `filled` |
| `game_report_submitted` | A problem report is sent | API | `gameId`, `reason` |

Notes:

- `game_load_success` with `signal = FRAME_LOAD` only proves the frame loaded, not that the game works. Reports
  show the two signals separately.
- Session length without the SDK is measured by the website (time between launch and leaving) and is labelled
  as an estimate.
- There is no `game_completed`: the Game SDK has no such message. No web vitals are collected (decision 0030).
- The admin and submission previews send no events.
- `ad_slot_rendered` is our own count of slots, **not** an ad impression. Real impressions come only from the
  provider.

## 3. Ingestion

```mermaid
flowchart LR
    B[Browser] -- small batch --> A[POST /v1/analytics/events]
    A -- validate, filter, enrich --> R[(Redis list: analytics buffer)]
    R -- every minute --> W[flush-event-buffer job]
    W -- bulk insert --> E[(analytics.analytics_events)]
    E -- hourly and nightly --> D[rollup-daily-statistics job]
    D --> S[(daily statistics tables)]
    S -- every 30 min --> T[compute-trending job] --> G[(games.trending_score, popularity_score)]
```

`POST /v1/analytics/events`:

- Body (`AnalyticsEventBatchBodySchema`): `{ tabId?, entry?, events }` with 1 to 20 events. Each event has
  `name`, `occurredAt` (UTC) and `properties`. The envelope is strict and checked as a whole; each event is
  then checked on its own (`parseBrowserEvents`), so one bad event (unknown name, API-only name, invalid
  properties) is dropped alone.
- `tabId` is the per-tab id kept in memory (22 to 36 URL-safe characters), left out under Do Not Track or
  Global Privacy Control. `entry` is how the tab arrived, kept in memory with it: the referrer's host and the
  `utm_source` / `utm_medium` of the first page (lower-cased, reduced to `a-z 0-9 . _ -`, 60 characters at
  most). The API reads the traffic source of every event in the batch from `entry`, since the browser sends
  no query string.
- Events older than 24 hours or dated more than 5 minutes ahead of the API's clock are dropped
  (`isAcceptedEventTime`; the 5 minutes allow for browser clocks).
- The API adds what the browser must not decide: device class (`DESKTOP`, `MOBILE`, `TABLET`, `UNKNOWN`, from
  the user agent), country (from the CDN's country header when present, else `UNKNOWN`), traffic source
  (`DIRECT`, `SEARCH_ENGINE`, `SOCIAL`, `REFERRAL`, `CAMPAIGN`, from `entry`), the visitor hash and the bot
  flag (`analytics/analytics-dimensions.ts`).
- It gives each event an id (a UUID, so storing it twice keeps one row), pushes the events onto the Redis
  list `zappyo:{env}:analytics:buffer` (`BufferedAnalyticsEventSchema`) and answers `202` with an empty
  body and `Cache-Control: no-store`. It does not touch Postgres. The list keeps at most 200,000 events
  (`EVENT_BUFFER_MAX_EVENTS`): if the worker is down for long, the oldest are trimmed.
- It is rate limited per IP (the route's `analytics-ingest` bucket, 120 a minute, fails open) and per tab
  id (the same bucket, keyed by the tab id, which the limiter hashes). Over either limit: `429`.
- While `analytics.isCollecting` is off, the endpoint answers `202` and keeps nothing. The API reads the
  switch at most every 15 seconds (`COLLECTING_SWITCH_TTL_MS`); a read that fails counts as off.
- Maintenance mode closes the route like every other public route.
- The website sends events with `navigator.sendBeacon` or a keep-alive fetch, so leaving the page does not
  lose the last event.
- If Redis is unavailable, events are dropped and a counter is logged (`analytics events dropped: the buffer
  could not be reached`, with `droppedEvents`, at most once a minute). Analytics never breaks the site.
- `rating_set` and `game_report_submitted` are recorded by the API after the vote or report is saved
  (`recordEvent`, the analytics module's export). They carry no visitor hash and `DIRECT` as the source;
  recording them never fails the request.

`flush-event-buffer` (every minute) takes batches of 2,000 events from the head of the list (`LPOP` with a
count, so two runs never take the same events), at most 25 batches a run, and inserts each batch in one
statement (`ON CONFLICT (occurred_at, id) DO NOTHING`). It creates a missing day partition first. If the
insert fails, the batch goes back to the head of the list in its order and the job fails, to be retried. A
record that is not a valid event is dropped and counted in the log.

## 4. Visitor identity and privacy

| Topic | Rule |
|---|---|
| IP address | Used in memory for rate limiting and bot checks. **Never stored.** Where a trace is needed (audit, abuse) we store a salted hash. |
| Visitor hash | The browser keeps a random **per-tab id in memory only** (no cookie, no local or session storage) and sends it with each batch. The API hashes it (HMAC-SHA-256) with a salt that changes every UTC day: a random 32-byte value made by the first API instance that needs it and kept in Redis (`analytics:salt:{date}`) for two days only, so after that no one can compute a hash again. It lets us estimate unique visitors per day but cannot follow a person across days; two tabs count as two visitors, so reports say "estimated". The tab id itself is never stored. |
| Player accounts | Analytics events are **not** linked to a player account id. |
| Country | Country code only, from the CDN header (`cf-ipcountry` or `cloudfront-viewer-country`; `XX`, `T1` and anything not two letters read as `UNKNOWN`). No city, no coordinates. The header is taken as sent: until the API runs only behind the CDN, a client can set it. |
| Search queries | Stored with spaces collapsed, trimmed, lower-cased and cut to 100 characters (`normaliseSearchQuery`); an empty search is not counted. Queries that look like an email address or a long number are not stored. |
| Consent | Nothing is stored on the device, so first-party counting needs no consent (decision 0030). `analytics.isCollecting` turns it off entirely. Only Google Analytics waits for consent. |
| Do Not Track / Global Privacy Control | Respected: the browser sends no tab id. Events are still counted, not as visitors. |
| Retention | Raw events 90 days (`analytics.rawEventRetentionDays`): `purge-old-analytics-events` drops old day partitions whole, but never a day whose rollup is not final. Daily summaries are kept. |
| Google Analytics | Optional, loaded by the website only after consent and only when `analytics.googleAnalyticsMeasurementId` is set. The backend only stores the id as a setting. |

## 5. Bot and abuse filtering

Basic and honest, not perfect.

| Filter | Action |
|---|---|
| Known bot and crawler user agents; headless browser markers | Event stored with `is_suspected_bot = true`, left out of every summary. Test servers only: `ANALYTICS_TEST_TRAFFIC=allow` lifts the headless rule (refused in production) |
| Bot signal from the CDN, where our plan provides one | Same |
| No plausible browser headers | Dropped |
| More than 120 requests a minute from one address or one tab | Rate limited (`429`) |
| Events older than 24 hours or dated more than 5 minutes ahead | Dropped |
| One visitor's successful loads of one game in a day above 10 (`MAX_LOADS_PER_VISITOR_PER_GAME`) | Counted up to the cap only, in `successful_loads` and so in `plays_count` |

The rules are in `apps/api/src/modules/analytics/bot-rules.ts`: a user agent shorter than 10 characters (or
none) is "no plausible browser headers"; known bots and crawlers match `KNOWN_BOT_PATTERN`; headless and
automated browsers match `AUTOMATED_BROWSER_PATTERN` in the user agent or the `sec-ch-ua` brands. The CDN bot
signal is not read yet (no CDN in front of the API). The thresholds are named constants, not settings:
decision 0030 section 4 lists the `analytics` group's fields, and none is a bot threshold. Rankings count
**unique visitors per game per day**, not raw events, so reloading a page does not push a game up.

## 6. Daily summary tables

`rollup-daily-statistics` rebuilds one date at a time from raw events, in one transaction that deletes and
re-inserts that date's rows. It can be rerun safely. The code is `apps/worker/src/analytics/daily-rollup.ts`.

| Table | One row per | Measures |
|---|---|---|
| `game_daily_statistics` | date × game × device × country × traffic source | page views, unique visitors, visitors with a successful load (`loaded_visitors`), player loads, launch attempts, successful loads (capped per visitor) and those with `SDK_READY`, failed loads in all and per reason, load time sum and count, sessions, session seconds, SDK game starts, SDK game overs, favorites added and removed, likes, dislikes, reports |
| `site_daily_statistics` | date × device × country × traffic source | page views, unique visitors, searches, zero-result searches, game launches |
| `category_daily_statistics` | date × category × device × country × traffic source | category views, unique visitors |
| `search_query_daily_statistics` | date × normalised query | searches, searches with zero results |
| `analytics_rollup_days` | date | when the date was last rebuilt, when it was finalised, raw events read |

- "Today so far" is rebuilt every hour at :05 (`rollup-daily-statistics`). At 00:20 UTC
  `finalise-daily-statistics` makes the final run for every earlier day not final yet (oldest first, at most
  31 a run, so a worker that was down catches up); it never finalises a day that has not ended.
- The final run for a date adds that date's successful loads to `games.plays_count`.
  `analytics_rollup_days.finalized_at` is the marker: the row is locked for the run, and a day already final
  is skipped, so the plays are added exactly once. Later rebuilds of the day (by hand, with a `date`) never
  add plays. Events that arrive after the final run (up to 24 hours late are accepted) are therefore not in
  `plays_count`; they appear in the day's rows only if the day is rebuilt.
- A like is a `rating_set` to `1` from anything else; a dislike likewise for `-1`. Taking a vote back counts
  nothing. Only games and categories that still exist get rows.
- New player accounts are not counted: the API records no event for them.
- Reports read only the summary tables, never raw events, so they stay fast as traffic grows.
- Averages are calculated from sums and counts at read time (average load time = `load_time_ms_sum /
  load_time_count`).
- A country with fewer than 20 events on the day (`MIN_COUNTRY_EVENTS`) is summed as `OTHER`, to keep the
  tables small and rare countries anonymous.

## 7. Reports

All report endpoints need `analytics.view`, take a date range (maximum 366 days) and read summaries only
(`reports.repository.ts`; no query reads `analytics.analytics_events`). They are listed in
[api-design.md](./api-design.md) (analytics reports). Page views and visitors come from
`site_daily_statistics` unless a game, category or game type filter is set; then they come from the games'
rows, and searches are `null` (a search belongs to no game).

| Filter | Supported |
|---|---|
| Date range | Yes, on every report |
| Game | Yes |
| Category | Yes (through the game's categories) |
| Device | Yes |
| Country | Yes, where permitted by the privacy settings |
| Traffic source | Yes |
| Game type | Yes (through the game) |

Reports show failure rate (`failed_loads / launch_attempts`) and average load time per game, so broken games
are easy to find. The shapes are in `analytics/reports.schemas.ts`: every row shares `AnalyticsMetricsSchema`
(counts, failures by reason, SDK-ready loads apart from frame loads, and the derived `failureRate`,
`averageLoadMs` and `averageSessionSeconds` from `analyticsRates`, `null` when the divisor is zero). Visitor
numbers are `estimatedVisitors`: the sum of each day's per-tab visitors.

## 8. Popularity and trending

Both scores are stored on the game (`popularity_score`, `trending_score`) and recalculated by
`compute-trending`. Lists sort by these columns, which are indexed.

**Most played** — all-time `plays_count`.

**Popular** — legitimate plays in a recent window:

```text
popularity_score = sum of unique visitors with a successful load, over the last P days
                   (P = 30 by default)
```

**Trending** — recent activity, weighted so newer days count more:

```text
For each of the last W days (W = 7 by default), d = 0 for today:

  day_points = unique_visitors
             + FAVORITE_WEIGHT × favorites_added      (default 3)
             + LIKE_WEIGHT     × likes                (default 2)
             − DISLIKE_WEIGHT  × dislikes             (default 1)

  trending_score = sum over days of  day_points × 0.5 ^ (d / HALF_LIFE_DAYS)     (default half-life 2 days)
```

- `P`, `W`, the half-life and the minimum visitors are settings in the `analytics` group (decision 0030);
  changing them needs no deploy. The three weights are named constants (`apps/worker/src/analytics/scores.ts`).
- `compute-trending` runs at :10 and :40 every hour. A score never goes below zero. Only rows that change
  are written, and `updated_at` is not touched (a score is not an edit). The badges are stored as
  `games.has_hot_badge` and `games.has_top_badge`; the API's `badgeOf` picks the one a card shows.
- The `HOT` badge goes to the top `hotBadgeTopCount` games by trending score and `TOP` to the top
  `topBadgeTopCount` by popularity score (both 12 by default). A card shows one badge: `HOT`, then `NEW`,
  then `TOP`.
- After `compute-trending` the worker asks the API (an `/internal/*` route) to clear its cached lists and
  refresh the website; the worker never clears the API's caches itself.
- A game needs a minimum number of unique visitors in the trending window, or its trending score is 0, so
  one visitor cannot put a new game on the homepage. Popularity has no minimum.
- Only `PUBLISHED`, not disabled games outside the bin are scored; every other game is set back to 0 and no
  badge.
- `sort=popular` orders by `popularity_score`, `sort=trending` by `trending_score`, each then by the manual
  order (`sort_order`, `published_at`); `sort=rated` breaks ties with `popularity_score`, and related games
  too. The homepage sections that use these orders follow.
- Admins can still pin games by hand through homepage sections and `sort_order`; that is separate from the
  scores.

**Before Phase 7**, Phase 3 lists used `published_at` for New, and manual `sort_order` then `published_at`
for Popular and Trending. That manual order is now only the tie-break after the scores.

## 9. Dashboard numbers

`GET /v1/admin/dashboard` combines (built, P2-BE-25 and P7-BE-08; [BE-0033](./decisions/BE-0033-dashboard-parts-and-a-part-that-fails.md)):

| Number | Source | Permission |
|---|---|---|
| Games by status; processing and failed builds; newest builds | Live counts of `games` and `game_builds` (indexed) | `dashboard.view` (newest builds: `games.view`) |
| Game launches, successful loads, estimated visitors per day, popular games | The summary tables for the chosen range, through the reports service (the overview and the games report sorted by launches) | `analytics.view` |
| Pending submissions | The inbox count `submissionsPendingReview` | `submissions.view` |
| Job queues | The queue inspector (`system/queues`) | `games.view` |
| Storage usage | The last `measure-storage-usage` snapshot | `settings.manage` |
| Recent activity | The first page of `audit_logs` (10 rows) | `audit-logs.view` |
| Advertising performance and revenue | `ad_reporting_snapshots` through the ad report. **Zero totals and `WAITING_FOR_PROVIDER_APPROVAL`** until providers report | `ads.view` |

The range (default the last 7 days, today included) applies to the activity and the ads. A part whose source
cannot be read is `null` and named in `unavailable`; the rest of the dashboard still answers.

## 10. Tests

- Unit: event validation, enrichment (device, source), bot rules, the trending and popularity formulas with
  fixed inputs, query normalisation.
- Integration: ingest → flush → rollup gives the expected summary rows; rerunning a rollup changes nothing;
  `plays_count` is added exactly once; suspected-bot events are left out; reports respect every filter.
- The correctness check (P7-PL-02, `apps/worker/src/analytics/analytics-correctness.integration.test.ts`,
  [BE-0035](./decisions/BE-0035-the-correctness-check-runs-the-real-api.md)): known traffic for two games,
  two days, two devices, three traffic sources and three countries (one kept, one summed as `OTHER`, one
  unknown) is posted to the real API process, with a
  crawler, a headless browser, events out of the 24-hour window, a request without a browser user agent and
  a visitor over the load cap beside it; after flush, rollup, final run and scores, every number of every
  report and of the dashboard's activity equals the numbers worked out by hand, and a second rollup and final
  run change nothing, `plays_count` included.
- Load (Phase 8): ingestion keeps answering quickly at the target rate.
