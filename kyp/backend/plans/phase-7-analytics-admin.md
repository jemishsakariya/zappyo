# Phase 7 — Analytics and Administration · Backend

| | |
|---|---|
| **Status** | Blocked (built and tested, CI green 2026-12-17; ad revenue numbers wait for the providers' approval, the per-region consent rule for the legal review) |
| **Area** | Backend |
| **Depends on** | Backend Phase 6 done; platform step P7-PL-01 in [../../plans/phase-7-analytics-admin.md](../../plans/phase-7-analytics-admin.md) (plan review) |
| **Last updated** | 2026-12-17 |

## Goal

Zappyo measures itself: privacy-conscious events are collected without slowing the site, summarised daily,
and used for real Popular and Trending lists, admin reports and a full dashboard. Admins can read the audit
log, manage every global setting and switch features on and off.

## Read first

- [../analytics.md](../analytics.md) — the whole file
- [../decisions/BE-0006-analytics-buffer-and-daily-summaries.md](../decisions/BE-0006-analytics-buffer-and-daily-summaries.md)
- [../database-design.md](../database-design.md) (sections 10, 11, 14), [../jobs-and-worker.md](../jobs-and-worker.md) (analytics and maintenance queues)
- [../api-design.md](../api-design.md) (analytics, audit-logs, settings, system)
- [BE-0010](../decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md) (the worker asks the API
  through `/internal/*`), [BE-0013](../decisions/BE-0013-public-game-orders-badge-and-new-game-position.md)
  (public orders and badges until Phase 7), [BE-0019](../decisions/BE-0019-cached-public-reads.md) (the API's
  cached reads)

## Checked against the code (P6-PL-05, 2026-12-16)

The Phase 6 phase review read this plan against the code. What already exists is named in each step's
"Checked against the code" line. In short: the settings engine has 13 groups, maintenance mode works in the
API and on the website, the audit log is written (not read), the dashboard has its Phase 2 numbers, the
`analytics` queue and the `analytics-ingest` rate-limit bucket exist, and the game columns for scores and
play counts exist. Nothing of the analytics pipeline itself exists. Open questions are listed in
[../../plans/phase-7-analytics-admin.md](../../plans/phase-7-analytics-admin.md); P7-PL-01 settles them.

## In scope / Out of scope

- **In:** analytics tables and partitions, event contracts, the ingestion endpoint, enrichment and bot
  filtering, buffer flush, daily rollups, popularity and trending scores, report endpoints, the full
  dashboard, storage usage measurement, audit-log read endpoints, the complete settings module, feature
  flags, retention jobs, privacy controls.
- **Out:** sending events from the browser and Google Analytics loading (frontend); charts and screens
  (admin panel); ad revenue numbers (blocked in Phase 5); monitoring and alerting (Phase 8).

## Steps

### Analytics pipeline

- [x] **P7-BE-01 — Analytics tables and partitions**
  - **Do:** Migration for `analytics_events` partitioned by day (decision 0030 section 5; this line said "by
    month" before P7-PL-01), `game_daily_statistics`, `site_daily_statistics`,
    `search_query_daily_statistics`. A helper that creates the next partitions.
  - **Where:** `packages/database/prisma/` (hand-written partition SQL).
  - **Depends on:** P6-BE-01.
  - **Done when:** inserting an event for next month works because its partition already exists.
  - **Tests:** integration — events land in the right partition; summary uniqueness keys; partition helper
    is idempotent.
  - **Checked against the code (P6-PL-05, 2026-12-16):** none of the four tables exists in
    `packages/database/prisma/schema.prisma`; the newest migration is
    `20261216200000_add_submission_upload_role`. Prisma cannot declare a partitioned table, so write down
    (decision record) how `analytics_events` lives beside the Prisma schema without drift, as check
    constraints already are (database-design.md section 13, rule 9).
  - **Decided (P7-PL-01, 2026-12-17):** `analytics_events` is partitioned by day, made by raw SQL in a
    migration and kept out of the Prisma models; write the mechanism (partitions made ahead, how
    `prisma migrate` stays clean) in a BE decision record ([decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) section 5).
  - **Built (2026-12-17):** migration `20261217130000_add_analytics`: `analytics.analytics_events` in its own
    PostgreSQL schema (which Prisma does not read, so no drift), `PARTITION BY RANGE (occurred_at)` one
    partition per UTC day, primary key `(occurred_at, id)`, checks, no foreign keys; the SQL functions
    `create_event_partitions` (idempotent), `event_partition_days`, `drop_event_partition` and
    `event_partition_name`; partitions from yesterday to a week ahead at migration time. Prisma models
    `GameDailyStatistic`, `SiteDailyStatistic`, `CategoryDailyStatistic`, `SearchQueryDailyStatistic` and
    `AnalyticsRollupDay`, enums `analytics_device` and `traffic_source`, `games.has_hot_badge` and
    `has_top_badge`. Partitions are made 7 days ahead by `purge-old-analytics-events` and on demand by the
    flush (`apps/worker/src/analytics/event-partitions.ts`). Decision record [BE-0032](../decisions/BE-0032-analytics-raw-events-and-day-partitions.md). The migration's header
    comments say "BE-0031" (a numbering slip; the migration was already applied, so it is not edited).
  - **Tests (passed, 2026-12-17):** `packages/database/src/analytics-schema.integration.test.ts` (11:
    partitions created once, an event lands in its day's partition, no catch-all partition, partitions
    around the migration day, a day dropped whole, closed lists and the hash format refused, the uniqueness
    keys of every summary table, country check, cascade from the game, and the drift test: the migrated
    database matches `schema.prisma` exactly); `enums.test.ts`; worker `analytics.integration.test.ts`
    ("the day partitions": the missing days ahead and nothing on a second call).

- [x] **P7-BE-02 — Event contracts and ingestion endpoint**
  - **Do:** Zod schemas for every event in [../analytics.md](../analytics.md) section 2. `POST
    /v1/analytics/events`: validate up to 20 events (a bad event is dropped alone), push to the Redis buffer,
    answer `202`. Rate limited. No Postgres access in the request. Drop and count when Redis is down.
  - **Where:** `apps/api/src/modules/analytics/ingest.*`, `packages/validation/src/analytics/`.
  - **Depends on:** P7-BE-01, P1-BE-09.
  - **Done when:** ingestion answers in a few milliseconds under load.
  - **Tests:** unit — each event schema; unknown event name refused. Integration — valid batch is buffered;
    mixed batch keeps the good events; over 20 refused; future and too-old timestamps dropped; rate limit;
    Redis stopped still answers `202` and logs a counter; the request runs no database query.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the rate-limit bucket exists: `analytics-ingest`
    (120 a minute, fails open) in `apps/api/src/common/rate-limit/buckets.ts`; use it. The `analytics` queue
    is in `QUEUE_NAMES` (`packages/validation/src/jobs/job-spec.ts`). `packages/validation/src/analytics/`
    holds only the dashboard schemas; the event schemas go beside them. The browser reaches the API through
    the website's `/api/*` rewrite (`apps/web/next.config.ts`, the visitor's address in `X-Forwarded-For`),
    while requests from the website's own server carry `X-Website-Secret` and the website server's address
    ([BE-0025](../decisions/BE-0025-website-server-requests-are-not-rate-limited-per-ip.md)): never count
    those as a visitor. Maintenance mode already closes this route (`isClosedDuringMaintenance` in
    `apps/api/src/modules/settings/settings.maintenance-mode.ts`); the client stays silent. The event list
    in analytics.md section 2 does not match the code: the Game SDK's lifecycle messages are `game_ready`,
    `game_started`, `game_paused`, `game_resumed` and `game_over` (`LIFECYCLE_TYPES`,
    `packages/game-sdk/src/messages.ts`), there is no `game_completed`; the player has an `unsupported`
    event the list lacks; and the frontend plan sends events the list does not name (tag opened, share,
    related game clicked, in-game ad outcome, web vitals). The final list is an owner question for P7-PL-01.
  - **Decided (P7-PL-01, 2026-12-17):** the event list is [decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) section 2: no `game_completed`, no web vitals,
    no unsupported/tag/share/related events. `search_performed` comes from the browser; `rating_set` and
    `game_report_submitted` from the API. The batch carries the per-tab id (optional: absent under DNT/GPC).
  - **Built (2026-12-17): contracts only, the step is not done.** `packages/validation/src/analytics/events.schemas.ts`:
    `ANALYTICS_EVENT_NAMES`, `BROWSER_EVENT_NAMES`, `API_EVENT_NAMES`, one strict properties schema per event
    (`ANALYTICS_EVENT_PROPERTIES`), `AnalyticsEventSchema` and `BrowserAnalyticsEventSchema` (discriminated on
    `name`), `AnalyticsEventBatchBodySchema` (`{ tabId?, entry?, events }`, 1–20 events as `unknown[]`),
    `parseBrowserEvents` (keeps good events, drops each bad one with `UNKNOWN_NAME`, `NOT_FROM_BROWSER` or
    `INVALID`), `isAcceptedEventTime` (24 hours back, 5 minutes ahead), `normaliseSearchQuery`; the
    dimensions in `analytics-dimensions.ts` ([BE-0030](../decisions/BE-0030-phase-7-contract-details.md)).
    Unit tests in `events.schemas.test.ts` and `phase-7-json-schema.test.ts` pass. Still to build: the
    route, the Redis buffer and its integration tests. For the backend: `entry` carries the tab's referrer
    host and campaign values, from which every event of the batch gets its traffic source.
  - **Built (2026-12-17):** `apps/api/src/modules/analytics/events.routes.ts` (`POST /v1/analytics/events`,
    64 KB body limit, `analytics-ingest` per address, `202` empty `no-store`), `events.service.ts` (`ingest`:
    per-tab limit on the same bucket, `parseBrowserEvents`, `isAcceptedEventTime`, event ids, the
    collection switch read every 15 seconds; `recordApiEvent`, which never throws), `event-buffer.ts` (one
    `MULTI` of `RPUSH` + `LTRIM` to 200,000; when Redis fails the events are dropped and counted, logged at
    most once a minute). `packages/validation/src/analytics/pipeline.schemas.ts`
    (`BufferedAnalyticsEventSchema`, `analyticsBufferKeyOf`). The rating routes record `rating_set` (with
    the vote before, only when it changed) and the report route `game_report_submitted`, after the save
    (`recordEvent`, passed by `app.ts`). The files are `events.*`, not `ingest.*`.
  - **Tests (passed, 2026-12-17):** unit `events.service.test.ts` (13: what only the API decides, bad and
    API-only events dropped alone, too old and future events dropped, per-day salt, no visitor without a tab
    id or under DNT/GPC, per-tab limit, no plausible headers, headless rule and test traffic, private search
    text, the collection switch, salt failure, `recordApiEvent`) and `pipeline.schemas.test.ts`; integration
    `events.routes.integration.test.ts` (10: `202` with no body and **no database query** (query-counting
    client) and only the Redis list filled; a bad event dropped alone; `400` for a bad envelope and over 20
    events; DNT; crawler and headless flagged; rate limit `429`; Redis down still `202` with the dropped
    counter logged; silent while collection is off; `rating_set` and `game_report_submitted` recorded).

- [x] **P7-BE-03 — Enrichment, visitor hash and bot filter**
  - **Do:** Device class from the user agent; country from the CDN header when present; traffic source from
    referrer host and campaign parameters; daily-salted visitor hash; bot and abuse rules from
    [../analytics.md](../analytics.md) section 5 with thresholds in the `analytics` settings group. Honour
    Do Not Track / Global Privacy Control and the consent settings.
  - **Where:** `apps/api/src/modules/analytics/enrich.*`, `bot-filter.*`.
  - **Depends on:** P7-BE-02.
  - **Done when:** no raw IP address is stored anywhere by analytics.
  - **Tests:** unit — device and source classification tables; visitor hash changes when the daily salt
    changes; each bot rule; query normalisation drops email-like and long-number queries. Integration — a
    crawler user agent is flagged; DNT request gets no visitor id.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the `analytics` settings group does not exist
    (`SETTINGS_GROUP_KEYS` in `packages/validation/src/settings/settings.schemas.ts` has 13 groups, see
    P7-BE-10). This step reads it first, so add it here the engine's way: schema, defaults and secret fields
    in `settings.schemas.ts`, and its seed row (`packages/database/src/seed/settings.ts`). The `consent`
    group (`requireConsent`, `tool`, `withoutConsent`) speaks about ads only; what analytics may do before
    consent belongs in `analytics` and waits for the legal review (Blocked row). `IpHasher`
    (`apps/api/src/common/crypto/`) hashes addresses for the audit log; the visitor hash needs its own
    daily salt. The visitor hash needs a first-party id that the browser keeps for the day, but the
    frontend plan (P7-FE-01) keeps only a per-tab id in memory: settle what the browser stores and when
    (owner question). A headless-browser rule flags Playwright too, so the Phase 7 tests need a test-only
    way through (team choice, P7-PL-01).
  - **Decided (P7-PL-01, 2026-12-17):** the browser keeps only a per-tab id in memory; visitor hash =
    hash(tab id + daily salt) on the server. Counting needs no consent; `analytics.isCollecting` turns it
    off. `ANALYTICS_TEST_TRAFFIC=allow` (API config, refused when `NODE_ENV=production`) lifts only the
    headless/automation rule. The `analytics` group fields and defaults are in [decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) section 4.
  - **Built (2026-12-17):** `apps/api/src/modules/analytics/event-enrichment.ts` (`deviceOf`, `countryOf`
    from `cf-ipcountry` or `cloudfront-viewer-country` through `countryHeaderOf` in
    `common/http/request-context.ts`, `trafficSourceOf` from `entry`, `isStorableSearchQuery`),
    `bot-rules.ts` (no plausible user agent: dropped; known bots and, unless test traffic is allowed,
    headless browsers in the user agent or `sec-ch-ua`: flagged), `visitor-hash.ts` with
    `common/crypto/analytics-visitor-hash.ts` (HMAC-SHA-256 of the tab id with a random daily salt kept 2 days
    in Redis, `SET NX`). DNT and GPC: no visitor hash. `ANALYTICS_TEST_TRAFFIC=allow` in
    `apps/api/src/config/config.ts` (`config.analytics.countsAutomatedBrowsers`, refused in production), set
    in the three Playwright configurations and listed empty in `.env.example`; CI starts its API from
    `.env.example`, so CI counts automated browsers as bots unless a Playwright config starts the API. No
    raw IP address is stored: the rate limiter hashes its subjects and events hold no address. The thresholds
    are named constants (analytics.md section 5). The files are `event-enrichment.ts` and `bot-rules.ts`,
    not `enrich.*` and `bot-filter.*`. The consent rule per region stays in Blocked items: the legal review
    may still change what runs before consent.
  - **Tests (passed, 2026-12-17):** unit `event-enrichment.test.ts` (device, country, traffic source and
    query tables), `bot-rules.test.ts` (each rule, the test-traffic switch), `visitor-hash.test.ts` (the hash
    changes with the salt, stays the same for one tab all day, tells tabs apart; the UTC day), `events.service.test.ts`;
    `apps/api/src/config/config.test.ts` (`ANALYTICS_TEST_TRAFFIC` refused in production); integration
    `events.routes.integration.test.ts` (a crawler and a headless browser flagged; DNT gets no visitor
    hash).

- [x] **P7-BE-04 — Buffer flush job**
  - **Do:** `flush-event-buffer` repeatable job: take a bounded batch from the Redis list, bulk insert, put
    the batch back on failure.
  - **Where:** `apps/worker/src/analytics/flush-event-buffer.job.ts`.
  - **Depends on:** P7-BE-02.
  - **Done when:** buffered events appear in `analytics_events` within seconds.
  - **Tests:** integration — batch inserted once; simulated insert failure loses nothing; a large backlog is
    drained over several runs; two overlapping runs do not duplicate rows.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the worker's schedules take cron patterns only, to
    the minute (`Schedule.pattern` in `apps/worker/src/common/scheduler.ts`); a run every 10 seconds needs
    BullMQ's `every` (or a seconds field) added there. The job spec goes in a new
    `packages/validation/src/jobs/analytics.jobs.ts` on the `analytics` queue, and the job in `JOBS` and
    `SCHEDULES` (`apps/worker/src/jobs.ts`), as every job is added today.
  - **Built (2026-12-17):** `apps/worker/src/analytics/flush-event-buffer.job.ts` (every minute: the
    scheduler stays cron-only, so "within seconds" is "within a minute", BE-0032), `analytics-buffer.ts`
    (`LPOP` with a count; `putBack` to the head in order), batches of 2,000, at most 25 a run, one
    `INSERT … FROM jsonb_to_recordset … ON CONFLICT DO NOTHING` each; on failure the batch goes back and the
    job fails; invalid records dropped and counted. Job specs in
    `packages/validation/src/jobs/analytics.jobs.ts`; the worker gets its own Redis connection for the
    buffer (`JobServices.analyticsBuffer`, `main.ts`).
  - **Tests (passed, 2026-12-17):** worker `analytics.integration.test.ts` ("flush-event-buffer": valid
    events stored with their partitions and invalid records dropped alone; an event stored once when its
    batch comes back; a batch that cannot be stored (a database that cannot be reached) goes back to the
    head in order and the job fails; a backlog of 4,500 events (three batches) drained by two runs at once
    with no event stored twice); `jobs.test.ts` (schedules and queue).

- [x] **P7-BE-05 — Daily rollup job**
  - **Do:** `rollup-daily-statistics` for one date: delete and rebuild that date's rows in the three summary
    tables in one transaction, leaving out suspected bots; group low-volume countries as `OTHER`. The final
    run for a date adds successful loads to `games.plays_count` exactly once (marker per date). Schedule
    hourly for today and once for yesterday.
  - **Where:** `apps/worker/src/analytics/rollup-daily-statistics.job.ts`.
  - **Depends on:** P7-BE-04.
  - **Done when:** rerunning any date gives identical rows.
  - **Tests:** integration — known events give the expected rows for each dimension; rerun changes nothing;
    `plays_count` added once even when the final run repeats; bot events excluded; unique visitors counted
    per game per day; average load time derives correctly from sum and count. Supports P7-PL-02.
  - **Checked against the code (P6-PL-05, 2026-12-16):** `games.plays_count` (`BigInt`, default 0) exists
    and nothing writes it yet; the public game, the "Most played" homepage section (`mostPlayed` in
    `apps/api/src/modules/homepage/homepage.repository.ts`) and the admin games list (sort by plays) read it.
    A repeatable job has a fixed payload, so "today" and "yesterday" must be worked out when the job runs
    (one job name with a `day` field, or two schedules), not passed as a fixed `{ date }`. After the final
    run changes `plays_count`, refresh the lists as P7-BE-06 does.
  - **Built (2026-12-17):** `apps/worker/src/analytics/daily-rollup.ts` (`rollUpDay`: one transaction,
    marker row locked, the day's events into a temporary table without bots and with countries under 20
    events as `OTHER`, then the game, site, category and search rows rebuilt; successful loads capped at 10
    per visitor and game a day) and `rollup-daily-statistics.job.ts`: two jobs, `rollup-daily-statistics`
    (hourly at :05, today unless a `date` is given; never adds plays) and `finalise-daily-statistics` (00:20
    UTC; every ended day not final, oldest first, at most 31; adds the plays once with
    `analytics_rollup_days.finalized_at`; then the rankings refresh). New player accounts are not counted
    (no event records them).
  - **Tests (passed, 2026-12-17):** worker `analytics.integration.test.ts` ("the daily rollup and its final
    run": known events give the expected game, site, category and search rows; bots left out; small
    countries as `OTHER`; one visitor's 12 loads count 10; unique visitors per game and day; load time sum
    and count; reruns give the same rows and add no plays; the final run adds 12 plays once however often it
    or a rebuild runs after; a day not ended is never finalised; the catch-up finalises the earlier day
    only). Average load time from sum and count: `reports.routes.integration.test.ts`.

- [x] **P7-BE-06 — Popularity and trending scores**
  - **Do:** `compute-trending` job with the formulas in [../analytics.md](../analytics.md) section 8 and
    every number read from settings. Switch `sort=popular` and `sort=trending` (and the homepage sections
    that use those orders) from the Phase 3 temporary rule to the stored scores. Refresh the `games` and
    `home` tags after each run.
  - **Where:** `apps/worker/src/analytics/compute-trending.job.ts`, `apps/api/src/modules/games/`.
  - **Depends on:** P7-BE-05.
  - **Done when:** lists reflect real, filtered activity and change without a deploy when settings change.
  - **Tests:** unit — both formulas with fixed inputs, half-life decay, the minimum-visitors rule, weights
    from settings. Integration — scripted activity reorders the trending list; a game below the minimum is
    absent; unpublished games get no score; one visitor reloading does not raise a score.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the public list parameter is `sort`
    (`PUBLIC_GAME_SORTS`: `popular`, `new`, `trending`, `rated`;
    [BE-0013](../decisions/BE-0013-public-game-orders-badge-and-new-game-position.md)), not `list`. The
    Phase 3 rule is `PUBLIC_GAME_ORDERS` in `apps/api/src/modules/games/games.public-repository.ts`
    (`popular` and `trending`: `sort_order`, then `published_at`); the homepage's `featured`, `trending` and
    `mostPlayed` sections reuse it (`homepage.repository.ts`), and related games break ties with the Popular
    order. Search already breaks text-match ties with `g.popularity_score`
    (`apps/api/src/modules/search/search.repository.ts`), so it follows the scores with no change. The columns `trending_score` and `popularity_score` and their
    indexes `(status, … DESC)` exist. Badges: `badgeOf` (`games.public-mapper.ts`) gives only `NEW` (14
    days); BE-0013 leaves `HOT` and `TOP` to this phase, so add their rules here (thresholds are a team
    choice for P7-PL-01). Refreshing: the lists are also kept in the API's Redis reads `games:list` and
    `homepage` (`apps/api/src/common/cache/cached-reads.ts`), which only the API's cache invalidator clears.
    As with other maintenance work (BE-0010), the job should ask the API through an `/internal/*` route to
    refresh `games` and `home`, so the website and the API's reads change together.
  - **Decided (P7-PL-01, 2026-12-17):** trending over 7 days, half-life 2 days, Popular over 30 days, 5 visitors
    minimum, weights as named constants. `HOT` = top `hotBadgeTopCount` (12) by trending, `TOP` = top
    `topBadgeTopCount` (12) by popularity; one badge per card in the order `HOT`, `NEW`, `TOP`. The job
    refreshes the API's cached reads and the website through an API `/internal/*` route.
  - **Built (2026-12-17):** `apps/worker/src/analytics/scores.ts` (weights 3, 2, 1 as constants; half-life
    decay; minimum visitors for trending; never below zero; top-N for the badges) and
    `compute-trending.job.ts` (at :10 and :40; reads the `analytics` group with `readSettings`; writes only
    changed rows; games not public set back to zero; then `refreshGameRankings`).
    `POST /internal/analytics/refresh-rankings` (`rankings.internal-routes.ts`) clears `games` and `home`
    through the cache invalidator. `games.public-repository.ts`: `popular` by `popularity_score`, `trending`
    by `trending_score`, then the manual order; `rated` and related games break ties with
    `popularity_score`; the homepage sections use these orders. `badgeOf` gives `HOT`, then `NEW`, then
    `TOP` from `has_hot_badge` / `has_top_badge`.
  - **Tests (passed, 2026-12-17):** unit worker `scores.test.ts` (day points and weights, half-life decay,
    the window, the minimum visitors, never below zero, popularity window, top-N ties, badges) and
    `games.public-mapper.test.ts` (badge precedence); integration worker `analytics.integration.test.ts`
    ("compute-trending": scores and `HOT`/`TOP` stored, a game below the minimum gets no trending score, a
    draft is cleared, the refresh is called, a second run changes nothing), API
    `games.public.integration.test.ts` (`sort=trending` and `sort=popular` follow the stored scores, the
    manual order breaking ties, with the badges) and `reports.routes.integration.test.ts` (the internal
    route needs the secret; it clears the cached lists and refreshes the website). One visitor reloading:
    the rollup test (unique visitors).
  - **Fixed (2026-12-17, found by P7-FE-07's browser test):** the homepage's `CATEGORY` section still
    numbered a category's games in the Phase 3 manual order; it now puts `popularity_score` first, as the
    Popular order does (`homepage.repository.ts`, `categoryGameIds`). Tests (passed, 2026-12-17): API
    `homepage.integration.test.ts` ("lists a category section in the Popular order", which fails without
    the fix) and the website's `site-wide/rankings.spec.ts`.

### Reports and dashboard

- [x] **P7-BE-07 — Report endpoints**
  - **Do:** Overview, per-game list, single game over time, categories, search queries, devices, traffic
    sources. All read summary tables only, take a date range (maximum 366 days) and the filters in
    [../analytics.md](../analytics.md) section 7.
  - **Where:** `apps/api/src/modules/analytics/reports.*`.
  - **Depends on:** P7-BE-05.
  - **Done when:** every report answers quickly with a year of seeded summaries.
  - **Tests:** integration — each filter; range above the maximum refused; failure rate and average load
    time correct; `analytics.view` required; no query touches `analytics_events`.
  - **Checked against the code (P6-PL-05, 2026-12-16):** `apps/api/src/modules/analytics/` holds only the
    dashboard (`dashboard.admin-routes.ts`, `dashboard.service.ts`, `dashboard.repository.ts`). The ad
    reports already check a range of at most 366 days with `from` and `to` (`AdReportQuerySchema`,
    `GET /v1/admin/ads/reports`): use the same range rule and field names. `analytics.view` is seeded, and
    the `analytics-viewer` role has it (`packages/validation/src/permissions/permissions.ts`).
  - **Built (2026-12-17): contracts only, the step is not done.** `packages/validation/src/analytics/reports.schemas.ts`:
    `AnalyticsReportQuerySchema`, `AnalyticsGamesQuerySchema` (paged, `ANALYTICS_GAME_SORT_FIELDS`),
    `AnalyticsGameParamsSchema`, `AnalyticsGameQuerySchema`, `AnalyticsSearchQueriesQuerySchema`;
    `AnalyticsMetricsSchema` with `analyticsRates`; `AnalyticsOverviewSchema`, `AnalyticsGameRowSchema`,
    `AnalyticsGameReportSchema`, `AnalyticsCategoriesReportSchema`, `AnalyticsSearchQueriesReportSchema`,
    `AnalyticsDevicesReportSchema`, `AnalyticsTrafficSourcesReportSchema`. The range rule is now one helper,
    `checkDateRange` / `dateRangeProblem` in `common/date-range.ts`, which `AdReportQuerySchema` and the
    panel's `rangeProblem` use too. Unit tests in `reports.schemas.test.ts`, `common/date-range.test.ts` and
    the ads tests pass. For the backend: the metrics need SDK-ready loads, failures per reason, game page
    views and category views in the summaries (analytics.md section 6).
  - **Built (2026-12-17):** `apps/api/src/modules/analytics/reports.repository.ts` (SQL over the summary
    tables only), `reports.service.ts` (one row per day, zeros included; site page views and visitors
    unless a game, category or game type filter is set; searches `null` when game-scoped) and
    `reports.admin-routes.ts` (the seven `GET /v1/admin/analytics/*` routes, `analytics.view`).
  - **Tests (passed, 2026-12-17):** unit `reports.service.test.ts`; integration
    `reports.routes.integration.test.ts` (12, with the raw-event schema renamed out of reach so a report
    that read it would fail: `401`/`403` without `analytics.view`; a range over 366 days `400`; overview
    sums with zero days; game-scoped page views; the filters device, country, traffic
    source, game type and category (the `gameId` filter is not tested on its own; the game report is); games paged and sorted; one game and `404`; categories; search terms and zero-result
    terms; every device and traffic source; failure rate and average load time). "A year of seeded
    summaries answers quickly" was not measured: that is the Phase 8 load check.

- [x] **P7-BE-08 — Full dashboard and storage usage**
  - **Do:** Extend `GET /v1/admin/dashboard` with pending submissions, launches, active visitors, popular
    games, processing jobs, failed uploads, recent activity and storage usage. `measure-storage-usage` job.
    Advertising numbers come from snapshots and are labelled as waiting for provider approval when empty.
    Date range filter. Add the `system` module endpoints for the admin Jobs and Storage screens: queues,
    jobs, failed builds and storage usage (see `system` in [../api-design.md](../api-design.md)).
  - **Where:** `apps/api/src/modules/analytics/dashboard.*`, `apps/api/src/modules/system/`,
    `apps/worker/src/maintenance/measure-storage-usage.job.ts`.
  - **Depends on:** P7-BE-07, P2-BE-25.
  - **Done when:** every number in spec section 10's dashboard list has a real source or an honest empty state.
  - **Tests:** integration — numbers match seeded data; date range respected; ad block shows the waiting
    state with no invented values; storage figure matches a known bucket content; queue counts match jobs
    added in the test; a failed build appears with its reason; job payloads never include secrets; each
    `system` endpoint refuses a caller without its permission.
  - **Checked against the code (P6-PL-05, 2026-12-16):** `GET /v1/admin/dashboard` is built (P2-BE-25):
    `gamesByStatus`, `buildsInProgress` (the processing jobs), `buildsFailed` (the failed uploads) and
    `recentBuilds` (`AdminDashboardSchema` in `packages/validation/src/analytics/dashboard.schemas.ts`).
    Pending submissions are already counted by `GET /v1/admin/inbox-counts` (`submissionsPendingReview`,
    P6-BE-14) for the "Waiting for you" card: reuse that count, do not add a second one. The ad numbers
    already have an honest state: `GET /v1/admin/ads/reports` answers `WAITING_FOR_PROVIDER_APPROVAL` while
    no snapshot exists; reuse it. Not built: `apps/api/src/modules/system/` and a place for the
    `measure-storage-usage` result (no table; choose a table or a Redis key). Material that exists: the
    buckets `quarantine`, `games`, `media` (`BUCKETS`, `packages/storage/src/config.ts`),
    `Storage.listObjects` with sizes, and `game_builds.total_size_bytes`. Temporary files are each worker's
    own folder (`cleanup-temp-files.job.ts`), so only the worker that runs the job can measure its own. The
    API only adds jobs (`apps/api/src/common/queues/job-producer.ts`); the queue and job routes need read
    access to BullMQ. `send-email` payloads carry one-time links (invite, reset, verify and the 180-day
    submission status link, `packages/validation/src/jobs/email.jobs.ts`): the jobs list must never show
    them. P7-AD-10's **Clean inactive builds now** has no route in api-design.md: add one here that runs the
    purge behind `/internal/purge-inactive-builds`, or drop the button (team choice). Whether "recent
    activity" (who did what) also needs `audit-logs.view` is a team choice too.
  - **Decided (P7-PL-01, 2026-12-17):** "Clean inactive builds now" is dropped (the nightly job does it). Recent
    activity on the dashboard is shown only with `audit-logs.view`. `measure-storage-usage` stores a daily
    snapshot in a small table.
  - **Built (2026-12-17): contracts only, the step is not done.** `AdminDashboardSchema` gains `activity`,
    `pendingSubmissions`, `queues`, `storage`, `recentActivity` and `ads`, each `null` without its
    permission, and `AdminDashboardQuerySchema` (both dates or neither; default the last
    `DASHBOARD_DEFAULT_RANGE_DAYS`). The API's dashboard service answers `null` for all six until this step
    fills them. `packages/validation/src/system/system.schemas.ts`: `SystemQueuesSchema`,
    `ListSystemJobsQuerySchema`, `SystemJobSchema` (named fields only, never the payload),
    `ListFailedBuildsQuerySchema`, `FailedBuildSchema`, `StorageUsageSchema` / `SystemStorageUsageSchema`
    (`NEVER_MEASURED` or the snapshot) and `StorageSummarySchema`. Unit tests in `dashboard.schemas.test.ts`
    and `system.schemas.test.ts` and the dashboard integration test pass. For the backend: `STORAGE_BUCKETS`
    repeats `BUCKETS` of `@zappyo/storage` (validation imports no package); `failedReason` of a `send-email`
    job may hold an address, so trim it to the error's kind there.
  - **Built (2026-12-17): system routes and storage usage; the step is not done** (the dashboard parts are
    still `null`). `apps/api/src/modules/system/` (`GET /v1/admin/system/queues`, `/jobs`, `/failed-builds`
    with `games.view`, `/storage-usage` with `settings.manage`), reading BullMQ through
    `apps/api/src/common/queues/queue-inspector.ts`; a job row never carries the payload, shows ids only when
    they are ids and never for `send-email`, and its error text loses addresses and links
    (`job-error-text.ts`). `measure-storage-usage` (`apps/worker/src/maintenance/measure-storage-usage.job.ts`
    and `storage-usage.ts`, daily 04:15 UTC) writes one row a day in the new `storage_usage_snapshots` table
    (migration `20261217120100_add_storage_usage_snapshots`) and keeps 366 days.
    [BE-0031](../decisions/BE-0031-administration-jobs-and-feature-flags.md). Tests (passed, 2026-12-17):
    `apps/api/src/modules/system/system.integration.test.ts` (queue counts and the job list against real
    BullMQ queues: filters, paging, never a payload field or value, a failed `send-email` with its address and
    link removed; failed builds; `NEVER_MEASURED`, then the newest snapshot; each route's permission),
    `job-error-text.test.ts`; worker `measure-storage-usage.integration.test.ts` (real Garage sizes, exact
    biggest games, builds to clean and temporary folder, one row however often it runs, old rows removed),
    `storage-usage.test.ts` (`BUCKETS` equals `STORAGE_BUCKETS`) and `jobs.test.ts` (the schedule).
  - **Built (2026-12-17): the dashboard parts; the step is done.** `GET /v1/admin/dashboard` takes
    `?from&to` (`AdminDashboardQuerySchema`; default the last 7 days up to today, UTC) and fills the six
    parts, each read by the same code as its detail screen: `activity` from the reports service (overview
    totals and days, the games report by `-launchAttempts`, games without a launch left out),
    `pendingSubmissions` from `countSubmissionsPendingReview` (inbox), `queues` from the queue inspector,
    `storage` from the newest snapshot (`storageSummary`, system), `recentActivity` from the audit log's first
    page and `ads` from the ad report (status, providers, currency, totals). Each is `null` without its
    permission; a part that fails is `null` and named in the new `unavailable` field and the rest answers
    `200`. The dashboard is registered last (`dashboardModule` in `analytics/index.ts`, wired in `app.ts`);
    `inboxModule`, `systemModule`, `auditLogsModule` and `advertisementsModule` now return their readers.
    [BE-0033](../decisions/BE-0033-dashboard-parts-and-a-part-that-fails.md).
  - **Tests (passed, 2026-12-17):** integration `dashboard.routes.integration.test.ts` (14: the Phase 2
    numbers; activity for the default range against seeded summaries, days with zeros, popular games in order
    without a game that only had views, the same totals as `/analytics/overview`, a chosen range; `400` for
    one date or over 366 days; pending submissions equal to `inbox-counts`; queue counts for jobs added to a
    real BullMQ queue equal to `/system/queues`; `NEVER_MEASURED`, then the newest snapshot's summary; the ten
    newest audit entries equal to the audit log's first page; ads `WAITING_FOR_PROVIDER_APPROVAL` with zero
    totals, then the stored provider numbers for the range equal to `/ads/reports`; each part `null` without
    its permission (no `audit-logs.view`, no `analytics.view`, `dashboard.view` only); queues down: `200`,
    `queues: null`, `unavailable: ['queues']`, a warning logged, and nothing listed for an admin who may not
    see the queues); the `system`, `inbox`, `audit-logs`, `advertisements` and `analytics` integration suites
    and the API unit suite (705); validation `dashboard.schemas.test.ts` (`unavailable`).

### Administration

- [x] **P7-BE-09 — Audit-log read endpoints**
  - **Do:** List with filters (admin, action, entity, date range) and detail with before/after. Read-only.
  - **Where:** `apps/api/src/modules/audit-logs/`.
  - **Depends on:** P1-BE-17.
  - **Done when:** an admin can answer "who changed this and when".
  - **Tests:** integration — filters and pagination; `audit-logs.view` required; no endpoint can change or
    delete an entry; details contain no secrets.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the `audit_logs` table (`AuditLog` in
    `schema.prisma`: admin, `action`, `entity_type`, `entity_id`, `summary`, `details`, `ip_hash`,
    `user_agent`, `request_id`, indexes by date, entity and admin) and the writer
    (`apps/api/src/common/audit/audit-log.ts`, 139 `AUDIT_ACTIONS`, secrets removed by `remove-secrets.ts`)
    exist since P1-BE-17. There is no read route and no `audit-logs` module. `AUDIT_ACTIONS` lives in the
    API; the panel's action filter needs it, so move it to `@zappyo/validation`. There is no reason column:
    an action's reason is in `details` where it has one. The Phase 6 history tables refuse updates with the
    `forbid_update()` trigger (migration `20261216180000_add_developers_and_submissions`); `audit_logs` has
    none. Whether to add it is a team choice for P7-PL-01.
  - **Decided (P7-PL-01, 2026-12-17):** `audit_logs` gets the `forbid_update()` trigger in a new migration (deletes
    stay allowed); `AUDIT_ACTIONS` moves to `packages/validation`.
  - **Built (2026-12-17): contracts only, the step is not done.** `AUDIT_ACTIONS`, `AuditAction` and
    `AuditActionSchema` moved to `packages/validation/src/audit/audit.schemas.ts` (the API re-exports them
    from `common/audit`); `ListAuditLogsQuerySchema` (`adminUserId`, `action`, `entityType`, `entityId`,
    `from`, `to`, paged), `AuditLogParamsSchema`, `AuditLogListItemSchema` and `AuditLogEntrySchema`
    (`before`, `after`, other `details`, `userAgent`, `requestId`; never the IP hash). Unit tests in
    `audit.schemas.test.ts` pass. Still to build: the routes, the trigger migration and their tests.
  - **Built (2026-12-17):** `apps/api/src/modules/audit-logs/` (`GET /v1/admin/audit-logs`, filters by
    admin, action, entity type and id and UTC dates, newest first, paged; `GET …/{auditLogId}` with `before`,
    `after`, the other `details`, never the IP hash; both `audit-logs.view`). Migration
    `20261217120000_make_audit_logs_append_only`: the `forbid_update()` trigger on `audit_logs` and an
    `(action, created_at DESC)` index. No code updates an audit row (checked). Secrets in details are removed
    when written (`remove-secrets.ts`, its existing tests).
  - **Tests (passed, 2026-12-17):** `apps/api/src/modules/audit-logs/audit-logs.integration.test.ts` — each
    filter, both dates included, paging, an unknown action and a backwards range refused, list rows without
    details, the detail's before/after and other facts, no IP hash, `404`, `audit-logs.view` required (`403`,
    `401`), and in the database an `UPDATE` refused by the trigger (Prisma and raw SQL) while a `DELETE` works.

- [x] **P7-BE-10 — Complete the settings module**
  - **Do:** Make sure every item in spec section 21 is stored in a settings group (or the screen that already
    owns it) with a schema, defaults and tests. Thirteen groups exist (see the check below); this phase adds
    `analytics` (P7-BE-03), `features` (P7-BE-11) and what P7-PL-01 settles for storage retention and
    default player behaviour. Move any remaining hardcoded limit into settings. Review the public allowlist.
  - **Where:** `packages/validation/src/settings/`, `apps/api/src/modules/settings/`.
  - **Depends on:** P1-BE-21.
  - **Done when:** an admin can change every item in spec section 21 without a deploy.
  - **Tests:** unit — every group schema with valid and invalid values. Integration — each save validated,
    audit-logged and cache-refreshed; public endpoint still exposes only allowlisted keys; a retention
    change is picked up by the next job run.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the engine is built (P1-BE-21): a group is its
    schema, defaults and secret fields in `packages/validation/src/settings/settings.schemas.ts` plus a seed
    row (`packages/database/src/seed/settings.ts`); `apps/api/src/modules/settings/settings.groups.ts` needs
    no change. The 13 groups in `SETTINGS_GROUP_KEYS`: `general` (`siteName`, `tagline`, `defaultTheme`),
    `branding` (`logoKey`, `iconKey`, `faviconKey`), `maintenance`, `uploads`, `games` (trusted external
    domains and build retention), `registration`, `player` (rating minimum, progress size), `seo`, `ads`,
    `consent`, `submissions` (including `allowedGameTypes`), `email` and `contact` (inquiry types). So the
    old list was wrong: there is no `social` group (social links are the navigation's `SOCIAL` menu, edited
    at `/navigation`), no `theme` group (the default theme is in `general`), no `storage` group (retention
    is spread over `games.keptInactiveBuilds` and `inactiveBuildMinAgeDays`,
    `uploads.sessionLifetimeHours` and `submissions.rejectedRetentionDays`), and `games` holds neither
    allowed types nor player defaults. Default player behaviour today is `DEFAULT_RUNTIME_CONFIG`
    (`packages/validation/src/games/runtime-config.schemas.ts`: loading timeout 60 s, fullscreen allowed)
    and the matching column defaults of `game_runtime_configs`. Spec items already met elsewhere: homepage
    (`/homepage`), default SEO (`seo`, `/seo/settings`), advertising (`ads`), consent (`consent`); the
    sender address and SMTP stay environment variables (decision 0028 section 6). Not stored anywhere:
    public "contact information" beyond the contact form (owner question). No group has a secret field
    (`SETTINGS_SECRET_FIELDS` is empty for all). Hardcoded values found: the 30-day cleanup in
    `cleanup-expired-sessions.job.ts`, the 6-hour work-folder age in `cleanup-temp-files.job.ts` and
    `NEW_BADGE_DAYS` (14) in `games.public-mapper.ts`. The worker reads groups with one helper per group
    (`apps/worker/src/common/submissions-settings.ts`, `uploads-settings.ts`): make one shared reader
    before adding `analytics`. api-design.md's group list (`storage`, `features`, social links in
    `GET /v1/settings`) is out of date; fix it with this step.
  - **Decided (P7-PL-01, 2026-12-17):** no public contact information (the owner: form only). Default player
    behaviour becomes fields of the `games` group; no `storage` group (retention stays with the groups
    that own it). New `analytics` group (P7-BE-03) and `features` group (P7-BE-11).
  - **Built (2026-12-17): contracts only, the step is not done.** `AnalyticsSettingsSchema` (group
    `analytics`, decision 0030 section 4 defaults, with bounds) and `games.playerDefaults`
    (`PlayerDefaultsSchema`, `PLAYER_DEFAULTS` from `DEFAULT_RUNTIME_CONFIG`, a schema default so the Phase 2
    Games screen's saves keep working) in `settings.schemas.ts`; seeded by the existing seed (it reads
    `SETTINGS_GROUP_KEYS`). `PublicSettingsSchema` gains `analyticsCollecting` and
    `googleAnalyticsMeasurementId`, which `GET /v1/settings` fills. Unit tests in `settings.schemas.test.ts`,
    integration tests in `settings.phase-7.integration.test.ts` and the seed test pass. Left for the
    backend: the API and worker still use `DEFAULT_RUNTIME_CONFIG` where a game has no runtime row
    (`games.drafts.ts`, `games.mapper.ts`, `games.public-mapper.ts`, `origin-check.service.ts`,
    `scan-submission-file.job.ts`); switching them to `games.playerDefaults` needs a settings read there, and
    a `games` save should then also refresh the `games` cache tag. The hardcoded 30-day session cleanup,
    6-hour work-folder age and `NEW_BADGE_DAYS` have no setting yet.
  - **Built (2026-12-17):** every group, `analytics`, `features` and `games.playerDefaults` included, reads and
    saves through the existing routes with an audit entry. A game without its own runtime configuration now
    plays with `defaultRuntimeConfigOf(games.playerDefaults)` (`packages/validation/src/settings/`) in
    `games.mapper.ts`, `games.public-mapper.ts`, `games.drafts.ts`, `origin-check.service.ts` and the
    worker's `scan-submission-file.job.ts`; the API caches the group in `settings:games`, and a `games` save
    refreshes the `settings` and `games` tags (`settings.cache-tags.ts`). One worker reader,
    `apps/worker/src/common/settings.ts` (`readSettings`, `isFeatureEnabled`), replaces
    `submissions-settings.ts` and `uploads-settings.ts`. The 30-day session cleanup, 6-hour work-folder age,
    `NEW_BADGE_DAYS` and the 30-day bin stay in code, with the reasons in
    [BE-0031](../decisions/BE-0031-administration-jobs-and-feature-flags.md) and api-design.md (settings).
    api-design.md's settings section describes the groups as built.
  - **Tests (passed, 2026-12-17):** `apps/api/src/modules/settings/settings.administration.integration.test.ts`
    (each of the 15 groups reads its defaults, refuses an unknown field with `400 VALIDATION_ERROR`, saves and
    writes `settings.updated`; a `games` save refreshes `settings` and `games`; a game without its own
    configuration plays, and reads in the admin, with the saved player defaults), with the existing
    `settings.routes.integration.test.ts` (only allowlisted public keys; the public read cleared on a save)
    and `settings.phase-7.integration.test.ts`; `settings.schemas.test.ts` (every group's defaults valid, valid and
    invalid values for the groups with rules, and `defaultRuntimeConfigOf`), `games.public-mapper.test.ts` (player defaults used without a row); worker
    `src/common/settings.integration.test.ts` (defaults, stored over defaults, bad stored values fall back,
    read again on each call so the next run sees a change).
  - **Built (2026-12-17), branding with media ids:** `GET` and `PUT /v1/admin/branding/settings`
    (`settings.manage`, the contract `AdminBrandingSettingsSchema` / `SaveAdminBrandingSettingsBodySchema` the
    admin Branding screen of P7-AD-07 already calls), built as decision 0026 did for the SEO settings:
    `settings.branding.ts` (service), `settings.branding-repository.ts` and `settings.branding-routes.ts` in
    the settings module. A save stores the key of each image's widest WebP variant in the `branding` group
    and refuses a missing, deleted, non-image or unprocessed image on `values.<field>MediaId`; the settings
    engine checks `updatedAt`, writes `settings.updated` and refreshes `settings`, so `GET /v1/settings`
    gives the new URLs at once. Reading turns each key back into its image; a key whose image is gone reads
    as no image.
  - **Tests (passed, 2026-12-17):** `apps/api/src/modules/settings/settings.branding.integration.test.ts` (6:
    `settings.manage` only, signed out refused; the seeded group reads as no images; the round trip by media
    id with the widest WebP key stored, the audit entry, the `settings` refresh, the public URLs changed
    after a cached read, and cleared again; each refusal on its own field and all at once, nothing stored;
    `STALE_UPDATE`; an image deleted after the save reads as none), with the admin Playwright check in
    P7-AD-11.

- [x] **P7-BE-11 — Feature flags**
  - **Do:** The `features` group as named boolean flags with defaults in code. A small `isFeatureEnabled()`
    helper for the API and worker. Public flags included in `GET /v1/settings`.
  - **Where:** `apps/api/src/modules/settings/features.*`.
  - **Depends on:** P7-BE-10.
  - **Done when:** a feature (for example player registration or ratings) can be switched off and its
    endpoints answer with a clear refusal.
  - **Tests:** unit — unknown flag name refused; default used when unset. Integration — turning a flag off
    disables its routes and is reflected in public settings.
  - **Checked against the code (P6-PL-05, 2026-12-16):** no flag code exists (no `isFeatureEnabled`, no
    `features` group). The example above is already a setting: player registration is
    `registration.isOpen` (public `registrationOpen`, P3-BE-09) and developer submissions
    `submissions.isOpen` (public `submissionsOpen`, P6-BE-15). Do not add flags that repeat these. Which
    features get a flag (for example ratings, favorites, the blog) is an open question for P7-PL-01; the
    tests use one of the flags chosen there.
  - **Decided (P7-PL-01, 2026-12-17):** `features` = `ratings`, `favorites`, `gameReports`, all `true` by default; a
    switched-off feature's routes answer `403 FEATURE_DISABLED`; the three flags are public in
    `GET /v1/settings`. The scenarios use `ratings`.
  - **Built (2026-12-17): contracts only, the step is not done.** `FEATURE_FLAGS`, `FeatureFlagSchema` and
    `FeaturesSettingsSchema` (group `features`, all on), the error code `FEATURE_DISABLED` (403), and
    `features` in `PublicSettingsSchema`, filled by `GET /v1/settings`. Unit and integration tests as
    P7-BE-10. Still to build: `isFeatureEnabled()` and the `403` on the guarded routes.
  - **Built (2026-12-17):** `apps/api/src/modules/settings/features.ts` (`createFeatureFlags().isFeatureEnabled`,
    `featureFlagOf`, and an `onRequest` hook for `config: { feature }` answering `403 FEATURE_DISABLED`; a
    settings read that fails lets the request through) and the worker's `isFeatureEnabled` in
    `apps/worker/src/common/settings.ts`. Guarded routes: `ratings` → `GET`, `PUT`, `DELETE
    /v1/games/{slug}/rating`; `favorites` → `PUT`, `DELETE /v1/me/favorites/{slug}`, `POST
    /v1/me/favorites/sync` (the list keeps reading); `gameReports` → `POST /v1/games/{slug}/reports`
    ([BE-0031](../decisions/BE-0031-administration-jobs-and-feature-flags.md)). The flags come from the cached
    public settings, cleared by every save.
  - **Tests (passed, 2026-12-17):** `apps/api/src/modules/settings/features.test.ts` (unknown flag refused,
    defaults all on, a switched-off flag, the hook's `403` and its pass-through when settings cannot be
    read); `settings.administration.integration.test.ts` (all on by default; `ratings` off → the three rating
    routes `403 FEATURE_DISABLED`, the game page still `200`, public settings show it at once, back on works;
    `favorites` and `gameReports` off); worker `settings.integration.test.ts` (flags default on, a saved flag,
    an unknown flag refused).

- [x] **P7-BE-12 — Retention jobs**
  - **Do:** `purge-old-analytics-events` (drop partitions past retention, never before that date's rollup is
    final), `purge-soft-deleted` (hard delete binned rows and their files after retention). Periods from
    settings. A binned game is deleted through the games service's `deleteForever` (P2-BE-29), which queues
    `delete-game-files` before deleting the row
    ([BE-0012](../decisions/BE-0012-delete-forever-queues-the-file-job-first.md)).
  - **Where:** `apps/worker/src/maintenance/`.
  - **Depends on:** P7-BE-05, P7-BE-10.
  - **Done when:** the data-retention table in [../database-design.md](../database-design.md) is fully implemented.
  - **Tests:** integration — a partition without a final rollup is kept; binned game past retention is
    removed with its build files; active data is never touched; both jobs are idempotent.
  - **Checked against the code (P6-PL-05, 2026-12-16):** built retention jobs (`apps/worker/src/maintenance/`):
    `cleanup-expired-sessions` (admin sessions and sign-in tokens, 30 days, hardcoded),
    `cleanup-upload-sessions`, `cleanup-temp-files`, `purge-inactive-builds`, `expire-submissions` and
    `purge-submission-files`. Still missing from the retention table (database-design.md section 14): binned
    rows, raw analytics events, and contact messages and game reports (2 years). Tables with `deleted_at`:
    games, categories, tags, collections, pages, blog posts, media, developers, admin users and player
    users. Admin users are never hard-deleted (the audit log's foreign key is `Restrict`), and players are
    hard-deleted at once, `deleted_at` unused
    ([BE-0024](../decisions/BE-0024-player-account-settings-and-deletion.md)). `deleteForever` runs in the
    API's games service, so, as `purge-inactive-builds` does, the worker calls an `/internal/*` route
    (BE-0010); it refuses a game with a build in progress or an open upload (`409`), which the job skips
    until the next run. The 04:00 slot is already `purge-submission-files` (`apps/worker/src/jobs.ts`). The
    raw-event retention period is an owner question.
  - **Decided (P7-PL-01, 2026-12-17):** raw events are kept 90 days (`analytics.rawEventRetentionDays`).
  - **Built (2026-12-17): `purge-soft-deleted`; the step is not done** (`purge-old-analytics-events` is the
    analytics pipeline's). `apps/worker/src/maintenance/purge-soft-deleted.job.ts` (daily 03:45 UTC) calls
    `POST /internal/purge-binned-games`, which deletes forever, through the games service's `deleteForever`
    rules (BE-0012), up to 50 games in the bin for more than `GAME_BIN_RETENTION_DAYS` (30); a game restored
    and binned again, or with a build or upload running, is skipped. Only games are purged: the other
    soft-deleted rows are kept ([BE-0031](../decisions/BE-0031-administration-jobs-and-feature-flags.md),
    database-design.md section 14). Tests (passed, 2026-12-17):
    `apps/api/src/modules/games/games.purge-binned.integration.test.ts` (only the game past the retention
    goes, with `delete-game-files` queued for every build and a system audit entry; a recently binned, an
    active and a busy game keep their rows and builds; a second run deletes and queues nothing; `403` without
    the secret) and worker `purge-soft-deleted.test.ts` (the job calls the API, logs, and fails to be retried
    when the API is down). The file deletion itself is `delete-game-files`, tested since P2-BE-29; no worker
    test runs the API and Garage together for this job.
  - **Built (2026-12-17): `purge-old-analytics-events`; the step is still not done** (contact messages and
    game reports kept 2 years have no purge yet). `apps/worker/src/analytics/purge-old-analytics-events.job.ts`
    (daily 04:30 UTC, `analytics` queue, not `maintenance/`): creates the partitions from today to 7 days
    ahead, drops the days older than `analytics.rawEventRetentionDays` only when final, warns about an old
    day not final and keeps it. Tests (passed, 2026-12-17): worker `analytics.integration.test.ts`
    ("purge-old-analytics-events": the 8 days ahead created, the old final day dropped with its events, the
    old day not final kept with a warning, a second run creates and drops nothing).
  - **Built (2026-12-17): the rest of the retention table; the step is done.** Every row of database-design.md
    section 14 now has a job or a "kept" rule ([BE-0034](../decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md)):
    `apps/worker/src/maintenance/purge-old-inbox-items.job.ts` (daily 04:45 UTC, a plain delete in the
    worker) deletes contact messages and game reports that are `RESOLVED` or `DISMISSED` and were received
    and closed more than `INBOX_RETENTION_DAYS` (730, `@zappyo/validation`) ago, with their history; open
    items are never deleted. `cleanup-expired-sessions` also deletes player sessions and player and
    submission tokens 30 days after they ended, as it did for the admin ones; the table's token row said
    7 days and now says 30, the period the job always used (BE-0031, BE-0034). Tests (passed, 2026-12-17):
    worker `purge-old-inbox-items.integration.test.ts` (only the closed items received and closed over two
    years ago go, with their history; open, recently closed and younger items and the reported game stay;
    a second run deletes nothing), `cleanup-expired-sessions.integration.test.ts` (the admin case as
    before, and ended player sessions and used or expired player and developer tokens deleted, open ones and
    the 180-day status link kept, the player and submission kept, a second run deletes nothing) and
    `jobs.test.ts` (the 04:45 schedule).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Event schemas, enrichment tables, bot rules, visitor hash, popularity and trending formulas, settings schemas, flag evaluation | Vitest |
| Integration | Ingest → flush → rollup → scores end to end, idempotent rollups, exactly-once play counts, report filters, dashboard numbers, audit-log reads, every settings group, retention jobs | Vitest + real Postgres/Redis/Garage |
| End-to-end | Owned by P7-PL-03; correctness cross-check by P7-PL-02 | Playwright |
| Manual checks | Compare one day's report numbers with a hand count of raw events | — |

## Definition of done

- [x] All steps ticked.
- [x] All tests listed above pass in CI.
- [x] Lint and type-check pass.
- [x] No analytics table or log contains a raw IP address.
- [x] Popular and Trending use stored scores; the Phase 3 temporary rule is removed.
- [x] kyp docs updated (list below).

## Docs to update when this plan is finished

- [../analytics.md](../analytics.md) — final event list, thresholds, formulas as built.
- [../api-design.md](../api-design.md), [../database-design.md](../database-design.md), [../jobs-and-worker.md](../jobs-and-worker.md), [../caching.md](../caching.md).
- [../README.md](../README.md) — current state line.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P7-BE-08 (advertising numbers only) | Provider approval and report fetching (P5-BE-11) | 2026-12-04 |
| P7-BE-03 (final consent rule per region) | The professional legal review (decided 2026-12-05), which covers what may run before consent | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | Recorded the owner's answer of 2026-12-05: the legal review is decided and covers the consent rule per region. |
| 2026-12-16 | P6-PL-05: checked against the code after Phase 6; a "Checked against the code" line on every step names what exists. Fixed P7-BE-06 (`sort=`, not `list=`; homepage sections, search, badges and the API's cached reads), P7-BE-10 (the 13 real groups; no `social`, `theme` or `storage` group), P7-BE-11 (registration and submissions already have switches) and P7-BE-08 (pending submissions come from `inbox-counts`); the `analytics` group moves to P7-BE-03, its first reader. Open questions go to P7-PL-01. |
| 2026-12-17 | P7-PL-01: reviewed at phase start; owner answers and team choices recorded in decision 0030 and written into the steps as "Decided (P7-PL-01)" lines. Status In progress. |
| 2026-12-17 | Phase 7 contracts written in `@zappyo/validation` (events and batch, reports, dashboard parts, audit, system, the `analytics` and `features` groups, `games.playerDefaults`, the public settings fields, `FEATURE_DISABLED`, badge order) with [BE-0030](../decisions/BE-0030-phase-7-contract-details.md); "Built (2026-12-17): contracts" notes on P7-BE-02 and P7-BE-07 to P7-BE-11, none ticked. |
| 2026-12-17 | Administration built: P7-BE-09 (audit-log reads, append-only trigger), P7-BE-10 (player defaults read everywhere, one worker settings reader, the `games` save refreshes `games`) and P7-BE-11 (feature flags on the rating, favorite and report routes) ticked; P7-BE-08 system routes and `measure-storage-usage`, and P7-BE-12 `purge-soft-deleted`, built with notes, not ticked. [BE-0031](../decisions/BE-0031-administration-jobs-and-feature-flags.md). |
| 2026-12-17 | Analytics pipeline built: P7-BE-01 (raw events partitioned by day in the `analytics` schema; "by month" corrected), P7-BE-02, P7-BE-03 (`ANALYTICS_TEST_TRAFFIC`), P7-BE-04, P7-BE-05 (hourly rollup and the nightly final run), P7-BE-06 (stored scores, `HOT`/`TOP`, the internal refresh route) and P7-BE-07 ticked; P7-BE-12 `purge-old-analytics-events` built, the step still open. [BE-0032](../decisions/BE-0032-analytics-raw-events-and-day-partitions.md). |
| 2026-12-17 | P7-BE-08 ticked: the dashboard's six Phase 7 parts are filled from the readers of their detail screens, with a date range, and a part that cannot be read is `null` and named in `unavailable` ([BE-0033](../decisions/BE-0033-dashboard-parts-and-a-part-that-fails.md)). |
| 2026-12-17 | P7-BE-12 ticked: `purge-old-inbox-items` (closed contact messages and game reports after 2 years) and `cleanup-expired-sessions` for player sessions and player and submission tokens; the retention table's token period corrected to the 30 days the job uses. `run-job` runs one repeatable job by hand (used by the website's rankings test). [BE-0034](../decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md). |
| 2026-12-17 | P7-BE-06 fix: the homepage `CATEGORY` section follows the popularity score (it still used the Phase 3 manual order), found by the website's rankings browser test (P7-FE-07). |
| 2026-12-17 | Merge note: two agents both took BE-0033; the dashboard record keeps BE-0033 and the retention record became [BE-0034](../decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md). |
| 2026-12-17 | P7-BE-10 gap closed: `GET` and `PUT /v1/admin/branding/settings` built (media ids, decision 0026's pattern) with `settings.branding.integration.test.ts`; api-design.md no longer says "contract only". |
| 2026-12-17 | P7-PL-04: every step ticked; no analytics table holds a raw IP and the lists use stored scores. Status In progress until the phase passes CI. |
| 2026-12-17 | CI run 50013349272 on adfa342 green on all 10 jobs. Status Blocked: only the ad revenue numbers (provider approval) and the per-region consent rule (legal review) are left. |
