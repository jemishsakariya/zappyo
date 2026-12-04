# Phase 8 — Production Hardening · Backend

| | |
|---|---|
| **Status** | Not started |
| **Area** | Backend |
| **Depends on** | Backend Phase 7 done; platform step P8-PL-01 in [../../plans/phase-8-production-hardening.md](../../plans/phase-8-production-hardening.md) (plan review). Several steps run together with platform steps P8-PL-04 to P8-PL-12. |
| **Last updated** | 2026-12-04 |

## Goal

The backend is ready for real traffic and real attackers: every route and job has been reviewed, slow
queries are fixed, limits and timeouts are set on purpose, backups restore, errors and metrics are visible,
and the people running it have written runbooks. Nothing is called done without evidence.

## Read first

- [../security.md](../security.md) (the whole file, especially section 13), [../../security.md](../../security.md)
- [../testing.md](../testing.md), [../caching.md](../caching.md), [../jobs-and-worker.md](../jobs-and-worker.md)
- [../../deployment.md](../../deployment.md)
- [../../decisions/0011-monitoring-and-ad-reports-come-later.md](../../decisions/0011-monitoring-and-ad-reports-come-later.md)

## In scope / Out of scope

- **In:** backend security review and abuse tests, query and index tuning, timeouts and pooling, backend
  load tests, cache review, job resilience drill, migration and restore checks, monitoring hooks, secret
  rotation drill, dependency and image scanning, runbooks, final documentation check.
- **Out:** server provisioning, proxy and Cloudflare configuration, the deploy pipeline and the alerting
  stack itself (platform steps in the root plan); frontend and admin panel hardening (their plans).

## Steps

### Security

- [ ] **P8-BE-01 — Route-by-route review**
  - **Do:** Walk every route in the generated OpenAPI document. For each: schema is strict, permission is
    right, rate-limit bucket chosen, error codes documented, response has no internal fields. Fix gaps.
  - **Where:** all of `apps/api/src/modules/`; a checklist file attached to the pull request.
  - **Depends on:** all earlier phases.
  - **Done when:** [../api-design.md](../api-design.md) and the OpenAPI document list exactly the same routes.
  - **Tests:** an automated test compares registered routes with the documented list; the generic
    permission test and public-field denylist test cover every route.

- [ ] **P8-BE-02 — Pipeline abuse tests**
  - **Do:** Run every malicious fixture, plus new ones written for this review (deep nesting, huge file
    names, mixed-case duplicate paths, polyglot files), through the real pipeline on the staging stack.
  - **Where:** `tests/fixtures/`, pipeline integration tests.
  - **Depends on:** P2-BE-17.
  - **Done when:** none reaches `READY`, none writes outside its temp folder, none exhausts disk or memory.
  - **Tests:** the new fixtures become permanent integration tests; worker memory and disk are measured
    during the zip-bomb fixtures.

- [ ] **P8-BE-03 — Access tests from the outside**
  - **Do:** From outside the private network, try to reach: a draft build, a quarantined file, `/internal/*`,
    `/health/*`, Swagger UI, an admin route with a player session, a state change without a CSRF token, and
    another player's data.
  - **Where:** a scripted check kept in `tests/` so it can run after every deploy.
  - **Depends on:** P8-PL-04.
  - **Done when:** every attempt is refused and the script passes on staging.
  - **Tests:** the script itself; supports P8-PL-09.

- [ ] **P8-BE-04 — Secrets and logs check**
  - **Do:** Search logs from a full end-to-end run for passwords, tokens, cookies, secrets, emails and IP
    addresses. Rotate `ENCRYPTION_KEY`, the session secrets and the preview secret once as a drill, using
    the key-version mechanism and the re-encryption script.
  - **Where:** `apps/api/src/common/logger/`, `common/crypto/`, `scripts/`.
  - **Depends on:** P1-BE-10.
  - **Done when:** nothing sensitive is found and rotation works without downtime or data loss.
  - **Tests:** integration — values encrypted with the old key still decrypt after rotation and are
    re-encrypted by the script; a log-scan test fails on known secret patterns.

- [ ] **P8-BE-05 — Dependency and image scanning**
  - **Do:** Make sure CI fails on high and critical findings for packages and Docker images; containers run
    as non-root with a read-only file system; ClamAV signature age is reported.
  - **Where:** `.github/workflows/`, `infrastructure/docker/`.
  - **Depends on:** P1-PL-08.
  - **Done when:** the current scan is clean or every remaining finding has a written reason.
  - **Tests:** CI job results.

### Performance and reliability

- [ ] **P8-BE-06 — Query and index tuning**
  - **Do:** With a seeded catalogue (several thousand games, a year of summaries), read `EXPLAIN ANALYZE` for
    every public list, search, homepage, sitemap and report query and for the admin game table. Add or drop
    indexes. Turn on slow-query logging with a threshold.
  - **Where:** `packages/database/prisma/` (migrations), repositories.
  - **Depends on:** all earlier phases.
  - **Done when:** no hot query scans a whole large table; each added index is recorded in
    [../database-design.md](../database-design.md).
  - **Tests:** a seeded-data performance test asserts upper bounds on query count and time for the main
    endpoints.

- [ ] **P8-BE-07 — Timeouts, pooling and limits**
  - **Do:** Set and document: request timeout, body size limits per route group, database pool size and
    statement timeout, Redis timeouts, storage timeouts, outbound HTTP timeouts, queue concurrency, job
    timeouts. Make sure API plus worker connections fit the database's limit.
  - **Where:** `apps/api/src/config/`, `apps/worker/src/config/`, `packages/database/src/client.ts`.
  - **Depends on:** P8-BE-06.
  - **Done when:** every outbound call and every query has an upper bound.
  - **Tests:** integration — a slow query is cancelled by the statement timeout and gives a clean `503`; a
    hung outbound call times out.

