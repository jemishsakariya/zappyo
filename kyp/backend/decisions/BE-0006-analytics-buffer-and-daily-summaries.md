# BE-0006 — Analytics events are buffered, then summarised into daily tables in PostgreSQL

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (PostgreSQL with daily summary tables, from the tech stack sheet); Team (the buffer and rollup details) |
| **Affects** | `analytics` module, `apps/worker/src/analytics`, the `analytics_events` and daily statistics tables, the admin dashboard and reports |

## Context

The spec asks for first-party analytics: page views, game loads, launches, failures, load time, sessions,
favorites, ratings, searches, device and source splits, with reports filtered by date, game, category,
device, country and source. It also says to avoid excessive synchronous database writes and to use
background processing and aggregated reporting.

The tech stack sheet says: no separate analytics pipeline (ClickHouse) at launch; use PostgreSQL with daily
summary tables, and revisit when event volume slows PostgreSQL down.

## Decision

1. The ingestion endpoint validates a small batch of events, enriches them, pushes them onto a **Redis list**
   and answers `202`. It does not write to PostgreSQL.
2. A repeatable job (`flush-event-buffer`, every 10 seconds) **bulk-inserts** buffered events into the
   month-partitioned `analytics_events` table.
3. A rollup job rebuilds **daily summary tables** (`game_daily_statistics`, `site_daily_statistics`,
   `search_query_daily_statistics`) from raw events: hourly for today, once finally for yesterday. A rollup
   replaces that date's rows, so it is safe to rerun.
4. **Reports, the dashboard, popularity and trending read only the summary tables.**
5. Raw events are deleted after a retention period (default 90 days) by dropping old partitions.

## Why

- Requests never wait on analytics writes; a traffic spike becomes a longer list, not a slow site.
- One bulk insert every few seconds is far cheaper than one insert per event.
- Summary tables stay small, so reports stay fast as traffic grows.
- Rebuildable rollups mean a bug in a formula can be fixed and the days recomputed while raw events exist.
- Dropping a partition is instant and avoids slow mass deletes.
- No new system to run at launch, as the sheet asks.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Redis buffer + bulk insert + daily summaries (chosen) | Cheap, simple, fast reads | Up to a few seconds of events can be lost if Redis loses data; numbers are not real-time |
| Insert each event into PostgreSQL in the request | Simplest | Slows requests; heavy write load |
| One BullMQ job per event batch | Reuses the queue | Much more Redis overhead per event than a plain list |
| Increment summary counters directly, keep no raw events | Smallest storage | Cannot recompute, cannot count unique visitors, cannot filter bots after the fact |
| ClickHouse or another analytics database | Built for this at scale | Another system to run; explicitly postponed by the sheet |

## Consequences

- Analytics is "eventually right": today's numbers are up to an hour old in reports.
- Losing a few seconds of events in a Redis failure is accepted. Analytics must never take the site down.
- Unique-visitor counts need the raw events of that day, so rollups for a date must run before that date's
  partition is dropped.
- `games.plays_count` is increased once per finalised day, not per play.
- Dimensions in the summary tables (device, country, source) multiply row counts; low-volume values are
  grouped as `OTHER`.

## When to revisit

When the flush job cannot keep up, when `analytics_events` inserts or rollups noticeably load PostgreSQL, or
when the business needs real-time or much finer analysis. Then move raw events to a dedicated store and keep
the summary tables as the reporting contract.
