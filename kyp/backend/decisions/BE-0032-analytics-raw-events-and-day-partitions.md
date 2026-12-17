# BE-0032 — Analytics raw events: a day-partitioned table beside Prisma, and how the pipeline runs

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P7-BE-01 to P7-BE-07, P7-BE-12 `purge-old-analytics-events`) |
| **Affects** | `packages/database/prisma/migrations/20261217130000_add_analytics/`, `schema.prisma` (the summary models, `has_hot_badge`, `has_top_badge`), `apps/api/src/modules/analytics/`, `apps/api/src/common/crypto/analytics-visitor-hash.ts`, `apps/api/src/config/config.ts` (`ANALYTICS_TEST_TRAFFIC`), `apps/worker/src/analytics/`, `packages/validation/src/analytics/pipeline.schemas.ts`, `jobs/analytics.jobs.ts`, [../analytics.md](../analytics.md), [../database-design.md](../database-design.md), [../jobs-and-worker.md](../jobs-and-worker.md), [../api-design.md](../api-design.md), [../caching.md](../caching.md) |

## Context

[Decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) section 5 settles that raw
events are partitioned **by day** (the backend plan said by month) and asks for a record of how the table
lives beside Prisma without drift. Prisma cannot declare a partitioned table. A table in `public` that the
schema does not list is a drift: `prisma migrate diff` would drop it, and the drift test fails. Building the
pipeline also left choices on how the buffer, the final run and the refresh work.

## Decision

### The raw events live in their own PostgreSQL schema

- `analytics.analytics_events` is in the schema `analytics`, made by hand-written SQL in the migration.
  Prisma introspects only `public` (the datasource has no `schemas` list), so it never sees the table and
  `migrate diff` stays clean; the drift test in `packages/database/src/analytics-schema.integration.test.ts`
  proves it on the migrated database. The summary tables are ordinary Prisma models in `public`.
- The table is `PARTITION BY RANGE (occurred_at)`, one partition per UTC day named
  `analytics_events_YYYYMMDD`. The primary key is `(occurred_at, id)`: a partitioned table's unique key must
  hold the partition column. `id` is chosen by the API, so a batch stored twice keeps one row
  (`ON CONFLICT DO NOTHING`).
- There are no foreign keys. An event may name a game deleted since, and a bulk insert must never fail on
  that. Enum-like columns are `text` with checks, so a new event name or device needs no type change.
- The partition work is four SQL functions made by the migration, so no code builds DDL strings:
  `analytics.event_partition_name(day)`, `create_event_partitions(first_day, day_count)` (idempotent, safe
  from two workers at once, returns how many it created), `event_partition_days()` and
  `drop_event_partition(day)`. The worker calls them through `apps/worker/src/analytics/event-partitions.ts`.
- Partitions are made 7 days ahead by the daily `purge-old-analytics-events`, by the migration itself
  (yesterday to a week ahead), and by the flush for any day it needs (an event up to 24 hours old). A later
  change to the table or the functions is a new hand-written migration.
- Old days are dropped whole once older than `analytics.rawEventRetentionDays`, but **never a day whose
  rollup is not final**: its events would be lost before they were counted. The job warns and keeps it.

### The pipeline

- **Buffer.** The API pushes each event onto one Redis list (`RPUSH` and `LTRIM` to 200,000 in one `MULTI`)
  and never touches Postgres in the request. The worker takes batches with `LPOP key count`, atomic, so two
  runs never take the same events; a batch that cannot be stored goes back to the head with `LPUSH` (in
  reverse, keeping its order). The scheduler takes cron patterns, so the flush runs every minute, not every
  10 seconds as BE-0006 planned; adding seconds to the scheduler was not worth it for numbers read by the hour.
- **Visitor hash.** HMAC-SHA-256 of the per-tab id with a random daily salt kept in Redis for two days
  (`SET NX`, so every API instance uses the same one). After that no hash can be made again. The helper is in
  `common/crypto`, where the API keeps its crypto.
- **Final run, once.** `rollup-daily-statistics` rebuilds a day (today by default) and never adds plays.
  `finalise-daily-statistics` rebuilds every ended day not final yet and adds its successful loads to
  `games.plays_count` in the same transaction that sets `analytics_rollup_days.finalized_at`; the marker row
  is locked first and a final day is skipped. Two job names make "today" and "the final run" plain without a
  date in a repeatable payload.
- **Caps in code.** A country with fewer than 20 events a day is summed as `OTHER`; one visitor's successful
  loads of one game count up to 10 a day. These are named constants: decision 0030 section 4 lists the
  settings, and none is a threshold.
- **Scores and badges.** `compute-trending` stores both scores and the `HOT` / `TOP` flags on `games`
  (`has_hot_badge`, `has_top_badge`), so the public lists read one row and the API's `badgeOf` only picks
  one badge (`HOT`, then `NEW`, then `TOP`). The minimum visitors applies to trending only: popularity
  already counts only visitors with a successful load. Then it asks the API, through
  `POST /internal/analytics/refresh-rankings`, to clear `games` and `home`, as BE-0010 has the worker ask the
  API for every change the API caches.
- **Test traffic.** `ANALYTICS_TEST_TRAFFIC=allow` lifts only the headless/automation rule; the API config
  refuses it in production. The three Playwright configurations set it for the API they start.

## Consequences

- `prisma migrate dev` and `migrate diff` ignore the raw events; whoever changes them writes the SQL by hand
  and the analytics schema test covers it.
- A database restore or copy must include the `analytics` schema (a plain `pg_dump` does).
- Events that arrive after a day's final run (up to 24 hours late are accepted) are not in `plays_count`; a
  rebuild by hand puts them in the day's rows only.
- The country header is taken as sent. Until the API is reachable only through the CDN, a client can choose
  its country.
- The migration's header comments name this record "BE-0031", a numbering slip made before BE-0031 was taken
  by the administration work. The migration was already applied and is not edited; this is the record they
  mean.