- [ ] **P8-BE-08 — Backend load test**
  - **Do:** Load-test the public read endpoints, search, `/play`, analytics ingestion and the origin-check
    endpoint at the target rates agreed in P8-PL-10. Run a parallel upload-and-process test with several
    large builds. Record results and the first bottleneck.
  - **Where:** `tests/load/`.
  - **Depends on:** P8-BE-06, P8-BE-07, P8-PL-10.
  - **Done when:** targets are met or the gap and the plan to close it are written down.
  - **Tests:** the load scripts, kept for later reruns; results table in the root plan.

- [ ] **P8-BE-09 — Cache review**
  - **Do:** For every Redis cache entry and website tag, confirm the TTL, the invalidation path and the
    behaviour when Redis is down. Remove caches that do not earn their place.
  - **Where:** [../caching.md](../caching.md), services.
  - **Depends on:** P8-BE-08.
  - **Done when:** the tables in `caching.md` match the code exactly.
  - **Tests:** the existing cache tests cover every entry in the table; one test per missing entry is added.

- [ ] **P8-BE-10 — Failure drills**
  - **Do:** On staging, stop each dependency in turn (Postgres, Redis, Garage, ClamAV, SMTP, the website's
    revalidate endpoint) and kill the worker in the middle of a large build. Record what users and admins
    see and that the system recovers by itself.
  - **Where:** staging; notes in the runbooks.
  - **Depends on:** P8-PL-04.
  - **Done when:** each failure gives a clear error, loses no data and heals without manual fixes, or the
    manual fix is written in a runbook.
  - **Tests:** the drills; any surprise becomes an integration test.

- [ ] **P8-BE-11 — Migration and restore checks**
  - **Do:** Rehearse `prisma migrate deploy` from an empty database and from a copy of staging data. Restore
    a database backup and a storage backup to a clean environment and play a game from it. Check that each
    migration is safe on a live database.
  - **Where:** `packages/database/`, `infrastructure/backup/` (with P8-PL-07).
  - **Depends on:** P8-PL-07.
  - **Done when:** a restore has been done once, timed, and written down.
  - **Tests:** the rehearsal; a CI job applies all migrations to an empty database on every pull request.

### Operations

- [ ] **P8-BE-12 — Monitoring hooks**
  - **Do:** Add the backend side of what P8-PL-08 sets up: error tracking in the API and worker with request
    and job ids, a metrics endpoint or exporter (request rate, error rate, latency, queue depth, oldest job
    age, failed jobs, event-buffer length, storage usage), and personal data removed before anything leaves
    the server.
  - **Where:** `apps/api/src/common/`, `apps/worker/src/common/`.
  - **Depends on:** P8-PL-08.
  - **Done when:** a forced error and a failed job both show up in the tools within a minute.
  - **Tests:** integration — an error report carries the request id and no secrets; metrics endpoint is
    internal only.

- [ ] **P8-BE-13 — Runbooks**
  - **Do:** Write short, step-by-step runbooks: a build is stuck or failed; the queue is backing up; storage
    is full; Redis was lost; a migration failed; emergency disable of a game; emergency disable of all ads;
    rotate a secret; restore a backup; an admin lost their two-factor device; a malicious game was published.
  - **Where:** [../../deployment.md](../../deployment.md) or a linked runbook section agreed in P8-PL-12.
  - **Depends on:** P8-BE-10, P8-BE-11.
  - **Done when:** someone who did not write the code can follow each one on staging.
  - **Tests:** each runbook is walked through once by a second person.

- [ ] **P8-BE-14 — Final documentation and status check**
  - **Do:** Compare every backend kyp doc with the code. Move decisions to `Accepted` or supersede them. For
    every feature, state **implemented**, **tested** or **blocked** honestly, including engine support and ad
    reporting.
  - **Where:** `kyp/backend/`.
  - **Depends on:** every step above.
  - **Done when:** a new developer could rebuild their understanding from kyp alone.
  - **Tests:** the route-comparison test from P8-BE-01; a link check over `kyp/backend/`.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | New edge cases found in the review | Vitest |
| Integration | New malicious fixtures, timeouts, key rotation, route/documentation comparison, migrations from empty | Vitest + real services |
| Load | Public reads, search, `/play`, analytics ingestion, origin check, parallel build processing | Load scripts in `tests/load/` |
| End-to-end | All 23 scenarios on staging are owned by P8-PL-11 | Playwright |
| Manual checks | Failure drills, restore rehearsal, runbook walk-throughs, outside access attempts | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI and on staging.
- [ ] Lint and type-check pass.
- [ ] No open high or critical security finding without a written decision.
- [ ] A restore has been rehearsed successfully.
- [ ] kyp docs updated (list below).

## Docs to update when this plan is finished

- Every file in `kyp/backend/` — final check against the code.
- [../security.md](../security.md) — review results.
- [../database-design.md](../database-design.md) — final indexes.
- [../caching.md](../caching.md), [../jobs-and-worker.md](../jobs-and-worker.md) — final numbers.
- [../decisions/README.md](../decisions/README.md) — statuses.
- [../../deployment.md](../../deployment.md) — runbooks and restore notes.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P8-BE-03, P8-BE-08, P8-BE-10, P8-BE-11 | A staging environment (P8-PL-03 and P8-PL-04), which needs the owner's hosting choice and domains | 2026-12-04 |
| P8-BE-12 | The monitoring tools chosen and set up in P8-PL-08 | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
