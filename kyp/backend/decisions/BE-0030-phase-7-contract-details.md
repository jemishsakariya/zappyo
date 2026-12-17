# BE-0030 — Phase 7 contracts: the event batch, one report range rule, report numbers, dashboard parts and new settings

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (the Phase 7 contracts: P7-BE-02, P7-BE-07 to P7-BE-11) |
| **Affects** | `packages/validation/src/analytics/`, `audit/`, `system/`, `common/date-range.ts`, `settings/settings.schemas.ts`, `games/public-game.schemas.ts`, `apps/api/src/common/audit/`, `apps/api/src/modules/settings/settings.service.ts`, `apps/api/src/modules/analytics/dashboard.service.ts`, `apps/admin/features/ads/lib/report-format.ts`, [../api-design.md](../api-design.md) (analytics, audit-logs, settings, system), [../analytics.md](../analytics.md) |

## Context

[Decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) fixes the events, the
visitor rules, the new settings and the flags. The backend, website and admin panel build Phase 7 at the same
time, so the request and response shapes were written first, in `@zappyo/validation`. Writing them left
choices 0030 does not make.

## Decision

### The event batch

- **Envelope, then each event.** `POST /v1/analytics/events` takes `{ tabId?, entry?, events }`. The envelope
  is strict and `events` is `unknown[]` of 1 to 20; each event is then checked alone (`parseBrowserEvents`), so
  an unknown name, an API-only name (`rating_set`, `game_report_submitted`) or bad properties drops only that
  event, with a reason (`UNKNOWN_NAME`, `NOT_FROM_BROWSER`, `INVALID`) the API can count.
- **The traffic source travels with the batch.** The browser sends no query string, so the campaign
  parameters and the referrer of the page the tab opened on are kept in memory with the tab id and sent as
  `entry` (`referrerHost`, `campaignSource`, `campaignMedium`). Campaign values are normalised, never refused,
  so a strange `utm_source` cannot cost the batch. `page_view` keeps its own `referrerHost` (decision 0030)
  and carries `gameId` on a game page, so a game's page views can be counted.
- **Times.** Events older than 24 hours or more than **5 minutes** ahead of the API's clock are dropped
  (`isAcceptedEventTime`): browsers' clocks drift, and a strict "not in the future" would drop good events.
- **Closed lists.** Failure reasons are `TIMEOUT`, `FRAME_FAILED`, `GAME_ERROR` (an unsupported device is not a
  failure); adapters are the player's adapter names; page types are `ANALYTICS_PAGE_TYPES`. `rating_set`
  carries `value` and `previousValue` (`1`, `-1`, `null`), so a changed or taken-back vote is counted right.
- **Search text** is normalised by the schema (`normaliseSearchQuery`: spaces collapsed, trimmed,
  lower-cased, cut to the search box's 100 characters); an empty search is not counted.

### One report range rule

`checkDateRange` and `dateRangeProblem` (`common/date-range.ts`) are the only range check: the ad reports,
every analytics report, the dashboard query, the audit list and the admin panel's date fields use them
(`from` not after `to`, at most 366 days, both ends counted). A refined Zod object cannot be extended, so each
query extends `DateRangeFieldsSchema` and calls the check last.

### Report numbers

- Every report row shares `AnalyticsMetricsSchema`; rates and averages come from `analyticsRates` and are
  `null` when the divisor is zero. Successful loads keep `SDK_READY` apart, and failed loads are split by
  reason, so the errors report needs no second endpoint.
- Visitors are named `estimatedVisitors` everywhere (per-tab visitors per day, summed). Searches in the
  overview are `null` while a game, category or game type filter is set: they belong to no game.

### Dashboard and system

- Each Phase 7 dashboard part is `null` for an admin without the permission of its detail screen
  (`analytics.view`, `submissions.view`, `games.view`, `settings.manage`, `audit-logs.view`, `ads.view`). The
  parts are required fields, so a card can never be forgotten; until P7-BE-08 is built the API answers `null`.
- A job row lists named fields only, never the payload. Storage usage is `NEVER_MEASURED` until the first
  snapshot, so no number is made up.

### Settings and public settings

- The default player behaviour is one object, `games.playerDefaults`, with a **schema default**: the Games
  screen built in Phase 2 sends only its three fields, and its saves keep working (they store the defaults).
  A screen that edits `playerDefaults`, or shows the Games fields beside it, must send the loaded value back.
- New public fields read safely from an answer cached before them: `analyticsCollecting` as `false` (send
  nothing), `googleAnalyticsMeasurementId` as `null`, `features` as all on (the flags' own default).
- `AUDIT_ACTIONS` moved to `@zappyo/validation`; the API re-exports it, so nothing else changed.
- The badge enum is written in precedence order: `HOT`, `NEW`, `TOP`.

## Consequences

- The backend builds the routes against these shapes; the summary tables need the SDK-ready and per-reason
  load counts, game page views and category views ([../analytics.md](../analytics.md) section 6).
- The website keeps the tab id and the arrival `entry` in memory and sends both with each batch.
- The admin panel reads every dashboard part as possibly `null`, and keeps `playerDefaults` when it saves the
  `games` group.
