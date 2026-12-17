# BE-0035 — The analytics correctness check runs the real API as a process beside the worker's jobs

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P7-PL-02) |
| **Affects** | `apps/worker/src/analytics/analytics-correctness.integration.test.ts`, `apps/worker/test/helpers/api-server.ts`, `apps/worker/test/global-setup.ts`, [../testing.md](../testing.md), [../analytics.md](../analytics.md) section 10, [decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) section 6 |

## Context

P7-PL-02 must prove that known traffic gives exactly the known numbers on every report: events through the
real ingest route (with its bot rules, time window, enrichment and visitor hash), the worker's real flush,
rollup, final run and scores, and the real report routes. The API and the worker are separate apps: a
worker test cannot import the API's `buildTestApp()`, and an API test cannot import the worker's jobs. The
end-to-end project (`tests/e2e/`) could send the events, but there every test shares one database with
everything else that runs that day, so "every number of every report" cannot be exact, and its test API
runs with `ANALYTICS_TEST_TRAFFIC=allow`, which lifts the very headless-browser rule the check must show
working. Decision 0030 section 6 expected the check to use both test switches; that is now the job of the
end-to-end scenario in a real browser (P7-PL-03), not of the correctness check.

## Decision

1. **The check is a worker integration test that starts the real API as a child process.**
   `startApiServer()` (`apps/worker/test/helpers/api-server.ts`) runs `apps/api/src/main.ts` with `tsx`, as
   `pnpm dev` does, on a free local port, with the test file's own database (`useTestDatabase().url`), the
   test run's environment (the root `.env`, handed over by the worker's global setup as
   `inject('processEnvironment')`) and the variables the test chooses: `NODE_ENV=test`, its own origins and
   internal secret, and `ANALYTICS_TEST_TRAFFIC` empty, so automated browsers are bots as in production. It
   waits for `/health/live` and stops the process with `SIGTERM` after the file.
2. **The traffic goes in over HTTP, the jobs run in the test process.** The test posts batches to
   `POST /v1/analytics/events` with ordinary browser user agents, fixed tab ids, country headers and
   arrivals; the API pushes them onto `zappyo:test:analytics:buffer` (no key scope: the API's `NODE_ENV=test`
   list, deleted before and after the file). The test then runs the worker's job definitions directly
   (`flush-event-buffer`, `rollup-daily-statistics`, `finalise-daily-statistics`, `compute-trending`) with a
   clock it chooses, so the final run of today can be made "after midnight" without waiting a day. The
   rankings refresh after the final run and the scores is a counting stand-in: the refresh route is covered
   by the API's own tests, and a real call would leave a website-refresh job in a queue no worker reads.
3. **The days are yesterday and today (UTC), never fixed dates**, because the API keeps only events of the
   last 24 hours. Yesterday's events are dated 23:59:30 and today's 30 seconds before sending; the test
   waits while the clock is within two minutes of midnight.
4. **The expected numbers are written by hand**, from a table of visitors at the top of the file, not
   computed by code that could repeat a bug of the rollup.
5. **The admin who reads the reports is a database row with a session row** (the way the API's own
   `loginAsAdmin` factory makes one), holding only `dashboard.view` and `analytics.view`, so the dashboard's
   other parts are `null` and the whole dashboard answer is known exactly.

## Why

- It is the only place where both apps run for real on a database that holds nothing but the known
  traffic, so exact equality is a fair demand.
- A child process keeps the boundary between the apps: no app imports the other's code.
- Running the jobs in the test process with a chosen clock tests the same job definitions the queue runs,
  without waiting for schedules.

## Consequences

- The worker's integration run starts one API process for this file (a few seconds with `tsx`).
- The test uses the unscoped `NODE_ENV=test` Redis keys of the API (the buffer, the daily salt, the rate
  limits, the cached settings); only one run of the worker's integration suite runs at a time already
  (testing.md section 2).
- If the API ever needs a new required environment variable, the `.env` the test run reads must have it,
  as for `pnpm dev`.
