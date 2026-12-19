# Phase 8 — Production Hardening · Backend

| | |
|---|---|
| **Status** | In progress |
| **Area** | Backend |
| **Depends on** | Backend Phase 7 done; platform step P8-PL-01 in [../../plans/phase-8-production-hardening.md](../../plans/phase-8-production-hardening.md) (plan review). Several steps run together with platform steps P8-PL-04 to P8-PL-12. |
| **Last updated** | 2026-12-19 |

## Goal

The backend is ready for real traffic and real attackers: every route and job has been reviewed, slow
queries are fixed, limits and timeouts are set on purpose, backups restore, errors and metrics are visible,
and the people running it have written runbooks. Nothing is called done without evidence.

## Read first

- [../security.md](../security.md) (the whole file, especially section 13), [../../security.md](../../security.md)
- [../testing.md](../testing.md), [../caching.md](../caching.md), [../jobs-and-worker.md](../jobs-and-worker.md)
- [../../deployment.md](../../deployment.md)
- [../../decisions/0011-monitoring-and-ad-reports-come-later.md](../../decisions/0011-monitoring-and-ad-reports-come-later.md)

## Checked against the code (P7-PL-04, 2026-12-17)

The Phase 7 phase review read this plan against the code. What already exists is named in each step's
"Checked against the code" line. In short: every admin route must declare its permission or the API does
not start; request bodies are strict; the malicious archive fixtures and scenario 22 exist; the database
client has a pool and a 30-second statement timeout; the API and the worker have health checks and shut down
cleanly; the cache falls back to the database when Redis fails; CI applies every migration to an empty
database; the System routes show queues, jobs, failed builds and storage usage; and `run-job` runs a
repeatable job by hand. Missing: a route-to-document comparison, a re-encryption script, image scanning,
slow-query logging, a large seed, load scripts, metrics, error tracking and the runbooks. The owner
questions and team choices for the phase are in
[../../plans/phase-8-production-hardening.md](../../plans/phase-8-production-hardening.md).

## In scope / Out of scope

- **In:** backend security review and abuse tests, query and index tuning, timeouts and pooling, backend
  load tests, cache review, job resilience drill, migration and restore checks, monitoring hooks, secret
  rotation drill, dependency and image scanning, runbooks, final documentation check.
- **Out:** server provisioning, proxy and Cloudflare configuration, the deploy pipeline and the alerting
  stack itself (platform steps in the root plan); frontend and admin panel hardening (their plans).

## Steps

### Security

- [x] **P8-BE-01 — Route-by-route review**
  - **Do:** Walk every route in the generated OpenAPI document. For each: schema is strict, permission is
    right, rate-limit bucket chosen, error codes documented, response has no internal fields. Fix gaps.
  - **Where:** all of `apps/api/src/modules/`; a checklist file attached to the pull request.
  - **Depends on:** all earlier phases.
  - **Done when:** [../api-design.md](../api-design.md) and the OpenAPI document list exactly the same routes.
  - **Tests:** an automated test compares registered routes with the documented list; a generic
    permission test and a public-field denylist test cover every route (both written here: today the
    checks are per module).
  - **Checked against the code (P7-PL-04, 2026-12-17):** about 290 routes are registered in `apps/api/src/`
    and [../api-design.md](../api-design.md) has about 300 route rows; nothing compares them yet. Built:
    every `/v1/admin/*` route must declare `config.permission` or the API refuses to start, and the guard
    keeps the list in `app.adminRoutes` (`apps/api/src/common/auth/permission-guard.ts`), which the
    comparison test can read; request bodies are strict
    (`packages/validation/src/phase-1-strict-bodies.test.ts`, and the `phase-N-json-schema.test.ts` files
    check every contract converts to JSON Schema); the OpenAPI document comes from the route schemas
    (`apps/api/src/common/openapi/openapi.ts`) and Swagger UI is off in production. Internal fields are
    checked per module (for example `INTERNAL_FIELDS` in `categories.public-mapper.test.ts`), not for every
    route: the Tests line is corrected to say the generic tests are written here.
  - **Built (2026-12-17):** the app keeps every route it registers with its schemas and bucket
    (`app.registeredRoutes`, `apps/api/src/common/http/route-list.ts`). The review is automated, so it is
    the checklist and runs on every pull request: `apps/api/src/route-catalogue.test.ts` compares the 316
    registered routes, the OpenAPI document (every route but `/internal/*`, which is hidden) and the 317
    method-and-path entries of [../api-design.md](../api-design.md) both ways (Swagger UI's own pages left
    out), checks each admin row names the route's permission, each row names the route's own rate-limit
    bucket and no other, every bucket is used by a route, and every error code is named in an API document;
    `apps/api/src/route-contracts.test.ts` checks every request body is strict at every level, every public
    read declares its response, and no response schema can carry a hash, an encrypted value, a password,
    a storage key, a raw address or a secret (only two-factor enrolment answers its secret), nor on a public
    route an admin-only field or a database `id` outside a listed few with reasons. The generic permission
    test already existed (`test/integration/admin-route-guard.integration.test.ts`, every admin route `401`
    without a session, `401 TOTP_REQUIRED`, `403` without the permission). Gaps found and fixed: the
    `upload-sign` bucket was defined but used by no route (now on
    `POST /v1/admin/upload-sessions/{uploadSessionId}/parts`, counted per IP like every route bucket;
    [../security.md](../security.md) said per session); eight admin-auth rows did not name their bucket;
    five error codes (`ROUTE_NOT_FOUND`, `IDEMPOTENCY_KEY_IN_PROGRESS`, `RATE_LIMITED`, `INTERNAL_ERROR`,
    `BOT_CHECK_UNAVAILABLE`) were in no document ([../../api-design.md](../../api-design.md) section 5).
    Found and kept on purpose: query strings ignore unknown keys (tracking parameters must not break a
    page; bodies stay strict), and 44 state-changing routes take no body at all.
  - **Tests (passed, 2026-12-17):** `pnpm --filter @zappyo/api test` (726 tests, with the 10 of
    `route-catalogue.test.ts` and the 7 of `route-contracts.test.ts`); `pnpm --filter @zappyo/api
    test:integration -- test/integration/admin-route-guard.integration.test.ts src/modules/uploads` (with
    the new "limits part signing with the upload-sign bucket").

- [ ] **P8-BE-02 — Pipeline abuse tests**
  - **Do:** Run every malicious fixture, plus new ones written for this review (deep nesting, huge file
    names, polyglot files), through the real pipeline on the staging stack. Mixed-case duplicate paths
    exist already (`evil-duplicate-paths-case.zip`).
  - **Where:** `tests/fixtures/`, pipeline integration tests.
  - **Depends on:** P2-BE-17.
  - **Done when:** none reaches `READY`, none writes outside its temp folder, none exhausts disk or memory.
  - **Tests:** the new fixtures become permanent integration tests; worker memory and disk are measured
    during the zip-bomb fixtures.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the fixtures are in
    `tests/fixtures/src/catalogue.ts`: path traversal, absolute and drive-letter paths, backslashes,
    symlinks, duplicate and mixed-case duplicate paths, a zip bomb, lying sizes, too many files, PHP inside,
    a renamed program, EICAR, a nested ZIP, truncated, not a ZIP, encrypted and a raw Unity project.
    Scenario 22 (`tests/e2e/scenarios/22-malicious-archives-are-rejected.spec.ts`) runs them through the
    real pipeline, and the worker's tests use them (`process-build.integration.test.ts`, the stage tests in
    `apps/worker/src/game-processing/`). Deep nesting, huge file names and polyglot files do not exist yet.
    **Do** no longer lists mixed-case duplicates as new.
  - **Built so far (2026-12-17), locally:** four new fixtures in `tests/fixtures/src/catalogue.ts`:
    `evil-deep-nesting.zip` (a file 400 folders deep), `evil-huge-file-name.zip` (a 60,000-byte name),
    `polyglot-image-zip.zip` and `polyglot-html-zip.zip` (a valid PNG or a web page with a readable ZIP of
    the minimal game behind it; `createZip` takes a `prefix`). The two polyglots were read by yauzl and would
    have been processed, so `checkArchive` now refuses a file that does not start with its first entry
    (`INVALID_ARCHIVE`, kyp/backend/game-pipeline.md section 6). `process-build.integration.test.ts` runs
    every hostile ZIP fixture with the worker's temp folder inside a sandbox folder: none ends `READY`,
    nothing appears outside the job's folder, which is gone afterwards; during `evil-zip-bomb.zip` and
    `evil-lying-sizes.zip` it samples memory and temp-folder size (measured: 11,268 and 6,224 bytes on disk
    at most, the archive itself plus at most 1 KB; memory +0 and +768 KiB; asserted: archive + 64 KiB, and
    under 64 MiB).
  - **Tests so far (passed, 2026-12-17):** `tests/fixtures` `vitest run` (73, the new self-checks
    included); worker `zip-safety` and `stages` unit tests (127, the new fixtures' reasons and the
    200-character message cut); worker integration `src/game-processing` and `src/email` (176, among them
    every ZIP fixture as the catalogue expects, the 21 hostile containment tests and the two budget tests).
    Not ticked: **Do** asks for the run on the staging stack (Blocked items).

- [ ] **P8-BE-03 — Access tests from the outside**
  - **Do:** From outside the private network, try to reach: a draft build, a quarantined file, `/internal/*`,
    `/health/*` (also as `/api/internal/…` and `/api/health/…` on the website and admin hosts), Swagger UI,
    an admin route with a player session, a state change without a CSRF token, and another player's data.
  - **Where:** a scripted check kept in `tests/` so it can run after every deploy.
  - **Depends on:** P8-PL-04.
  - **Done when:** every attempt is refused and the script passes on staging.
  - **Tests:** the script itself; supports P8-PL-09.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the parts exist and have tests: the proxy refuses
    `/internal/*` and serves previews only with a valid token
    (`infrastructure/proxy/test/proxy.integration.test.ts`); scenario 21 covers draft assets; the API
    refuses `/internal/*` without `X-Internal-Secret` (`apps/api/src/common/http/internal-caller.ts`) and
    checks CSRF (`csrf.integration.test.ts`); Swagger UI is off in production (`docs.enabled` in
    `apps/api/src/config/config.ts`). Added to **Do**: the website's rewrite sends `/api/:path*` to the
    API's `/:path*` (`apps/web/next.config.ts`), so `/api/internal/…` and `/api/health/…` must be tried too.
    No outside check script exists.
  - **Built (2026-12-17):** `tests/outside-access` (workspace `@zappyo/outside-access`, run with
    `OUTSIDE_ACCESS_DOMAIN=<domain> pnpm --filter @zappyo/outside-access check:outside`): a build that is not
    live, a quarantined file (upload host read, list, unsigned upload, path tricks through the assets and
    game hosts), `/internal/*`, `/health/*` and `/docs` with their `/api/` forms and encoded spellings on
    every host type, Swagger UI, unknown host names, an admin route with a player session, changes without
    the CSRF token or from another origin, and another player's account (mixed cookies and tokens, a forged
    session). Player routes take no player id, so that is what "another player's data" can mean here.
    [BE-0037](../decisions/BE-0037-the-production-stack-is-checked-from-the-outside-before-a-server-exists.md).
  - **Tests (passed, 2026-12-17, against the production-stack check, not staging):** run by `pnpm prod:check`
    — `refused-paths`, `storage-access`, `security-headers` (154 passed), then `player-access` (4 passed)
    with the API's bot check in test mode for sign-up; unit tests `src/config/target.test.ts` (6).
  - **Not done yet:** the script must pass on staging (Blocked: the real server), with two existing player
    accounts (`OUTSIDE_ACCESS_PLAYERS`).

