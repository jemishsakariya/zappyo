# Phase 7 — Analytics and Administration · Backend

| | |
|---|---|
| **Status** | Not started |
| **Area** | Backend |
| **Depends on** | Backend Phase 6 done; platform step P7-PL-01 in [../../plans/phase-7-analytics-admin.md](../../plans/phase-7-analytics-admin.md) (plan review) |
| **Last updated** | 2026-12-05 |

## Goal

Zappyo measures itself: privacy-conscious events are collected without slowing the site, summarised daily,
and used for real Popular and Trending lists, admin reports and a full dashboard. Admins can read the audit
log, manage every global setting and switch features on and off.

## Read first

- [../analytics.md](../analytics.md) — the whole file
- [../decisions/BE-0006-analytics-buffer-and-daily-summaries.md](../decisions/BE-0006-analytics-buffer-and-daily-summaries.md)
- [../database-design.md](../database-design.md) (sections 10, 11, 14), [../jobs-and-worker.md](../jobs-and-worker.md) (analytics and maintenance queues)
- [../api-design.md](../api-design.md) (analytics, audit-logs, settings)

## In scope / Out of scope

- **In:** analytics tables and partitions, event contracts, the ingestion endpoint, enrichment and bot
  filtering, buffer flush, daily rollups, popularity and trending scores, report endpoints, the full
  dashboard, storage usage measurement, audit-log read endpoints, the complete settings module, feature
  flags, retention jobs, privacy controls.
- **Out:** sending events from the browser and Google Analytics loading (frontend); charts and screens
  (admin panel); ad revenue numbers (blocked in Phase 5); monitoring and alerting (Phase 8).

## Steps

### Analytics pipeline

- [ ] **P7-BE-01 — Analytics tables and partitions**
  - **Do:** Migration for `analytics_events` partitioned by month, `game_daily_statistics`,
    `site_daily_statistics`, `search_query_daily_statistics`. A helper that creates the next partitions.
  - **Where:** `packages/database/prisma/` (hand-written partition SQL).
  - **Depends on:** P6-BE-01.
  - **Done when:** inserting an event for next month works because its partition already exists.
  - **Tests:** integration — events land in the right partition; summary uniqueness keys; partition helper
    is idempotent.

- [ ] **P7-BE-02 — Event contracts and ingestion endpoint**
  - **Do:** Zod schemas for every event in [../analytics.md](../analytics.md) section 2. `POST
    /v1/analytics/events`: validate up to 20 events (a bad event is dropped alone), push to the Redis buffer,
    answer `202`. Rate limited. No Postgres access in the request. Drop and count when Redis is down.
  - **Where:** `apps/api/src/modules/analytics/ingest.*`, `packages/validation/src/analytics/`.
  - **Depends on:** P7-BE-01, P1-BE-09.
  - **Done when:** ingestion answers in a few milliseconds under load.
  - **Tests:** unit — each event schema; unknown event name refused. Integration — valid batch is buffered;
    mixed batch keeps the good events; over 20 refused; future and too-old timestamps dropped; rate limit;
    Redis stopped still answers `202` and logs a counter; the request runs no database query.

- [ ] **P7-BE-03 — Enrichment, visitor hash and bot filter**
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

- [ ] **P7-BE-04 — Buffer flush job**
  - **Do:** `flush-event-buffer` repeatable job: take a bounded batch from the Redis list, bulk insert, put
    the batch back on failure.
  - **Where:** `apps/worker/src/analytics/flush-event-buffer.job.ts`.
  - **Depends on:** P7-BE-02.
  - **Done when:** buffered events appear in `analytics_events` within seconds.
  - **Tests:** integration — batch inserted once; simulated insert failure loses nothing; a large backlog is
    drained over several runs; two overlapping runs do not duplicate rows.

- [ ] **P7-BE-05 — Daily rollup job**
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

