# Analytics

First-party analytics for Zappyo: what we record, how it is stored cheaply, and how popularity and trending
are calculated. We use PostgreSQL with daily summary tables, not a separate analytics system
([BE-0006](./decisions/BE-0006-analytics-buffer-and-daily-summaries.md)).

> **Status:** planned. Built in Phase 7. A small part (counting successful game loads for popularity) is
> needed earlier; Phase 3 uses simple placeholders described in section 8. The owner's answers and the team
> choices for Phase 7 are in [decision 0030](../decisions/0030-phase-7-analytics-and-administration-rules.md).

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
    R -- every 10 s --> W[flush-event-buffer job]
    W -- bulk insert --> E[(analytics_events)]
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
- It pushes the events onto a Redis list and answers `202` with an empty body. It does not touch Postgres.
- It is rate limited per visitor and per IP.
- The website sends events with `navigator.sendBeacon` or a keep-alive fetch, so leaving the page does not
  lose the last event.
- If Redis is unavailable, events are dropped and a counter is logged. Analytics never breaks the site.

`flush-event-buffer` takes up to a few thousand events from the list and bulk-inserts them. If the insert
fails, the batch goes back to the list.

## 4. Visitor identity and privacy

| Topic | Rule |
|---|---|
| IP address | Used in memory for rate limiting and bot checks. **Never stored.** Where a trace is needed (audit, abuse) we store a salted hash. |
| Visitor hash | The browser keeps a random **per-tab id in memory only** (no cookie, no local or session storage) and sends it with each batch. The API hashes it with a salt that changes every day. It lets us estimate unique visitors per day but cannot follow a person across days; two tabs count as two visitors, so reports say "estimated". |
| Player accounts | Analytics events are **not** linked to a player account id. |
| Country | Country code only, from the CDN header. No city, no coordinates. |
| Search queries | Stored with spaces collapsed, trimmed, lower-cased and cut to 100 characters (`normaliseSearchQuery`); an empty search is not counted. Queries that look like an email address or a long number are not stored. |
| Consent | Nothing is stored on the device, so first-party counting needs no consent (decision 0030). `analytics.isCollecting` turns it off entirely. Only Google Analytics waits for consent. |
| Do Not Track / Global Privacy Control | Respected: the browser sends no tab id. Events are still counted, not as visitors. |
| Retention | Raw events 90 days (`analytics.rawEventRetentionDays`; old day partitions are dropped whole). Daily summaries are kept. |
| Google Analytics | Optional, loaded by the website only after consent and only when `analytics.googleAnalyticsMeasurementId` is set. The backend only stores the id as a setting. |

## 5. Bot and abuse filtering

Basic and honest, not perfect.

| Filter | Action |
|---|---|
| Known bot and crawler user agents; headless browser markers | Event stored with `is_suspected_bot = true`, left out of every summary. Test servers only: `ANALYTICS_TEST_TRAFFIC=allow` lifts the headless rule (refused in production) |
| Bot signal from the CDN, where our plan provides one | Same |
| No plausible browser headers | Dropped |
| More than a set number of launches of the same game by one visitor per hour | Extra events ignored for popularity |
| More than a set number of events per visitor per minute | Rate limited (`429`) |
| Events older than 24 hours or dated in the future | Dropped |
| One visitor's share of a game's daily plays above a cap | Counted up to the cap only |

All thresholds are settings. Rankings count **unique visitors per game per day**, not raw events, so reloading
a page does not push a game up.

## 6. Daily summary tables

`rollup-daily-statistics` rebuilds one date at a time from raw events, in one transaction that deletes and
re-inserts that date's rows. It can be rerun safely.

| Table | One row per | Measures |
|---|---|---|
| `game_daily_statistics` | date × game × device × country × traffic source | page views, player loads, launch attempts, successful loads, failed loads, load time sum and count, sessions, session seconds, SDK game starts, SDK game overs, favorites added, likes, dislikes, unique visitors |
| `site_daily_statistics` | date × device × country × traffic source | page views, unique visitors, searches, game launches, new player accounts |
| `search_query_daily_statistics` | date × normalised query | searches, searches with zero results |

- "Today so far" is refreshed every hour. Yesterday is finalised shortly after midnight UTC.
- The final run for a date adds that date's successful loads to `games.plays_count`. A marker per date makes
  sure this happens exactly once.
- Reports read only the summary tables, never raw events, so they stay fast as traffic grows.
- Averages are calculated from sums and counts at read time (average load time = `load_time_ms_sum /
  load_time_count`).
- Low-volume country rows are grouped as `OTHER` to keep the tables small.
- The report contracts (section 7) also need, per game and day: successful loads with `SDK_READY` apart from
  the total, failed loads per reason (`TIMEOUT`, `FRAME_FAILED`, `GAME_ERROR`) and the game's page views
  (`page_view` with `gameId`); and per category and day, `category_view` counts. P7-BE-01 and P7-BE-05 add
  their columns or table.

## 7. Reports

All report endpoints need `analytics.view`, take a date range (maximum 366 days) and read summaries.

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
  changing them needs no deploy. The three weights are named constants in the job for now.
- The `HOT` badge goes to the top `hotBadgeTopCount` games by trending score and `TOP` to the top
  `topBadgeTopCount` by popularity score (both 12 by default). A card shows one badge: `HOT`, then `NEW`,
  then `TOP`.
- After `compute-trending` the worker asks the API (an `/internal/*` route) to clear its cached lists and
  refresh the website; the worker never clears the API's caches itself.
- A game needs a minimum number of unique visitors in the window to appear in Trending, so one visitor cannot
  put a new game on the homepage.
- Only `PUBLISHED`, not disabled games are scored.
- Admins can still pin games by hand through homepage sections and `sort_order`; that is separate from the
  scores.

**Before Phase 7 exists**, Phase 3 lists use: `published_at` for New, and manual `sort_order` then
`published_at` for Popular and Trending. This is stated in the Phase 3 plan so nobody mistakes it for real
ranking.

## 9. Dashboard numbers

`GET /v1/admin/dashboard` combines:

| Number | Source |
|---|---|
| Games by status; pending submissions | Live counts (indexed) |
| Game launches, active visitors, popular games | Summary tables for the chosen range |
| Processing jobs, failed uploads | `game_builds` and queue state |
| Storage usage | The last `measure-storage-usage` result |
| Recent activity | `audit_logs` |
| Advertising performance and revenue | `ad_reporting_snapshots`. **Empty and labelled "waiting for provider approval"** until providers approve the site |

## 10. Tests

- Unit: event validation, enrichment (device, source), bot rules, the trending and popularity formulas with
  fixed inputs, query normalisation.
- Integration: ingest → flush → rollup gives the expected summary rows; rerunning a rollup changes nothing;
  `plays_count` is added exactly once; suspected-bot events are left out; reports respect every filter.
- Load (Phase 8): ingestion keeps answering quickly at the target rate.