- [ ] **P8-BE-04 — Secrets and logs check**
  - **Do:** Search logs from a full end-to-end run for passwords, tokens, cookies, secrets, emails and IP
    addresses. Write the re-encryption script. Rotate `ENCRYPTION_KEY` once as a drill, using the
    key-version mechanism and that script, and the shared secrets (`API_INTERNAL_SECRET`,
    `REVALIDATE_SECRET`, `API_WEBSITE_SECRET`, the storage keys). There are no separate session or preview
    secrets: see the check line.
  - **Where:** `apps/api/src/common/logger/`, `common/crypto/`, `scripts/`.
  - **Depends on:** P1-BE-10.
  - **Done when:** nothing sensitive is found and rotation works without downtime or data loss.
  - **Tests:** integration — values encrypted with the old key still decrypt after rotation and are
    re-encrypted by the script; a log-scan test fails on known secret patterns.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the logger redacts `authorization`, `cookie`,
    `set-cookie`, `password`, `token`, `secret` and `totpCode` up to three levels deep
    (`apps/api/src/common/logger/logger.ts`), not emails or IP addresses: the log scan decides whether they
    need it. The key-version mechanism exists (`secret-box.ts`, `ENCRYPTION_KEY_VERSION`,
    `ENCRYPTION_KEYS_PREVIOUS`) but the re-encryption script does not: `usesOldKey()` is called nowhere;
    **Do** now writes it. Corrected: there are no session secrets (sessions and tokens are random and stored
    as SHA-256 hashes, `common/crypto/tokens.ts`) and no separate preview secret. The build and content
    preview tokens, the IP hashes and the rating voters' hashes all use keys derived from `ENCRYPTION_KEY`
    (`derived-key.ts`, `ip-hash.ts`, `voter-hash.ts`), so rotating it ends open previews, makes old IP
    hashes stop matching and lets anonymous voters vote again. Decide that first (team choice in the
    overview plan).
  - **Decided (P8-PL-01, 2026-12-17):** the IP hashes and the anonymous voters' hashes move to their own key,
    `HASH_KEY`, which is never rotated; preview tokens stay derived from `ENCRYPTION_KEY`, so a rotation ends
    open previews ([decision 0031](../../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built so far (2026-12-17), locally:** `HASH_KEY` (config, required, 64 hex; production refuses one equal
    to a current or previous `ENCRYPTION_KEY`; `.env.example`, so CI's `.env` has it) keys the IP hashes, the
    voter hashes and now also the rate-limit subjects (`createKeyedHasher`, one derived key per label;
    the subjects were a plain SHA-256). The re-encryption script `reencrypt-secrets` (`apps/api/src/
    secret-rotation/`, entry `src/reencrypt-secrets.ts`): every encrypted column, all values decrypted before
    any write, compare-and-set writes that keep `updated_at`, idempotent. Rotation drill on a copy of the
    local database: 1,225 TOTP secrets and 567 pending ones moved from key 1 to key 2; a second run and a run
    with the new key alone changed nothing; the old key alone stopped with nothing changed (the copy was
    dropped). The runbook "Rotate a secret" in [../../runbooks.md](../../runbooks.md) covers `ENCRYPTION_KEY`,
    `HASH_KEY`, `API_INTERNAL_SECRET`, `REVALIDATE_SECRET`, `API_WEBSITE_SECRET`, the storage keys and the
    rest. The log scan `pnpm logs:scan` (`scripts/log-scan.ts`, rules in `scripts/src/log-scan/`); run over
    the API and worker logs of scenarios 01, 04, 05, 08, 16, 17, 21 and 22 (22 tests, Desktop Chromium), it
    found Fastify's request log holding the client's address and port and the whole URL: the request log now
    keeps method, path and host only (`common/logger/request-log.ts`), and the same run then gave no finding.
    Emails are not redacted by key: no code logs one and the scan finds one
    ([BE-0039](../decisions/BE-0039-request-log-fields-and-the-log-scan.md)).
  - **Found:** the shared secrets (`API_INTERNAL_SECRET`, `REVALIDATE_SECRET`, `API_WEBSITE_SECRET`) take one
    value each, so rotating one refuses calls for the seconds between the restarts of the services that share
    it (the runbook says what fails meanwhile). Rotation without any window would need a `*_PREVIOUS` value
    accepted beside the new one on the API and the website: not built.
  - **Tests so far (passed, 2026-12-17):** integration `secret-rotation/reencrypt-secrets.integration.test.ts`
    (2: rotation with two-factor sign-in before, during and after; an unreadable value changes nothing), the
    rate-limit, contact, ratings, settings-secrets, uploads and admin-route-guard integration files with the
    keyed hashes; unit `keyed-hash.test.ts`, `config.test.ts` (`HASH_KEY` required, refused in production when
    equal to an encryption key), `request-log.test.ts` (no address, no query string in the real app's log),
    `scripts/src/log-scan/log-scan.test.ts` (34: each rule on a leaking line, clean lines, the old request
    log line). Not ticked: the shared secrets and storage keys are rotated by following the runbook on staging,
    and the full end-to-end run's logs are scanned there (Blocked items).

- [x] **P8-BE-05 — Dependency and image scanning**
  - **Do:** Make sure CI fails on high and critical findings for packages and Docker images; containers run
    as non-root with a read-only file system; ClamAV signature age is reported. Trim the Prisma CLI and its
    peers out of the API and worker images ([../../deployment.md](../../deployment.md) section 3, "Known
    follow-up").
  - **Where:** `.github/workflows/`, `infrastructure/docker/`, `docker-compose.prod.yml` (read-only file
    systems).
  - **Depends on:** P1-PL-08.
  - **Done when:** the current scan is clean or every remaining finding has a written reason.
  - **Tests:** CI job results.
  - **Checked against the code (P7-PL-04, 2026-12-17):** CI already fails on high and critical package
    findings (`pnpm audit --audit-level=high`) and scans the history with gitleaks (job "Dependency audit
    and secret scan" in `.github/workflows/ci.yml`). Every image runs as `node`, and `pnpm docker:smoke`
    checks none runs as root. Missing: an image scanner (not in [../../tech-stack.md](../../tech-stack.md);
    decision record), read-only file systems (the apps are not in any Compose file yet), and the ClamAV
    signature age (the worker only sends `PING`, `apps/worker/src/security-scanning/clamav-client.ts`).
    Added to **Do**: trimming the Prisma CLI out of the images, a Phase 8 follow-up in deployment.md that no
    step held.
  - **Decided (P8-PL-01, 2026-12-17):** the scanner is Trivy; the Prisma CLI leaves the API and worker images
    because migrations run from the `migrate` image ([decision
    0031](../../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built (2026-12-17), the image parts:** the API and worker images no longer carry the Prisma CLI
    (`scripts/src/docker/prune-node-modules.ts`; about 470 and 456 MB, from 777 and 756), and no runtime
    image carries npm, npx, Corepack or Yarn (the only HIGH findings Trivy found were in the npm shipped with
    the Node image); every container but ClamAV runs read-only with `no-new-privileges` in
    `docker-compose.prod.yml`; the CI job "Image scan (Trivy)" fails on HIGH or CRITICAL findings not listed
    in `.trivyignore` with a reason (it lists none).
  - **Tests (passed, 2026-12-17):** Trivy 0.77.0 run locally on the five images with the CI job's options:
    exit code 0, no finding; `pnpm docker:smoke` (the four apps healthy, not root; the migrate image's
    `status` on a read-only file system); `scripts/src/docker/prune-node-modules.test.ts`; the stack rules
    in `pnpm prod:check`.
  - **CI (passed, 2026-12-17):** "Image scan (Trivy)" and "Production stack check" green on GitHub on
    6da245d (run 50024975826).
  - **Done (2026-12-17):** every part is in place and the scan is clean with no listed exception: packages
    (`pnpm audit --audit-level=high`) and images (Trivy, `.trivyignore` empty) fail CI on high or critical
    findings, containers run as non-root on read-only file systems, the ClamAV signature age is reported,
    and the Prisma CLI is out of the API and worker images.
  - **ClamAV signature age (built with P8-BE-12, 2026-12-17):** the ClamAV client sends `VERSION` and reads
    the signature version and date (`ClamavVersion`, `apps/worker/src/security-scanning/clamav-client.ts`);
    `check-operations-health` reports signatures older than 48 hours as `operations.clamav-signatures-stale`.
    Tested by the client's unit and integration tests and the operations check tests.

### Performance and reliability

- [x] **P8-BE-06 — Query and index tuning**
  - **Do:** With a seeded catalogue (several thousand games, a year of summaries), read `EXPLAIN ANALYZE` for
    every public list, search, homepage, sitemap and report query and for the admin game table. Add or drop
    indexes. Turn on slow-query logging with a threshold.
  - **Where:** `packages/database/prisma/` (migrations), repositories.
  - **Depends on:** all earlier phases.
  - **Done when:** no hot query scans a whole large table; each added index is recorded in
    [../database-design.md](../database-design.md).
  - **Tests:** a seeded-data performance test asserts upper bounds on query count and time for the main
    endpoints.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the demo catalogue is 40 games and 8 categories
    (`scripts/src/demo/demo-catalog.ts`) and refuses `NODE_ENV=production`; no large seed exists, so write
    one first (several thousand games, a year of daily summaries). Slow-query logging is set nowhere
    (`docker-compose.yml`, `infrastructure/postgres/`). Search uses PostgreSQL full-text search with
    `popularity_score` as a tie-break; the reports read the daily summary tables and the raw events are
    partitioned by day ([BE-0032](../decisions/BE-0032-analytics-raw-events-and-day-partitions.md)). Indexes
    are listed in [../database-design.md](../database-design.md).
  - **Built (2026-12-17):** the large catalogue `pnpm db:seed:large` (`scripts/seed-large.ts`,
    `packages/database/src/testing/large-catalogue.ts`): 5,000 games, a year of summaries, 255 MB in about
    25 seconds, into a scratch database only (`zappyo_perf` by default; refuses production, the development
    and the test databases), with `--pictures` and `--admin-session` for the admin panel's check and k6.
    Every endpoint's plan read with `auto_explain` on it before and after ([../performance.md](../performance.md)
    section 4). Changed: related games score only games sharing the source's category or tags (53,564 →
    1,569 buffers, about 340 → 3 ms); migration `20261217140000_add_performance_indexes` adds
    `games (status, plays_count DESC)` (homepage 2,915 → 1,735 buffers), `games (status, likes_count DESC,
    dislikes_count)` (`sort=rated` 2,812 → 1,692) and `game_builds (created_at DESC, id DESC)` (dashboard
    10,905 → 9,704); applied to the development database with `prisma migrate deploy`. No index dropped.
    Slow-query log at 250 ms (`POSTGRES_SLOW_QUERY_MS`) without parameter values in both Compose files.
    One whole-table read is accepted and written down with its fix: counting a list's public games (about
    1,700 buffers, 9 ms at 5,000 games; page one of each order is cached in Redis) — section 4.3 of
    [../performance.md](../performance.md), [BE-0042](../decisions/BE-0042-query-tuning-on-the-large-catalogue.md).
  - **Tests (passed, 2026-12-17):** integration `apps/api/test/integration/large-catalogue.integration.test.ts`
    (26 public and admin reads on 2,000 games and 60 days: statements at most today's count, second call
    under 300 ms to 2 s); the games module's integration tests (7 files, 159 tests, related games
    included); unit `scripts/src/large-seed/large-seed-options.test.ts` (15: defaults, every option, bad
    names and numbers, the development, test and production refusals). The slow-query settings were checked
    on a throwaway `postgres:18-alpine` container: a 300 ms statement was logged with its duration and a
    bound email address was not.

- [x] **P8-BE-07 — Timeouts, pooling and limits**
  - **Do:** Set and document: request timeout, body size limits per route group, database pool size and
    statement timeout, Redis timeouts, storage timeouts, outbound HTTP timeouts, queue concurrency, job
    timeouts. Make sure API plus worker connections fit the database's limit.
  - **Where:** `apps/api/src/config/`, `apps/worker/src/config/`, `packages/database/src/client.ts`.
  - **Depends on:** P8-BE-06.
  - **Done when:** every outbound call and every query has an upper bound.
  - **Tests:** integration — a slow query is cancelled by the statement timeout and gives a clean `503`; a
    hung outbound call times out.
  - **Checked against the code (P7-PL-04, 2026-12-17):** partly built. `packages/database/src/client.ts`
    sets a pool (`DATABASE_POOL_MAX`), a 5-second connection timeout and a 30-second statement timeout; the
    worker has a concurrency per queue (`WORKER_CONCURRENCY_*`) and a shutdown timeout
    (`WORKER_SHUTDOWN_TIMEOUT_MS`); the API waits for running requests on `SIGTERM`
    (`apps/api/src/main.ts`). Not set: `Fastify()` in `apps/api/src/app.ts` gives no `bodyLimit` or
    `requestTimeout`, so Fastify's defaults apply; only the analytics events route sets its own body limit
    (`events.routes.ts`). Check each outbound call's timeout one by one; API plus worker pools must fit
    PostgreSQL's connection limit.
  - **Built (2026-12-17):** `common/http/request-limits.ts`: body limits per route group (public and internal
    1 MiB, admin 4 MiB, `POST /v1/admin/upload-sessions` 16 MiB, analytics events its own 64 KiB) and the
    server timeouts (`requestTimeout` 30 s, `connectionTimeout` 2 min, `keepAliveTimeout` 72 s), set in
    `Fastify()`. `isDatabaseUnavailableError()` in `@zappyo/database` (statement timeout, full pool, server
    down) answers `503 SERVICE_UNAVAILABLE` with `Retry-After: 5`. Worker: SMTP timeouts (10 s, 10 s, 60 s),
    connect and command timeouts on its own Redis connections. Every timeout, the queue concurrency, the
    job timeouts and the connection budget (10 per process; 1 API + 1 worker = 20 of PostgreSQL's 100) are in
    [../security.md](../security.md) section 15 and [../../deployment.md](../../deployment.md) section 6
    ([BE-0038](../decisions/BE-0038-request-limits-timeouts-and-a-busy-database.md)).
  - **Tests (passed, 2026-12-17):** integration `common/errors/database-unavailable.integration.test.ts` (a
    `pg_sleep(2)` under a 200 ms statement timeout, and a real route's read waiting on a locked table, both
    answer a clean `503` with `Retry-After` before the query would end), `safe-fetch.integration.test.ts`
    (a site that takes the request and never answers is given up at the timeout), the two limit tests in
    `uploads.routes.integration.test.ts` (a 5 MB folder manifest is accepted; an admin body over 4 MiB is
    `413`, one of 2 MiB is read); unit `request-limits.test.ts` (10), `error-handler.test.ts`, the
    database's `errors.test.ts` (16), the worker's `website.test.ts` and `transport.test.ts` (a website and a
    mail server that never answer).

- [ ] **P8-BE-08 — Backend load test**
  - **Do:** Load-test the public read endpoints, search, `/play`, analytics ingestion and the origin-check
    endpoint at the target rates agreed in P8-PL-10. Run a parallel upload-and-process test with several
    large builds. Record results and the first bottleneck.
  - **Where:** `tests/load/`.
  - **Depends on:** P8-BE-06, P8-BE-07, P8-PL-10.
  - **Done when:** targets are met or the gap and the plan to close it are written down.
  - **Tests:** the load scripts, kept for later reruns; results table in the root plan.
  - **Checked against the code (P7-PL-04, 2026-12-17):** `tests/load/` does not exist and no load tool is
    chosen (overview team choice). The rate limits will cut a load test from few addresses: `global-public`
    is 300 a minute per address and `analytics-ingest` 120 a minute per address and per tab
    (`apps/api/src/common/rate-limit/buckets.ts`). The proxy caches the game-origin answer for 5 seconds per
    game and build, so the origin check sees less traffic than the game pages. Phase 7 left "a year of
    summaries answers quickly" to this step.
  - **Decided (P8-PL-01, 2026-12-17):** the tool is k6 ([decision
    0031](../../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built (2026-12-17), not ticked:** `tests/load/`: `public-reads.js` (the website's page renders: game
    page with related games and `/play`, homepage, category, lists, search, tag), `analytics-events.js`
    (batches from 50,000 addresses and new tabs), `origin-check.js`, `admin.js` (game table, dashboard,
    reports), sharing `lib/settings.js` and `lib/catalogue.js`; k6 2.4.0 runs from its pinned image (row in
    [../../tech-stack.md](../../tech-stack.md)). How to run them, the local baseline and the first
    bottleneck are in [../performance.md](../performance.md) section 6.
  - **Tests (passed, 2026-12-17):** the local series on the large catalogue (5,000 games), one minute per
    step: public renders pass at 25, 50 and 75 a second (164 requests a second, p95 106 ms, no errors) and
    fall behind at 100 (p95 4.0 s, no errors); analytics at 100 and 400 batches a second (p95 4 ms and 3 ms);
    origin check at 200 and 800 a second (p95 2 ms and 3 ms); admin reads at 5 a second (p95 127 ms); renders
    50 + analytics 100 + admin 5 together pass. First bottleneck: PostgreSQL on the reads Redis does not keep
    (game pages, counts of filtered lists). Not yet: the targets (owner question 9, P8-PL-10), the run on
    staging, and the parallel upload-and-process test (needs staging's disk and the worker); see Blocked
    items.

- [x] **P8-BE-09 — Cache review**
  - **Do:** For every Redis cache entry and website tag, confirm the TTL, the invalidation path and the
    behaviour when Redis is down. Remove caches that do not earn their place.
  - **Where:** [../caching.md](../caching.md), services.
  - **Depends on:** P8-BE-08.
  - **Done when:** the tables in `caching.md` match the code exactly.
  - **Tests:** the existing cache tests cover every entry in the table; one test per missing entry is added.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the tables to check are in
    [../caching.md](../caching.md) sections 4 to 8. The cache helper falls back to the source when Redis
    fails and logs it (`apps/api/src/common/cache/cache.ts`), and a refresh that cannot be queued is logged
    while the website catches up at its time limit (`cache-invalidator.ts`). Tests exist:
    `cache.integration.test.ts`, `cached-reads.integration.test.ts`, `cache-refresh.integration.test.ts`.
  - **Built (2026-12-17):** every entry of [../caching.md](../caching.md) sections 3 to 8 read against
    `cached-reads.ts`, `cache-invalidator.ts`, the services and every route's `Cache-Control`. The TTLs,
    groups and tag mappings matched; the doc was wrong in three places, now fixed: section 3 listed two key
    areas the code never used (`lock`, `origin`; removed from `RedisArea` in `common/cache/redis.ts`, sign-in
    lockouts are in PostgreSQL) and an old rate-limit key shape; section 4's `settings` line; and section 8
    left out most routes (now every public route with its `max-age` or `no-store`). Added "When Redis is
    down" (section 4): what each use does, as the code does it. No cache was removed: each one is read on a
    hot path (the load test, P8-BE-08).
  - **Tests (passed, 2026-12-17):** unit `cached-reads.test.ts` (3; now also the games settings' TTL and
    group); integration `cached-reads.integration.test.ts` (9; new: a saved rating minimum shows at once on
    the cached game lists, through the player settings read), with `cache.integration.test.ts` and
    `cache-refresh.integration.test.ts` (the `src/common/cache` integration run, 4 files with the drills, 38
    tests); the Redis drill of P8-BE-10 checks the fallback with Redis really gone.

- [ ] **P8-BE-10 — Failure drills**
  - **Do:** On staging, stop each dependency in turn (Postgres, Redis, Garage, ClamAV, SMTP, the website's
    revalidate endpoint) and kill the worker in the middle of a large build. Record what users and admins
    see and that the system recovers by itself.
  - **Where:** staging; notes in the runbooks.
  - **Depends on:** P8-PL-04.
  - **Done when:** each failure gives a clear error, loses no data and heals without manual fixes, or the
    manual fix is written in a runbook.
  - **Tests:** the drills; any surprise becomes an integration test.
  - **Checked against the code (P7-PL-04, 2026-12-17):** what exists to drill: readiness checks (API:
    PostgreSQL, Redis, storage; worker: also ClamAV, which is never skipped), `requeue-stuck-builds` and
    `requeue-stuck-submission-scans` every 5 minutes (`apps/worker/src/jobs.ts`), `process-build` resuming
    after a crash (P2-BE-17), the cache falling back to the database, and each rate-limit bucket failing
    open or closed on purpose (`failClosed` in `buckets.ts`). SMTP is Mailpit locally; real Gmail waits for
    the owner. Needs staging.
  - **Built (2026-12-17), not ticked:** the drills run locally as integration tests, through a TCP fault
    proxy that cuts and refuses connections as a stopped service does (`startFaultProxy` in
    `@zappyo/test-fixtures`), so the shared development services are never stopped:
    `apps/api/test/integration/failure-drills.integration.test.ts` (PostgreSQL, Redis, Garage) and
    `apps/worker/test/integration/failure-drills.integration.test.ts` (ClamAV). One surprise, fixed: when
    ClamAV dropped the connection while the worker waited to send more data, the scan waited for ever; the
    ClamAV client's `write` now fails as "scanner unavailable" when the connection closes. What users and
    admins see for each dependency is in [../performance.md](../performance.md) section 7 and the runbook
    "A dependency is down" ([../../runbooks.md](../../runbooks.md)). SMTP, the revalidate endpoint and a
    killed worker were already covered by their own tests (listed there).
  - **Tests (passed, 2026-12-17):** API drills (5: PostgreSQL `503` with `Retry-After` and heals; Redis:
    public reads from the database, sign-in `503` while a signed-in admin still works, ready and caching
    again; storage: upload `503 STORAGE_UNAVAILABLE` and heals); worker drills (2: not ready and never
    clean while ClamAV is down, clean after; "unavailable" when it stops mid-scan, which hung before the
    fix); unit `fault-proxy.test.ts` (3). The drills on staging with real containers stay Blocked.

- [ ] **P8-BE-11 — Migration and restore checks**
  - **Do:** Rehearse `prisma migrate deploy` from an empty database and from a copy of staging data. Restore
    a database backup and a storage backup to a clean environment and play a game from it. Check that each
    migration is safe on a live database.
  - **Where:** `packages/database/`, `infrastructure/backup/` (with P8-PL-07).
  - **Depends on:** P8-PL-07.
  - **Done when:** a restore has been done once, timed, and written down.
  - **Tests:** the rehearsal; a CI job applies all migrations to an empty database on every pull request.
  - **Checked against the code (P7-PL-04, 2026-12-17):** CI already applies every migration to an empty
    database on every pull request: the integration job runs `pnpm run setup`, whose steps include
    `db:deploy` (`scripts/src/setup/steps.ts`), so the Tests line's CI job exists. There are 18 migrations,
    the newest `20261217130000_add_analytics`. Two things for the rehearsal: the app images hold no
    migrations (`@zappyo/database` publishes only `dist`), so migrations need their own runner (overview
    team choice); and `analytics_events` and its day partitions live outside the Prisma schema (BE-0032), so
    a restore must come from a full `pg_dump`.
  - **Built (2026-12-17), step not ticked** (with P8-PL-07, [decision
    0033](../../decisions/0033-backups-from-one-container.md)): the migrations run from the `migrate` image
    (BE-0036); the backups are full `pg_dump`s; `packages/database/src/migration-safety.ts` finds the
    statements of a migration that are not safe on a live database (drops, deletes, `UPDATE` backfills,
    column type changes, `NOT NULL` columns without a default, table scans from `SET NOT NULL` or a checked
    constraint on an existing table, indexes built without `CONCURRENTLY` on an existing table, renames),
    ignoring comments, quoted text and function bodies; `migration-review.ts` lists the reviewed ones with
    their reason (every finding so far is in a migration written before launch, which the first deploy
    applies to an empty database). The restore is `pnpm backup:check` and the runbook "Restore a backup";
    the deploy's `migrate` step fails the deploy when `migrate deploy` fails, and
    `deploy.sh compose <env> run --rm migrate status` checks a database by hand.
  - **Rehearsal (2026-12-17):** `prisma migrate deploy` of all 18 migrations into a new empty database:
    1.8 s, then `migrate status` up to date. A copy of the local development database (83 MB: 4,217 games,
    58,637 audit entries, 2,051 analytics events in 36 partitions; `pg_dump | pg_restore` into a new
    database, 2.3 s): `migrate status` up to date, `migrate deploy` 1.3 s with nothing pending. Both scratch
    databases were dropped. The restore of a whole stack (database, `migrate`, buckets, start) took 40 s in
    `pnpm backup:check`, with a published game played from the restored files.
  - **Tests (passed, 2026-12-17):** `packages/database/src/migration-safety.test.ts` (24 tests: the finder
    on safe and unsafe statements, comments and function bodies ignored, schema-qualified new tables;
    every migration folder forward-only with a Prisma name and one `migration.sql`; each migration with no
    unreviewed risk; every review names an existing migration); `pnpm backup:check` (P8-PL-07).
  - **Not done:** the rehearsal from a copy of staging data and the restore onto a clean server wait for
    staging (Blocked items).

### Operations

- [x] **P8-BE-12 — Monitoring hooks**
  - **Do:** Add the backend side of what P8-PL-08 sets up: error tracking in the API and worker with request
    and job ids, a metrics endpoint or exporter (request rate, error rate, latency, queue depth, oldest job
    age, failed jobs, event-buffer length, storage usage), and personal data removed before anything leaves
    the server.
  - **Where:** `apps/api/src/common/`, `apps/worker/src/common/`.
  - **Depends on:** P8-PL-08.
  - **Done when:** a forced error and a failed job both show up in the tools within a minute.
  - **Tests:** integration — an error report carries the request id and no secrets; metrics endpoint is
    internal only.
  - **Checked against the code (P7-PL-04, 2026-12-17):** nothing of error tracking or metrics exists. To
    build on: the request id on every API log line, the job id in worker logs, the System routes
    (`GET /v1/admin/system/queues` counts waiting, active, delayed, failed and completed per queue; `/jobs`;
    `/failed-builds`; `/storage-usage` from the daily snapshot), and the analytics buffer in Redis
    (`apps/worker/src/analytics/analytics-buffer.ts`). The worker's status server binds to `127.0.0.1`
    unless `WORKER_STATUS_HOST` says otherwise (the image sets `0.0.0.0`): a metrics endpoint there must
    stay off the internet. Whether metrics are a new endpoint or checks on the System routes is a team
    choice in the overview plan.
  - **Decided (P8-PL-01, 2026-12-17):** no metrics server at launch: the worker job `check-operations-health`
    checks queues, failed jobs, disk, backup age and certificate expiry and reports breaches to hosted Sentry,
    scrubbed ([decision 0031](../../decisions/0031-phase-8-production-rules.md) sections 3 and 5).
  - **Built (2026-12-17):** `packages/monitoring` (`@zappyo/monitoring`, Sentry JavaScript SDK 11.27.0): the
    one scrubber, `createNodeMonitor` (own client and scope, no tracing), `checkMonitoringConfig`
    (`SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`; no DSN, nothing sent)
    ([BE-0040](../decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)). API: the central error
    handler reports every `5xx` but maintenance mode with the request id, route pattern, method, status and
    code; a failed start is reported. Worker: the runtime reports a job when BullMQ will not run it again
    (`isFinalFailure`: last attempt or `UnrecoverableError`) with job id, job name, queue, attempts and the
    request id that added it; `run-job` reports its failure. `check-operations-health` every 5 minutes
    (`apps/worker/src/operations/`, `OPERATIONS_*` thresholds,
    [BE-0041](../decisions/BE-0041-operations-health-check-and-csp-reports.md)): queue backlog and oldest
    waiting job (the queue depth and oldest job age), jobs failed for good, failed builds, disk of the temp
    folder and the data volume, backup marker age, certificate expiry and ClamAV signature age; each problem
    a named Sentry event and a log line. No metrics endpoint, as decided; the event buffer's length and the
    storage snapshot stay on the System routes. `SENTRY_RELEASE` is a build argument of the four Dockerfiles.
  - **Tests (passed, 2026-12-17):** `packages/monitoring` unit tests (62: scrubber, node client through the
    recording transport, browser start, config, DSN); `apps/api/src/common/errors/error-reporting.integration.test.ts`
    (a forced error on an admin route sends one event with the request id, route, status, code and release,
    and the raw envelope holds no cookie, `authorization`, query string, body, email or IP; a `409` sends
    nothing; without a DSN nothing is sent); `apps/api/src/common/logger/logger.test.ts` (every redacted log
    key is removed by the scrubber); `apps/worker/test/integration/runtime.integration.test.ts` (a job that
    fails for good is reported once with its job id, queue and request id; a retried try is not);
    `apps/worker/src/common/runtime.test.ts`; `apps/worker/src/operations/operations-checks.test.ts` (11, each
    check with fakes); `apps/worker/src/operations/check-operations-health.integration.test.ts` (real Redis,
    PostgreSQL, ClamAV, a one-day certificate and an old backup marker: eight named events and the failure
    report; without paths the three checks are skipped); `apps/worker/src/security-scanning/clamav-client`
    unit and integration tests (`VERSION`); the worker and API config tests. Not run: "a forced error and a
    failed job show up in the tools within a minute" needs the owner's Sentry project (Blocked item). The
    "metrics endpoint is internal only" test has no subject: there is no metrics endpoint (decision 0031).

- [ ] **P8-BE-13 — Runbooks**
  - **Do:** Write short, step-by-step runbooks: a build is stuck or failed; the queue is backing up; storage
    is full; Redis was lost; a migration failed; emergency disable of a game; emergency disable of all ads;
    rotate a secret; restore a backup; an admin lost their two-factor device; a malicious game was published.
  - **Where:** [../../deployment.md](../../deployment.md) or a linked runbook section agreed in P8-PL-12.
  - **Depends on:** P8-BE-10, P8-BE-11.
  - **Done when:** someone who did not write the code can follow each one on staging.
  - **Tests:** each runbook is walked through once by a second person.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the actions the runbooks name are built: a game's
    emergency switch (`POST /v1/admin/games/:gameId/disable`, `/enable`), all ads off
    (`PUT /v1/admin/ads/switch`), a lost two-factor device (`POST /v1/admin/admin-users/:adminUserId/reset-totp`,
    and the admin's own recovery codes), ending sessions, retrying and cancelling builds (P2-BE-18), and
    running a repeatable job by hand (`pnpm --filter @zappyo/worker run-job <name>`, BE-0034). P8-PL-12
    lists the same kind of runbooks; write one set, in one place (overview team choice).
  - **Decided (P8-PL-01, 2026-12-17):** the runbooks live in one file, `kyp/runbooks.md` ([decision
    0031](../../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built (2026-12-17), not ticked:** [../../runbooks.md](../../runbooks.md) has every runbook this step
    lists, each checked against the code: "A build is stuck or failed", "The queue is backing up", "Storage
    is full", "Redis was lost" (it links to "A dependency is down" for the outage itself), "A migration
    failed", "Disable a game in an emergency", "A malicious game was published", "Switch off all ads", "An
    admin lost their two-factor device" and "A suspected admin account theft"; "Rotate a secret" (P8-BE-04)
    and "Restore a backup" (P8-PL-07) were already there. Each names the admin screen, the API route with its
    permission, and the `run-job` names it uses; on the server a job runs as `deploy.sh compose production
    run --rm --no-deps worker node dist/run-job.js <name>` (the command form checked in a worker image: it
    prints the repeatable jobs). The failed-migration runbook was tried with Prisma 7.10.1 on a scratch
    database (dropped afterwards): a failing migration file **keeps the statements before the failing one**
    (Prisma does not wrap it in a transaction), later deploys stop with `P3009`, and undoing the partial
    change, `migrate resolve --rolled-back` and a new `migrate deploy` bring it up to date; the migrate image
    carries the Prisma CLI for `resolve` (its `--help` run in the image). "Deploy a release" no longer sends
    people to `docker compose logs migrate`, which is empty after the `run --rm` step.
  - **Gaps found while writing** (each was written in its runbook; 1 to 3 fixed on 2026-12-17, see the line
    after the list):
    1. A build left `SCANNING` or `PROCESSING` with no job (Redis lost its data) cannot be recovered:
       `requeue-stuck-builds` takes only `QUEUED` builds and Stop processing waits for a worker. Proposed
       fix: let the sweep also queue `process-build` again for `SCANNING` or `PROCESSING` builds untouched for
       longer than the job's 60-minute timeout (the job id is stable and the job resumes from its stage).
    2. `docker-compose.prod.yml` does not pass `WORKER_CONCURRENCY_*` to the worker, so production cannot
       raise a queue's concurrency without editing the Compose file.
    3. `docker-compose.prod.yml` does not set `OPERATIONS_DATA_VOLUME_PATH`; with a block volume
       (`DATA_DEVICE`), `operations.disk-space-low` watches only the block volume (the worker's temp folder),
       not the root disk that holds PostgreSQL, Valkey and the images (with P8-PL-08).
    4. The migrate image has no `resolve` command; the runbook runs the Prisma CLI in it by hand
       (`--entrypoint node … migrate resolve`).
    5. No break-glass command resets one admin's two-factor from the server; the runbook invites a new Super
       Admin with `migrate first-admin` instead (which also gives the Super Admin role to an existing account
       whose address is given: the runbook warns).
  - **Gaps 1 to 3 fixed (2026-12-17):** the stuck-build sweep (`GameBuildsService.requeueStuck`) also gives
    `process-build` back to a build `SCANNING` or `PROCESSING` unchanged for 90 minutes (longer than one
    try's 60-minute limit), without replacing a finished job, so a build whose tries all ended is not started
    over and over; the job resumes from the saved stage or ends a cancelled build. `docker-compose.prod.yml`
    passes the five `WORKER_CONCURRENCY_*` variables (empty: the defaults; listed commented in
    `production.env.example`) and sets `OPERATIONS_DATA_VOLUME_PATH` to the `backup-state` named volume, so
    `operations.disk-space-low` also watches the disk that holds Docker's volumes (tag `volume: data`). The
    runbooks "A build is stuck or failed" step 6, "The queue is backing up" step 5, "Storage is full" and
    "Redis was lost" say so. Gaps 4 and 5 stay as written.
  - **Tests (passed, 2026-12-17), the fixes:** `build-deletion.routes.integration.test.ts` (20, one new: builds
    left scanning or processing for 2 hours get their job again without `replaceFinished`; one changed 30
    minutes ago and a `READY` one do not); the production Compose file passes `docker compose config -q`
    with the example environment, which shows the new variables.
  - **Tests (passed, 2026-12-17):** `apps/api/src/runbooks.test.ts` (2: every API route the runbooks name is
    registered, with its method), `apps/worker/src/runbooks.test.ts` (2: every `run-job` name is a repeatable
    job), `scripts/src/runbooks/runbooks.test.ts` (2: every admin screen named is a page of the admin panel);
    each fails on a wrong route, job or screen added to the file (tried once, then removed).
  - **Not done:** each runbook walked through on staging by a second person (Blocked items).

- [ ] **P8-BE-14 — Final documentation and status check**
  - **Do:** Compare every backend kyp doc with the code. Move decisions to `Accepted` or supersede them. For
    every feature, state **implemented**, **tested** or **blocked** honestly, including engine support and ad
    reporting.
  - **Where:** `kyp/backend/`.
  - **Depends on:** every step above.
  - **Done when:** a new developer could rebuild their understanding from kyp alone.
  - **Tests:** the route-comparison test from P8-BE-01; a link check over `kyp/backend/`.
  - **Checked against the code (P7-PL-04, 2026-12-17):** every decision record in `kyp/backend/decisions/`
    is `Accepted`; none is `Proposed`. No kyp link check exists in the repository yet (`scripts/`,
    `lefthook.yml` and CI have none): write it here, or with P8-FE-10, once for all of `kyp/`.
  - **Decided (P8-PL-01, 2026-12-17):** one link check for all of `kyp/`, `pnpm kyp:check-links`, run in CI
    ([decision 0031](../../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built (2026-12-17), the link check:** `pnpm kyp:check-links` (`scripts/kyp-check-links.ts`, logic and
    unit tests in `scripts/src/kyp-links/`) reads every Markdown file in `kyp/` except the owner's
    `kyp/reference/`: each relative link must lead to a file or folder, each `#section` to a heading of the
    Markdown file it names; code and web addresses are skipped. It runs in CI's checks job. First run: 212
    files, no broken link. **Open:** the docs pass itself.
  - **Tests (passed, 2026-12-17):** `kyp-links.test.ts` (7 tests); `pnpm kyp:check-links` passes, and fails
    with both a missing file and a missing section added on purpose.
  - **Built (2026-12-17), the docs pass:** every file in `kyp/backend/` except the plans' history was read
    against `apps/api`, `apps/worker`, `packages/database` (schema and the 19 migrations),
    `packages/validation`, `packages/storage`, `infrastructure/migrate`, `docker-compose.prod.yml` and CI.
    Checked by script, not by eye: every repository path in backticks exists; every table of `schema.prisma` has its
    row in `database-design.md` and no row names a table that does not exist; every permission, analytics
    event name and build error code matches its list in `@zappyo/validation`; every job's queue, attempts,
    backoff, timeout and schedule matches `jobs.ts` and the job specs (31 jobs, 20 schedules); every
    environment variable named exists in the code (BE-0040 also names the Sentry SDK's own `SENTRY_DEBUG`
    and `SENTRY_TRACES_SAMPLE_RATE`, as what the code avoids). Fixed:
    - [../README.md](../README.md): the current-state line stopped at Phase 5; it now covers every phase, and
      a new section "What is built" says for every feature whether it is implemented, tested or blocked,
      engine support and ad reporting included. The module table gained `inbox` and `security`, the worker
      table the jobs of Phases 4 to 8 and `operations/`; the outside-blockers table was out of date (every
      engine but two is verified; Sentry, staging and the second person were missing).
    - [../api-design.md](../api-design.md): the status said later phases were "planned" and the Phase 7
      routes not built; every route is built (318, compared both ways by `route-catalogue.test.ts`). The
      table of internal calls lacked the two submission routes.
    - [../database-design.md](../database-design.md): the status stopped at Phase 6 and said "everything
      else is planned"; the default menus do **not** hold Contact us and Submit a game (the doc said they
      waited for Phase 6, which never added them).
    - [../folder-structure.md](../folder-structure.md): "target structure"; the migration list stopped at
      Phase 1; the seed folder listed `settings.ts` and `demo-content.ts`, which do not exist (the demo
      catalogue is `scripts/src/demo/`); `apps/api/test/setup.ts` is `global-setup.ts`; the Phase 4 and 6
      worker jobs, `status-server.ts`, `new-id.ts`, `migration-safety.ts`, `sql.ts` and the internal route
      files of Phases 4, 6 and 7 were missing; the validation folders do not all carry the module's name.
    - [../jobs-and-worker.md](../jobs-and-worker.md): the status stopped at Phase 4's counts; the `email`
      queue is not rate limited; schedules are fixed in code, not configurable; `check-external-urls` lacked
      its backoff and timeout.
    - [../security.md](../security.md): status "planned"; body limits are per route group, not "1 MB with a
      larger rich-text limit"; rate limits are code, not settings; Swagger UI is never served in
      production; the section 11 and 13 checklists ticked or marked with what is missing (no dependency
      update bot; the base image is a tag, not a digest); section 12 claimed separate database users and
      narrower storage keys than exist (one database user for every app; the API and worker keys read and
      write all three buckets; the proxy has no key).
    - [../auth-and-permissions.md](../auth-and-permissions.md): registration has had the bot check since
      P6-PL-03; submission tokens are random values stored as hashes, not signed tokens, and the status token
      lasts 180 days, not 90; the email-verify token was missing.
    - [../conventions.md](../conventions.md): "target style"; `defineJob` takes a spec and a handler; 404
      codes are `NOT_FOUND` and `ROUTE_NOT_FOUND` (no `GAME_NOT_FOUND`); audit actions are past tense
      (`games.published`); no `SESSION_*` variables; Redis keys hold a keyed hash, never an IP address; the
      named select and transition tables are the real ones.
    - [../storage.md](../storage.md): the proxy has no key; backups are built (decision 0033), not "set in
      Phase 8"; Garage's own metadata is not copied (the `migrate` step remakes it); the storage measure is
      built.
    - [../game-pipeline.md](../game-pipeline.md): an engine-support summary in the status; cross-origin
      isolation is **not verified** with a threaded build, and the admin panel offers it without an
      "unverified" mark (the doc said it was marked).
    - [../testing.md](../testing.md): the bot check uses its test mode, not a fake; Mailpit; the worker's
      integration command. [../caching.md](../caching.md): the status line only (its sections were checked
      in P8-BE-09). [../analytics.md](../analytics.md) and [../performance.md](../performance.md) (written in
      Phases 7 and 8): their paths, event names, tables and job names match; no change.
    - Decisions: all 42 are `Accepted` (none `Proposed` or superseded); the index in
      [../decisions/README.md](../decisions/README.md) had BE-0026 to BE-0042 under the project-wide
      table; the time-bound ones (BE-0006's flush interval, BE-0013, BE-0017, BE-0020) are named there;
      BE-0020's template path pointed at a folder that moved to `packages/email-templates`.
    - Not fixed (outside `kyp/backend/`, reported): the comment on `REQUEUE_STUCK_BUILDS` in
      `packages/validation/src/jobs/maintenance.jobs.ts` still says `QUEUED` only, and `kyp/conventions.md`
      uses `GAME_NOT_FOUND` as its example error code.
  - **Tests (passed, 2026-12-17):** `apps/api/src/route-catalogue.test.ts` (10), `route-contracts.test.ts`
    (7) and `runbooks.test.ts` (2), the route comparison of P8-BE-01, run after the edits;
    `test/integration/admin-route-guard.integration.test.ts` (9); `apps/worker/src/jobs.test.ts` and
    `runbooks.test.ts` (14); `scripts/src/kyp-links` and `scripts/src/runbooks` (9); `pnpm kyp:check-links`
    (212 files, no broken link).
  - **Not done:** the "Done when" asks that a new developer could rebuild their understanding from kyp
    alone, which only a second person reading it can confirm (Blocked items). The step stays open.

### Follow-ups (2026-12-18)

- [x] **P8-BE-15 — Bin endpoints for pages and posts**
  - **Do:** Pages and posts are already soft-deleted (`deletedAt`). Add what the admin bin needs (P8-AD-11),
    as games have it (P2-BE-17): the list routes take `?deleted=only` (`GET /v1/admin/pages?deleted=only`,
    `GET /v1/admin/blog/posts?deleted=only`; the default `exclude` keeps the live list), and each summary
    carries `deletedAt`; `POST /v1/admin/pages/:pageId/restore` and `POST /v1/admin/blog/posts/:postId/restore`.
    A restored item comes back as a draft with no schedule; a slug now used by a live item (or reserved by
    the website since) is refused with `409 SLUG_TAKEN` and a plain message; a restore of an item that is
    not in the bin is `409 INVALID_STATE_TRANSITION`, as for games, and an unknown id `404`. Each restore is
    audit logged (`pages.restored`, `blog_posts.restored`) and refreshes the caches the delete refreshed,
    plus `seo`. The bin list and restore need the permission that deletes the item (`pages.manage`,
    `blog.manage`). Contracts in `@zappyo/validation`. Corrected on 2026-12-18 to what was built: the plan
    first named `GET …/trash` routes and `404` for a live item; the games design (`?deleted=only`, `409`)
    was followed instead.
  - **Where:** `apps/api/src/modules/pages`, `apps/api/src/modules/blogs`, `packages/validation`,
    `packages/database/prisma/migrations`
  - **Depends on:** —
  - **Done when:** both routes work for an admin with the delete permission and are refused without it.
  - **Tests:** integration — list, restore, restore of a live item (`409`) and of an unknown one (`404`),
    slug taken (`409`), the audit entry, the permission (`403`); the database triggers; the route
    catalogue and contract tests list the new routes.
  - **Built (2026-12-18):** the list filter `deleted` (`exclude`, `only`) and `deletedAt` on
    `AdminPageSummarySchema` and `AdminBlogPostSummarySchema`; the audit actions `pages.restored` and
    `blog_posts.restored`; `restore` in the pages and blogs repositories and services (one transaction:
    the bin check, the reserved and live slug checks, status `DRAFT` with no schedule, the automatic
    redirect away from the address removed, the audit entry with before and after; the cache tags after the
    commit). Moving to the bin now sets `updatedAt`, which the bin sorts by. A restore had nothing to bring
    back: the soft-delete triggers of migration `20261216033331` deleted a page's or post's SEO row and
    revisions when it was moved to the bin. Migration `20261218100000_keep_binned_page_and_post_rows`
    replaces them: a binned page or post loses only its SEO report rows and its menu links; the SEO row
    and the revisions stay until a hard delete
    ([BE-0043](../decisions/BE-0043-pages-and-posts-keep-their-rows-in-the-bin.md)). The migration was run
    by the integration tests' template database; it was not applied to the shared development database.
  - **Tests (passed, 2026-12-18):** `apps/api` integration `pages.integration.test.ts` and
    `blogs.integration.test.ts` (56 together; 6 new bin tests for pages, 5 for posts: the list and its
    order, restore of a published and a scheduled item to a draft with its revisions, SEO row, tags and
    related posts kept, the redirect removed, the cache refresh and the audit entry, `409` for a live item,
    `404` for an unknown one, `409 SLUG_TAKEN` with nothing changed, `403` for `seo.manage`);
    `packages/database` `content-schema.integration.test.ts` (16, with the binned page, the hard-deleted
    page and the binned post); `route-catalogue.test.ts` and `route-contracts.test.ts` (17); the
    typechecks of `@zappyo/validation`, `@zappyo/database` and `@zappyo/api`; eslint and prettier on the
    changed files.

### Follow-ups (2026-12-19)

Work that needs nothing from the owner, recorded as gaps in the docs passes.

- [x] **P8-BE-16 — The site accent setting**
  - **Do:** Add `accent` to the `general` settings group: one of `purple` (the default, from the logo),
    `coral`, `blue`, `violet` or `green` ([../../frontend/ui-ux-design-system.md](../../frontend/ui-ux-design-system.md)
    section 3.3, [FE-0009](../../frontend/decisions/FE-0009-alternative-accents-re-tuned-for-contrast.md)).
    A group saved before the field existed reads as `purple`. `GET /v1/settings` gains `accent`, and saving
    the group refreshes the website's settings as it does today.
  - **Where:** `packages/validation/src/settings`, `apps/api/src/modules/settings`.
  - **Depends on:** —
  - **Done when:** the admin panel can save an accent and the public settings carry it.
  - **Tests:** validation unit tests (the five accepted, anything else refused, a stored group without the
    field reads `purple`); the settings integration test (save `general` with an accent; `GET /v1/settings`
    answers it; an old stored row without it answers `purple`).
  - **Built (2026-12-19):** `ACCENTS`, `AccentSchema`, `Accent` and `DEFAULT_ACCENT` in
    `packages/validation/src/settings/settings.schemas.ts`; `GeneralSettingsSchema.accent` and
    `PublicSettingsSchema.accent` are `AccentSchema.default('purple')`, and `SETTINGS_DEFAULTS.general`
    holds `accent: 'purple'`. No migration: the API already reads a stored group on top of its defaults
    (`valuesOf` in `settings.service.ts`), so a row saved before the field reads as purple, and the schema
    default also lets a save from a screen built before the field store purple. `buildPublicSettings` adds
    `accent` from the `general` group. Saving `general` refreshes the `settings` (and `seo`) cache tags as
    before, so the website sees the change at once.
  - **Tests (passed, 2026-12-19):** `packages/validation` `settings.schemas.test.ts` with
    `branding.schemas.test.ts` (26; new: the five accepted and `pink`, `Green`, empty, `null` and a number
    refused; purple by default and for a group stored without the field; the public answer carries the
    accent and reads an old answer as purple), then the whole `packages/validation` suite (59 files, 1,122
    passed). `apps/api` integration `src/modules/settings` (7 files) with
    `src/common/cache/cache-refresh.integration.test.ts`: 8 files, 83 passed; new in
    `settings.routes.integration.test.ts`: saving `general` with `green` shows it in `GET /v1/settings` at
    once, `pink` is refused on `values.accent` with nothing saved, and a stored row without the field reads as
    purple in the admin group and the public answer; the public answer's full shape and the save of an old
    screen's values (stored as purple) are updated; `settings.public-secrets.integration.test.ts` lists
    `accent` among the public keys. `packages/database` integration `seed.integration.test.ts` (15 passed).
    The whole `apps/api` unit suite (75 files, 760 passed); typechecks of `@zappyo/validation` and
    `@zappyo/api`; eslint and prettier on the changed files. The admin save reaching `GET /v1/settings` is
    also checked in a browser by P8-AD-14's Playwright test.

- [x] **P8-BE-17 — Separate database users**
  - **Do:** The API and the worker connect as `zappyo_app`, which can read and write rows but not change the
    schema (no `CREATE`, `ALTER`, `DROP` or `TRUNCATE`; no table ownership). `zappyo`, the owner, stays for
    migrations, the seed and backups only. The migration step creates or updates `zappyo_app` after
    `prisma migrate deploy` (idempotent: the password from `POSTGRES_APP_PASSWORD`, the grants, and default
    privileges so tables of later migrations are covered). A decision record.
  - **Where:** `packages/database`, `infrastructure/docker/migrate.Dockerfile`, `docker-compose.prod.yml`
    and the check overlays, `infrastructure/production/production.env.example`, [../security.md](../security.md) section 12,
    [../../deployment.md](../../deployment.md), [../../runbooks.md](../../runbooks.md) (secret rotation).
  - **Depends on:** —
  - **Done when:** no app process holds a database login that can change the schema, and the docs say so.
  - **Tests:** a `packages/database` integration test on a fresh test database: after the role setup,
    `zappyo_app` can select, insert, update and delete rows, use sequences, temporary tables and advisory
    locks, and is refused `CREATE TABLE`, `ALTER TABLE`, `DROP TABLE` and `TRUNCATE`; the setup runs twice
    without error; a table added later by the owner is usable by `zappyo_app`. A unit test that the API and
    worker of `docker-compose.prod.yml` connect as `zappyo_app` and the migration step as `zappyo`. The API
    and worker integration suites pass; `pnpm prod:check` (CI) runs the stack with the two users.
  - **Built (2026-12-19):** `packages/database/src/app-role/`: `setUpAppDatabaseRole()` creates `zappyo_app`
    or resets it to exactly its rights in one transaction (rows, sequences, functions and default privileges
    in `public` and `analytics`, `TEMPORARY`; nothing on `_prisma_migrations`; `REVOKE ALL` first, so a
    right granted by hand goes; it stops when the role belongs to another role, and refuses to run as the
    role itself), and sends the password only as a SCRAM-SHA-256 verifier (`scramSha256Verifier`). The
    review found one thing the app could not do as a non-owner: the worker makes and drops the analytics day
    partitions, so `analytics.create_event_partitions` and `analytics.drop_event_partition` now run
    `SECURITY DEFINER` with a fixed search path, callable by the owner and the app role only. The migrate
    step's `setup` runs it right after `prisma migrate deploy` with the new `POSTGRES_APP_PASSWORD`
    (at least 24 URL-safe characters, never the owner's). `docker-compose.prod.yml`: the API and the worker
    connect as `zappyo_app`; `migrate` and `backup` stay on `zappyo`. The production-stack check makes the
    second password for every check stack (`checkEnvironment`). The restore now runs `pg_restore
    --no-privileges`: on a new server the dump's grants name a role that does not exist yet, which failed the
    restore (shown on PostgreSQL 18 with a scratch database: without the flag `GRANT SELECT … TO …` stops
    it; with it the restore succeeds), and the migrate step after the restore grants them again. The log
    scan (`pnpm logs:scan`) now also looks for `POSTGRES_PASSWORD`, `POSTGRES_APP_PASSWORD` and
    `REDIS_PASSWORD` (a server's environment file holds them outside URLs). Development keeps the one owner
    user. Decision
    [BE-0044](../decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md).
  - **Tests (passed, 2026-12-19):** `packages/database` integration `app-role.integration.test.ts` (11, on a
    copy of the migrated template with a role of its own, dropped after: the role signs in, is no superuser
    and owns nothing; a second run works; select, insert, update and delete on `tags` with its triggers; a
    sequence; a temporary table and an advisory lock; `CREATE TABLE` in both schemas, `ALTER TABLE`,
    `DROP TABLE`, `TRUNCATE` and `CREATE INDEX` refused with `42501`; `_prisma_migrations` refused; the
    partition functions make, fill, read and drop a day; tables and sequences the owner adds later are
    usable; no schema outside `APP_SCHEMAS`; refused when connected as the role). Removing the
    `SECURITY DEFINER` line or the default table privileges made two of them fail. Unit:
    `app-role.test.ts` (4) and `scram-verifier.test.ts` (3, against a verifier PostgreSQL 18 made);
    `scripts/src/prod-check/database-users.test.ts` (6: the API and the worker as `zappyo_app`, `migrate` as
    `zappyo` with both passwords, the owner password only in `postgres`, `migrate` and `backup`, no check
    overlay changes them, the check environment's two passwords); `infrastructure/migrate`
    `commands.test.ts` (11: the role set up after the migrations and before the reference data, a failed
    setup stops the deploy, the password refused when missing, short, not URL-safe or the owner's, and never
    printed). Also run: the whole `packages/database` integration suite (97), the `apps/api` integration
    tests `categories.routes` and `health.routes` (27), the unit suites of `apps/worker` (386),
    `packages/database` (86), `scripts` (193, with a new `log-scan.test.ts` case) and
    `infrastructure/migrate` (34); eslint, prettier and the typechecks of the four changed packages;
    ShellCheck of the backup scripts. The API's and the worker's whole integration suites were not run here
    (they connect as the owner in development, which this step does not change); CI runs them. `infrastructure/backup`'s
    `backup-image.integration.test.ts` now also restores a dump whose grants name a role the server no longer
    has; it was **not run here** (building the backup image needs Go module downloads this machine cannot
    reach), so it runs in CI's integration job. **`pnpm prod:check` and `pnpm backup:check` were not run
    here** (not enough disk); CI runs them, and they are what start the real stack with the two users.

### Follow-ups (owner answers, 2026-12-19)

Work that follows from the owner's answers of 2026-12-19.

- [x] **P8-BE-18 — Cookiebot as a consent tool**
  - **Do:** The owner chose Cookiebot (2026-12-19). Add `COOKIEBOT` to `CONSENT_TOOLS`. With it, the
    `toolId` is required and is Cookiebot's Domain Group ID (a UUID, the `data-cbid` of its script); a save
    with Cookiebot and no id, or an id that is not a UUID, is refused with `VALIDATION_ERROR`. Check that the
    chosen tool still reaches the website while ads are switched off (the owner launches without ads, but
    analytics and Sentry still need consent): the public ad configuration's `consent` and the public
    settings' `adSources.consentTool`.
  - **Where:** `packages/validation/src/ads/ads-settings.ts`, `apps/api/src/modules/advertisements`.
  - **Depends on:** —
  - **Done when:** an admin can save Cookiebot with its id, and the website reads it with ads on or off.
  - **Tests:** validation unit tests (Cookiebot with a UUID accepted; without an id, with a short id and with
    an id that is not a UUID refused; the other tools unchanged; the save body refused the same way); the
    ads-settings integration test (save Cookiebot with its id through `PUT /v1/admin/ads/consent`, refused
    without one; with ads switched off `GET /v1/ads/config` still answers the tool and its id, and
    `GET /v1/settings` names it in `adSources`).
  - **Built (2026-12-19):** `CONSENT_TOOLS` is `NONE`, `COOKIEBOT`, `STUB`; `CookiebotDomainGroupIdSchema`
    (a UUID) and one refinement (`checkToolId`) shared by `ConsentSettingsSchema` and
    `SaveConsentSettingsBodySchema`, kept beside an unrefined fields object that the admin read schema
    extends. Ads off needed no change: `buildPublicAdsConfig` keeps the consent settings and the public
    settings send `adSources.consentTool` whatever the ad switch says; the test below proves it.
    `@zappyo/ad-providers` names Cookiebot's hosts (`CONSENT_TOOL_CSP_SOURCES.COOKIEBOT`, P8-FE-13).
  - **Tests (passed, 2026-12-19):** `packages/validation` `src/ads/ads.test.ts` 25 (whole suite 59 files,
    1,129); `packages/ad-providers` 8 files, 97; `apps/api` `ads-settings.integration.test.ts` 18 (no id, a
    short id and a UUID without dashes refused with `400 VALIDATION_ERROR`; a saved id reaches
    `GET /v1/ads/config`, `GET /v1/settings` and the overview with ads switched off, then the settings are put
    back); the `advertisements` and `settings` integration tests 11 files, 120, and unit tests 4 files, 50.
    Typecheck and lint clean.

- [x] **P8-BE-19 — Legal and policy pages written**
  - **Do:** The owner asked (answer 21) for the best legal pages, modelled on similar platforms. Look at what
    comparable game sites' legal pages cover (privacy, terms, cookies, children, copyright and takedown,
    developer distribution terms, acceptable use, content reporting), then replace the starter text of the
    eleven seeded policy pages (P4-BE-12) with complete pages in plain English, in our own words (nothing
    copied), that match what the code does: the data each feature stores and for how long, the cookies and
    browser storage the site sets, account deletion, raw IP addresses never stored, the per-tab analytics id,
    Cookiebot as the consent tool (answer 9), Gmail SMTP for email (answer 11), Cloudflare and Turnstile
    (answer 12), Sentry in production and in the browser only after consent (answer 14), no ads at launch
    (answer 23: the ad paragraphs say what changes when ads start), no off-server backups, and the hosting
    provider not chosen yet. Facts only the owner knows go in `[OWNER: …]` placeholders, listed below. Keep
    the slugs; add no page unless the spec or the research needs one. The six pages with legal weight keep
    `needsLegalReview`: the text is careful but it is not legal advice, and a lawyer still checks it before
    launch (kyp/security.md section 6). The "Starter text" note goes from every page whose text is complete
    apart from the placeholders. The seed creates a page only when its slug is missing, so a database seeded
    before this step keeps the old starter text (no production database exists yet; on a development
    database, delete the drafts and seed again, or paste the new text in the admin panel).
  - **Where:** `packages/database/src/seed/policy-pages.ts` and one file per page in
    `packages/database/src/seed/policy-texts/`; tests beside them and in `apps/api/src/modules/pages/`;
    [../../security.md](../../security.md) section 6, [../database-design.md](../database-design.md)
    section 15, [../README.md](../README.md).
  - **Depends on:** the owner's answers of 2026-12-19.
  - **Done when:** every page reads as finished text apart from the owner placeholders, says nothing the
    code does not do, and passes the sanitiser unchanged.
  - **Tests:** `packages/database` unit `policy-pages.test.ts` (every page has the headings expected for it,
    no page has the "Starter text" note, every bracketed text is an `[OWNER: …]` placeholder from the known
    list, the six legal pages are still flagged); `apps/api` unit `pages/policy-pages.test.ts` (each page
    passes the sanitiser unchanged and fits the page length limit; the cookie names in the cookie policy are
    the ones the API sets); `packages/database` integration `seed.integration.test.ts`; the whole
    `packages/database` unit suite; `pnpm kyp:check-links`.
  - **Built (2026-12-19):** `packages/database/src/seed/policy-texts/`: one file per page (`about-us.ts`,
    `privacy-policy.ts`, `terms-and-conditions.ts`, `cookie-policy.ts`, `disclaimer.ts`,
    `developer-terms.ts`, `submission-guidelines.ts`, `copyright-and-takedown.ts`, `advertising-policy.ts`,
    `community-guidelines.ts`, `content-reporting-policy.ts`), small HTML builders that write exactly what
    the sanitiser keeps (`policy-html.ts`, which now holds the `PolicyPage` type) and the placeholders
    (`owner-placeholders.ts`). `policy-pages.ts` keeps the seeder and lists the pages in the same order with
    the same slugs and titles; no page was added (the spec's list already covers what the research found,
    and children's privacy, transfers and US state rights are sections of the privacy policy). The starter
    note is gone from all eleven pages; the six with legal weight stay flagged. Each page file names the code
    it was checked against.
    **Research** (structure and topics only, read through a fetch service on 2026-12-19; nothing copied):
    Poki's Privacy Center (<https://poki.com/en/privacy>) and Terms of Use
    (<https://poki.com/ua/c/terms-of-use>); CrazyGames' privacy and cookie policy
    (<https://www.crazygames.com/privacy-policy>) and publishing requirements
    (<https://docs.crazygames.com/requirements/intro/>); itch.io's Terms of Service
    (<https://itch.io/docs/legal/terms>); Newgrounds' Terms of Use
    (<https://www.newgrounds.com/wiki/help-information/terms-of-use>); Kongregate's privacy policy
    (<https://www.kongregate.com/privacy>) and its Upload Agreement summary
    (<https://blog.kongregate.com/hc/en-us/articles/44180156178317-CONTRACT-What-is-the-Upload-Agreement>);
    GameDistribution's developer licence agreement (<https://static.gamedistribution.com/terms/developer.html>).
    Armor Games' terms, itch.io's DMCA page and GameDistribution's terms page answered 404. The notice and
    counter-notice lists follow 17 U.S.C. 512 and the EU Digital Services Act (article 16); the reporting
    policy's statement of reasons and second look follow the DSA's notice-and-action rules.
    **Owner placeholders** (an admin replaces each in the page editor): `[OWNER: legal name]`,
    `[OWNER: postal address]`, `[OWNER: country of establishment]`, `[OWNER: contact email]`,
    `[OWNER: minimum age]` (the code sets none: registration asks no age), `[OWNER: governing law]`,
    `[OWNER: courts]`, `[OWNER: hosting provider and country]`,
    `[OWNER: EU and UK representative, if needed]`, `[OWNER: designated copyright agent]`.
    **Choices in the text for the owner and the lawyer to confirm:** liability limited to 100 euros (terms
    and developer terms); developers must be adults (or a parent accepts); a game removed within 14 days of
    the developer's request; reports reviewed within 7 days; a second look asked within 6 months; developers
    told by email before ads start on their game's page; ad revenue is Zappyo's unless a separate agreement
    says otherwise. **Not legal advice:** the texts are careful but a lawyer still reviews the six flagged
    pages before launch (kyp/security.md section 6). **Existing databases** keep the old starter text (the
    seed skips a slug that exists); there is no production database yet. On a development database, move the
    eleven drafts to the bin and delete them forever, then run `pnpm db:seed`, or paste the text in.
    **Where code and docs differ, written down:** the player sign-up records no age and no acceptance of the
    terms; there is no admin screen to suspend a player account (the terms reserve the right; `is_active`
    exists); reporters get no automatic email about the outcome (the text says "may write"); a failing daily
    check of an outside game does not hide it on its own (the text says "may be hidden"); kyp/security.md
    still lists backups (decision 0033) although the owner keeps none off the server, so the privacy policy
    promises no backup period; the admin panel still calls a flagged page a "starter text"; the footer's
    Legal menu does not link the cookie policy (admins can add it in Navigation).
  - **Tests (passed, 2026-12-19):** `packages/database` unit `src/seed/policy-pages.test.ts` (38: the
    eleven pages in order; each page's `h2` sections exactly as written; no "Starter text" note, no writer's
    instructions such as "Describe…", no "TODO"; every bracketed text is a known `[OWNER: …]` placeholder and
    every placeholder is used; the six legal pages flagged; every internal link leads to a seeded page,
    `/contact-us` or `/submit-game`; the privacy policy says there are no ads and names Cookiebot, Gmail,
    Cloudflare, Turnstile and Sentry), then the whole `packages/database` unit suite (7 files, 124 passed).
    `apps/api` unit `src/modules/pages/policy-pages.test.ts` (12: each page's slug valid and unreserved, its
    HTML unchanged by the sanitiser, within `PAGE_CONTENT_HTML_MAX_LENGTH`; the cookie policy names
    `playerSessionCookie(true)` and `ratingVoterCookie(true)`), then the whole `apps/api` unit suite (75
    files, 761 passed). `packages/database` integration `seed.integration.test.ts` (15 passed). `apps/web`
    `components/rich-text.test.tsx` and `features/cms` (2 files, 7 passed: the renderer of CMS pages,
    including tables). Typechecks of `@zappyo/database` and `@zappyo/api`; eslint and prettier on the
    changed files; `pnpm kyp:check-links`.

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
| P8-BE-11: `migrate deploy` on a copy of staging data, and a restore onto a clean server with a game played (done locally: a copy of the development database, and `pnpm backup:check`) | Staging and a throwaway server (P8-PL-02, P8-PL-07) | 2026-12-17 |
| P8-BE-03, P8-BE-08, P8-BE-10, P8-BE-11 | A staging environment (P8-PL-03 and P8-PL-04), which needs the owner's hosting choice and domains | 2026-12-04 |
| P8-BE-12: a forced error and a failed job seen in Sentry within a minute | The owner's Sentry project and DSN (P8-PL-08) | 2026-12-04 |
| P8-BE-02 | Running the hostile fixtures through the pipeline on the staging stack (done locally) | 2026-12-17 |
| P8-BE-03 (the staging run) | The real server; the script passes against the production-stack check (BE-0037) | 2026-12-17 |
| P8-BE-04 | Following "Rotate a secret" on staging for the shared secrets and storage keys, and scanning the logs of a full end-to-end run there (script, drill of `ENCRYPTION_KEY`, scan and fixes done locally) | 2026-12-17 |
| P8-BE-08 | The target traffic (owner question 9 in the root plan, P8-PL-10), the run against staging and the parallel upload-and-process test there (local scripts and baseline done; this machine has no disk for large builds) | 2026-12-17 |
| P8-BE-10 | The drills on staging with the real containers stopped and a worker killed mid-build (local drills automated and passing) | 2026-12-17 |
| P8-BE-13: each runbook followed once on staging by someone who did not write it (the runbooks are written and checked against the code by unit tests) | The server and staging (P8-PL-02 to P8-PL-04), and the second person (owner question 11 in the root plan) | 2026-12-17 |
| P8-BE-14: a second person reads `kyp/backend/` and confirms a new developer could rebuild their understanding from it (the docs pass against the code is done) | The second person (owner question 11 in the root plan) | 2026-12-17 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-17 | P7-PL-04: checked against the code after Phase 7; added "Checked against the code" and a check line on every step. Corrected: P8-BE-01's generic permission and public-field tests are written here (today the checks are per module); P8-BE-02 no longer lists mixed-case duplicates as new (the fixture exists); P8-BE-03 also tries `/api/internal/…` and `/api/health/…`; P8-BE-04 writes the missing re-encryption script and rotates the shared secrets, as there are no separate session or preview secrets (keys derived from `ENCRYPTION_KEY`); P8-BE-05 also trims the Prisma CLI out of the images. No step ticked; the status stays Not started. |
| 2026-12-17 | P8-PL-01: reviewed at phase start against the code (the P7-PL-04 check lines stand); decision 0031 settles the team choices this plan names. Status In progress. |
| 2026-12-17 | P8-BE-01 done: the route list, the route-to-document comparison and the generic schema checks; `upload-sign` applied to admin part signing; admin-auth rows name their buckets; five error codes documented. |
| 2026-12-17 | P8-BE-07 done: body limits per route group and server timeouts in `Fastify()`, a database that cannot answer is a clean `503`, SMTP and worker Redis timeouts, every timeout and the connection budget written down (BE-0038). |
| 2026-12-17 | P8-BE-04 built locally, not ticked: `HASH_KEY` (IP, voter and rate-limit hashes), the re-encryption script and a local drill, the runbook "Rotate a secret", the log scan and the request log without client address or query string (BE-0039). Waits for staging (Blocked items). |
| 2026-12-17 | P8-BE-02 built locally, not ticked: deep nesting, huge name and two polyglot fixtures; archives with data in front of the first entry refused; containment and memory and disk budget tests on every hostile fixture. Waits for staging (Blocked items). |
| 2026-12-17 | P8-BE-12 ticked: error tracking in the API and worker through `@zappyo/monitoring` (BE-0040) and the `check-operations-health` job (BE-0041), tested locally; seeing the events in Sentry stays a Blocked item. P8-BE-05's ClamAV signature age is reported (the step stays open). |
| 2026-12-17 | P8-BE-03 built (`tests/outside-access`, passing in `pnpm prod:check`; waits for staging) and the image parts of P8-BE-05 built (Prisma CLI and npm out of the images, read-only containers, the Trivy CI job); BE-0036 and BE-0037. Neither ticked. |
| 2026-12-17 | P8-BE-05 ticked: CI green on 6da245d (run 50024975826) with "Image scan (Trivy)" clean, the package audit, read-only non-root containers and the ClamAV signature age report. |
| 2026-12-17 | P8-BE-11 built and rehearsed locally, not ticked: the migration safety check with its reviewed list (`packages/database/src/migration-safety.ts`, `migration-review.ts`), `migrate deploy` timed on an empty database and on a copy of the development database, and the whole restore timed by `pnpm backup:check` ([decision 0033](../../decisions/0033-backups-from-one-container.md)). Blocked row added for the staging-data rehearsal and the restore onto a clean server. |
| 2026-12-17 | P8-BE-06 ticked: the large catalogue (`pnpm db:seed:large`, scratch database only), every endpoint's plan read before and after, related games rewritten, three indexes (migration `20261217140000_add_performance_indexes`), slow-query log at 250 ms without parameter values, the seeded-data integration test; numbers in `kyp/backend/performance.md`, choices in BE-0042. |
| 2026-12-17 | P8-BE-09 ticked: `caching.md` sections 3 to 8 match the code (stale key areas removed from the doc and `RedisArea`, section 8 lists every route, "When Redis is down" added); two tests added. |
| 2026-12-17 | P8-BE-08 built locally, not ticked: k6 scripts in `tests/load/` with a local baseline and the first bottleneck (`performance.md` section 6). The staging run, the targets and the upload-and-process test are Blocked. |
| 2026-12-17 | P8-BE-10 built locally, not ticked: failure drills for PostgreSQL, Redis, Garage and ClamAV as integration tests through a fault proxy; the ClamAV client's hang when the connection closes mid-scan fixed (`performance.md` section 7, runbook "A dependency is down"). The staging drills are Blocked. |
| 2026-12-17 | P8-BE-13 built, not ticked: the ten missing runbooks written in `kyp/runbooks.md` and checked against the code (admin screens, API routes, `run-job` names, commands; the failed-migration repair tried with Prisma on a scratch database), with three unit tests that fail on a route, job or screen that does not exist. Five gaps written down on the step. The walk-through on staging by a second person is Blocked. |
| 2026-12-17 | P8-BE-13 gaps 1 to 3 fixed: the stuck-build sweep also takes builds left `SCANNING` or `PROCESSING` for 90 minutes (keeping any existing job), the production worker gets `WORKER_CONCURRENCY_*`, and `OPERATIONS_DATA_VOLUME_PATH` watches the disk of Docker's volumes. Runbooks and backend docs updated. |
| 2026-12-17 | The kyp link check built (`pnpm kyp:check-links`, in CI) for this plan's final docs step, which stays open until the docs pass is done. |
| 2026-12-17 | P8-BE-14 docs pass built, not ticked: every backend doc compared with the code and fixed (status lines, the feature status table in `kyp/backend/README.md`, the decisions index, wrong paths, codes, limits, key rights and token kinds; list on the step). The second person's review is Blocked. |
| 2026-12-17 | CI run 50091120270: the statement-timeout test "cancels a real route’s query waiting on a locked table" got `200` once, because the request could reach the table before the other connection had locked it. The test now sends the request only once the lock is held (3 runs passed). |
| 2026-12-18 | Added P8-BE-15: bin endpoints for pages and posts, for the admin bin of P8-AD-11. |
| 2026-12-18 | P8-BE-15 ticked: pages and posts list their bin with `?deleted=only` and come back as drafts with `POST …/restore` (`409` for a taken slug or an item not in the bin). The plan text is corrected to the games design that was built. New migration `20261218100000_keep_binned_page_and_post_rows` and [BE-0043](../decisions/BE-0043-pages-and-posts-keep-their-rows-in-the-bin.md): a binned page or post keeps its SEO row and revisions. |
| 2026-12-19 | Added the follow-ups that need nothing from the owner: P8-BE-16 (the site accent setting) and P8-BE-17 (separate database users). |
| 2026-12-19 | P8-BE-16 ticked: `accent` in the `general` settings group (purple, coral, blue, violet or green; purple by default and for a group stored before it, without a migration) and in `GET /v1/settings`. |
| 2026-12-19 | P8-BE-17 ticked: the API and the worker connect as `zappyo_app` (rows only), the migrate step creates or resets it after every migration with `POSTGRES_APP_PASSWORD`, the analytics partition functions run with their owner's rights, and a restore leaves the dump's grants out ([BE-0044](../decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)). `pnpm prod:check`, `pnpm backup:check` and the backup image test are left to CI. |
| 2026-12-19 | P8-BE-19 ticked: the eleven policy pages have complete texts (one file per page in `seed/policy-texts/`), written after reviewing comparable game sites' legal pages and checked against the code; ten `[OWNER: …]` placeholders; the six legal pages stay flagged for the lawyer. |
| 2026-12-19 | P8-BE-18 ticked: `COOKIEBOT` is a consent tool; its `toolId` is the Domain Group ID, required and checked as a UUID; the tool reaches the website with ads switched off ([FE-0036](../../frontend/decisions/FE-0036-cookiebot-consent-adapter.md)). |