- [ ] **P7-BE-06 — Popularity and trending scores**
  - **Do:** `compute-trending` job with the formulas in [../analytics.md](../analytics.md) section 8 and
    every number read from settings. Switch `list=popular` and `list=trending` from the Phase 3 temporary
    rule to the stored scores. Refresh the `games` and `home` tags after each run.
  - **Where:** `apps/worker/src/analytics/compute-trending.job.ts`, `apps/api/src/modules/games/`.
  - **Depends on:** P7-BE-05.
  - **Done when:** lists reflect real, filtered activity and change without a deploy when settings change.
  - **Tests:** unit — both formulas with fixed inputs, half-life decay, the minimum-visitors rule, weights
    from settings. Integration — scripted activity reorders the trending list; a game below the minimum is
    absent; unpublished games get no score; one visitor reloading does not raise a score.

### Reports and dashboard

- [ ] **P7-BE-07 — Report endpoints**
  - **Do:** Overview, per-game list, single game over time, categories, search queries, devices, traffic
    sources. All read summary tables only, take a date range (maximum 366 days) and the filters in
    [../analytics.md](../analytics.md) section 7.
  - **Where:** `apps/api/src/modules/analytics/reports.*`.
  - **Depends on:** P7-BE-05.
  - **Done when:** every report answers quickly with a year of seeded summaries.
  - **Tests:** integration — each filter; range above the maximum refused; failure rate and average load
    time correct; `analytics.view` required; no query touches `analytics_events`.

- [ ] **P7-BE-08 — Full dashboard and storage usage**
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

### Administration

- [ ] **P7-BE-09 — Audit-log read endpoints**
  - **Do:** List with filters (admin, action, entity, date range) and detail with before/after. Read-only.
  - **Where:** `apps/api/src/modules/audit-logs/`.
  - **Depends on:** P1-BE-17.
  - **Done when:** an admin can answer "who changed this and when".
  - **Tests:** integration — filters and pagination; `audit-logs.view` required; no endpoint can change or
    delete an entry; details contain no secrets.

- [ ] **P7-BE-10 — Complete the settings module**
  - **Do:** Make sure every group in spec section 21 exists with a schema, defaults and tests: `general`,
    `branding`, `contact`, `social`, `theme`, `email`, `uploads`, `games` (allowed types, default player
    behaviour), `submissions`, `registration`, `maintenance`, `storage` (retention), `analytics`, `consent`,
    `seo`, `ads`, `features`. Move any remaining hardcoded limit into settings. Review the public allowlist.
  - **Where:** `packages/validation/src/settings/`, `apps/api/src/modules/settings/`.
  - **Depends on:** P1-BE-21.
  - **Done when:** an admin can change every item in spec section 21 without a deploy.
  - **Tests:** unit — every group schema with valid and invalid values. Integration — each save validated,
    audit-logged and cache-refreshed; public endpoint still exposes only allowlisted keys; a retention
    change is picked up by the next job run.

- [ ] **P7-BE-11 — Feature flags**
  - **Do:** The `features` group as named boolean flags with defaults in code. A small `isFeatureEnabled()`
    helper for the API and worker. Public flags included in `GET /v1/settings`.
  - **Where:** `apps/api/src/modules/settings/features.*`.
  - **Depends on:** P7-BE-10.
  - **Done when:** a feature (for example player registration or ratings) can be switched off and its
    endpoints answer with a clear refusal.
  - **Tests:** unit — unknown flag name refused; default used when unset. Integration — turning a flag off
    disables its routes and is reflected in public settings.

- [ ] **P7-BE-12 — Retention jobs**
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

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Event schemas, enrichment tables, bot rules, visitor hash, popularity and trending formulas, settings schemas, flag evaluation | Vitest |
| Integration | Ingest → flush → rollup → scores end to end, idempotent rollups, exactly-once play counts, report filters, dashboard numbers, audit-log reads, every settings group, retention jobs | Vitest + real Postgres/Redis/Garage |
| End-to-end | Owned by P7-PL-03; correctness cross-check by P7-PL-02 | Playwright |
| Manual checks | Compare one day's report numbers with a hand count of raw events | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] No analytics table or log contains a raw IP address.
- [ ] Popular and Trending use stored scores; the Phase 3 temporary rule is removed.
- [ ] kyp docs updated (list below).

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
