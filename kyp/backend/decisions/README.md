# Backend Decisions

Decisions that affect only the backend (`apps/api`, `apps/worker`, `packages/database`,
`packages/validation`, `packages/storage`).

- The rules for when and how to write a decision, the status values and the **template** are in
  [../../decisions/README.md](../../decisions/README.md). Use that template exactly.
- File name: `BE-NNNN-short-title.md`. Numbers go up by one and are never reused.
- A decision that affects more than the backend belongs in the root `decisions/` folder instead.

## Index

| # | Decision | Status |
|---|---|---|
| [BE-0001](./BE-0001-route-service-repository-layers.md) | Every module has three layers: route → service → repository | Accepted |
| [BE-0002](./BE-0002-separate-admin-and-player-accounts.md) | Admin accounts and player accounts are separate tables, sessions and cookies | Accepted |
| [BE-0003](./BE-0003-sessions-in-postgres-with-redis-cache.md) | Sessions are stored in PostgreSQL and cached in Redis | Accepted |
| [BE-0004](./BE-0004-staged-resumable-build-processing.md) | Build processing is one staged, resumable BullMQ job | Accepted |
| [BE-0005](./BE-0005-atomic-active-build-pointer.md) | Publishing a version and rolling back are one atomic pointer change | Accepted |
| [BE-0006](./BE-0006-analytics-buffer-and-daily-summaries.md) | Analytics events are buffered, then summarised into daily tables in PostgreSQL | Accepted |
| [BE-0007](./BE-0007-proxy-served-game-files-and-preview-token.md) | The proxy serves game files from storage; previews need a signed token | Accepted |
| [BE-0008](./BE-0008-lowercase-emails-and-prisma-partial-indexes.md) | Emails are stored lowercase; partial unique indexes are declared in the Prisma schema | Accepted |
| [BE-0009](./BE-0009-yauzl-for-reading-game-archives.md) | Game ZIP archives are read with yauzl, names as raw bytes checked by our own rules | Accepted |
| [BE-0010](./BE-0010-worker-starts-scheduled-publish-through-the-api.md) | The worker starts the scheduled publish through `POST /internal/publish-scheduled`; the API does it with the publish button's own functions | Accepted |
| [BE-0011](./BE-0011-minimal-public-game-resource-in-phase-2.md) | A minimal public game resource (`GET /v1/games/{slug}`) comes in Phase 2, with its own select and mapper | Accepted |
| [BE-0012](./BE-0012-delete-forever-queues-the-file-job-first.md) | "Delete forever" queues the file job inside the transaction, then deletes the row; the job waits until the row is gone | Accepted |
| [BE-0013](./BE-0013-public-game-orders-badge-and-new-game-position.md) | Public game lists take named orders (`popular`, `new`, `trending`, `rated`), follow the manual order until Phase 7, give only the NEW badge, and a new game ranks with the unplaced games | Accepted |
| [BE-0014](./BE-0014-public-catalogue-counts-and-category-tree.md) | Category and tag `games_count` counts only games the public sees (a disabled game is not counted) and is recounted on disable and enable; tag counts within a category are live; the public category tree is flat in tree order and a hidden parent hides its branch | Accepted |
| [BE-0015](./BE-0015-search-query-rules.md) | Search takes trimmed text up to 100 characters (blank is an empty answer), ranks by text match then popularity, and suggests titles by trigram word similarity at 0.4 so one typo still matches | Accepted |
| [BE-0016](./BE-0016-collection-rules.md) | Collections keep their first publication date, may hold games players cannot see (the public never sees them), keep binned games' links at the end, answer the page with game tiles and a live count, and their cover is a media usage | Accepted |
| [BE-0017](./BE-0017-homepage-section-rules.md) | Homepage sections have one settings schema per type, automatic rules until Phase 7, a public answer typed by section, skip what has nothing to show, and build the page in a fixed number of queries | Accepted |
| [BE-0018](./BE-0018-cache-refresh-rules.md) | Website cache refresh: game tags from before-and-after facts, one shared tag list, one job per bulk action, and a refresh that never fails the request | Accepted |
| [BE-0019](./BE-0019-cached-public-reads.md) | Cached public reads: the homepage, the category tree, the first page of each list and the suggestions, measured first, in version-counter groups cleared by the website's tags | Accepted |
| [BE-0020](./BE-0020-player-account-rules.md) | Player accounts: one answer for every email at register, login and forgot; unconfirmed accounts may log in; `config.player` on each route with startup checks; player CSRF; no bot check until Phase 6 | Accepted |
| [BE-0021](./BE-0021-player-library-rules.md) | The player's library: games named by slug, only public games, favorites need a confirmed email, counters changed in the same SQL statement, 1,000 favorites, recently played merged by latest time and capped at 50 | Accepted |
| [BE-0022](./BE-0022-ratings-and-the-anonymous-voter.md) | Ratings: `GET`/`PUT`/`DELETE` on a game, a player votes as the player, an anonymous voter by an HttpOnly cookie set only on a vote and stored as a keyed hash, visitor votes join the account after login, counters under a row lock, the summary only from `ratingMinimumVotes` (settings group `player`), tiles and pages carry it | Accepted |
| [BE-0023](./BE-0023-saved-progress-rules.md) | Saved progress: `GET`/`PUT /v1/me/progress/{slug}`, a logged-in player with a confirmed email, only public games with the `PROGRESS` capability (`422 PROGRESS_NOT_SUPPORTED` otherwise), one save per player and game, at most `progressMaxBytes` (settings group `player`, default and ceiling the SDK's 16 KB, `413` above), `null` clears the save | Accepted |
| [BE-0024](./BE-0024-player-account-settings-and-deletion.md) | Player account: preferences are a fixed object (`{ theme }`, dark by default) carried by the session and the player answers; `PATCH /v1/auth/account` changes name or preferences and refreshes open sessions; `DELETE /v1/auth/account` needs the password, ends every session, lowers the counters and hard-deletes the account | Accepted |
| [BE-0025](./BE-0025-website-server-requests-are-not-rate-limited-per-ip.md) | The website server's own requests carry `X-Website-Secret` (`API_WEBSITE_SECRET`, required in production) and are not counted in any per-IP rate limit bucket; browsers still are | Accepted |

`Proposed` decisions are the working default until the owner confirms or changes them. Confirm each one
before the phase that depends on it starts.

## Project-wide decisions the backend builds on

| # | Decision |
|---|---|
| [0002](../../decisions/0002-modular-monolith-in-a-monorepo.md) | Modular monolith in one monorepo |
| [0003](../../decisions/0003-fastify-instead-of-nestjs.md) | Fastify 5 instead of NestJS |
| [0004](../../decisions/0004-garage-storage-with-keys-only.md) | Garage storage, keys only in the database |
| [0016](../../decisions/0016-game-hosts-under-play-zappyo-games.md) | A host per game under `play.zappyo.games` |
| [0006](../../decisions/0006-zod-schemas-are-the-single-contract.md) | Zod schemas are the single contract |
| [0007](../../decisions/0007-self-built-session-auth.md) | Self-built session authentication |
| [0008](../../decisions/0008-same-origin-api-through-the-proxy.md) | Same-origin API through the proxy |
| [0009](../../decisions/0009-postgres-full-text-search-first.md) | PostgreSQL full-text search first |
| [0011](../../decisions/0011-monitoring-and-ad-reports-come-later.md) | Monitoring and ad reports come later |
| [0013](../../decisions/0013-uuid-v7-ids-and-random-game-keys.md) | UUID v7 ids and random game keys |
| [BE-0026](./BE-0026-phase-6-table-details.md) | Phase 6 tables: contact and reports share the inbox enums and event shape; history rows have `created_at` only and refuse updates with `P0001`; an upload session has exactly one owner (a check); kebab-case email template names | Accepted |
| [BE-0027](./BE-0027-emails-after-commit-and-the-public-settings-read.md) | Emails after a commit go through one notifier that never throws and sends staff emails one job per address; the test email answers `503` when the queue is down; the failing external game email repeats once a day; the public settings are a read group cleared by the `settings` tag, which the `developer-terms` page adds | Accepted |
| [BE-0028](./BE-0028-inbox-events-and-links.md) | One inbox `PATCH` gives its events in a fixed order (1 ms apart); a note sent with a status change is that `STATUS` event's reason; inbox work stays out of the audit log; staff emails link to `/inbox/{contact,game-reports}?open={id}`; `GET /v1/admin/inbox-counts` is built with the inboxes | Accepted |
| [BE-0029](./BE-0029-submission-flow-details.md) | Submission tokens stored as hashes with one error per kind (upload `403`, verify `400 INVALID_TOKEN`, status `404`); `upload_sessions.submission_file_role`; the worker saves scan results and the API decides the status (`scan-finished`, a requeue sweep); expiry deletes files at once, retention purges rejected files after `rejectedRetentionDays`; the proxy accepts `X-Zappyo-Preview-Prefix` only in the two expected shapes; conversion copies the preview's runtime config with `LIFECYCLE` only | Accepted |
| [BE-0030](./BE-0030-phase-7-contract-details.md) | Phase 7 contracts: the event batch is checked envelope first, then each event alone, and carries the tab's arrival (`entry`) for the traffic source; events up to 5 minutes ahead are kept; one report range rule (`checkDateRange`) for every report and the panel; shared report metrics with rates `null` on a zero divisor and `estimatedVisitors`; each Phase 7 dashboard part `null` without its permission; `games.playerDefaults` has a schema default; safe defaults for the new public settings fields | Accepted |
| [BE-0031](./BE-0031-administration-jobs-and-feature-flags.md) | Phase 7 administration: only games in the bin are purged, 30 days after binning (`GAME_BIN_RETENTION_DAYS`, a constant) through the API's delete-forever rules; a daily storage snapshot row written by the worker; job rows field by field with addresses and links removed from errors; one worker settings reader; a game without its own runtime configuration plays with the `games.playerDefaults`; the session cleanup, temp-folder age and badge days stay in code; feature flags close named routes with `403 FEATURE_DISABLED` (the saved favorites still read); `audit_logs` refuses updates | Accepted |
| [BE-0032](./BE-0032-analytics-raw-events-and-day-partitions.md) | Analytics raw events: `analytics.analytics_events` in its own PostgreSQL schema (Prisma reads only `public`, so no drift), partitioned by UTC day through four SQL functions, partitions made 7 days ahead, old days dropped only once final; a Redis list with `LPOP count` and put-back; a daily Redis salt for the visitor hash; a separate final run adds plays once; caps as constants; stored `HOT`/`TOP` flags and an internal refresh route | Accepted |
| [BE-0033](./BE-0033-dashboard-parts-and-a-part-that-fails.md) | The dashboard's Phase 7 parts are read by the same code as their detail screens (reports, inbox count, queue inspector, storage snapshot, audit log first page, ad report), registered last by `dashboardModule`; a part that cannot be read is `null` and named in a new `unavailable` list while the rest answers `200`; a part the admin may not see is never read or listed | Accepted |
| [BE-0034](./BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md) | Closed contact messages and game reports are deleted 2 years after they were received and closed (`purge-old-inbox-items`, `INBOX_RETENTION_DAYS`), open ones never; player sessions and player and developer tokens are cleaned with the admin ones after 30 days (the retention table corrected from 7); `run-job` runs one repeatable job by hand, used by the website's rankings browser test | Accepted |
| [BE-0035](./BE-0035-the-correctness-check-runs-the-real-api.md) | The analytics correctness check (P7-PL-02) is a worker integration test that starts the real API as a child process on its own database (`startApiServer`, the test run's environment from the global setup), posts known traffic over HTTP with `ANALYTICS_TEST_TRAFFIC` off, runs the worker's jobs in the test with a chosen clock, and compares every report with numbers written by hand for yesterday and today | Accepted |
| [BE-0040](./BE-0040-error-tracking-through-one-scrubbing-package.md) | Error tracking: only `@zappyo/monitoring` imports Sentry (11.27.0, `@sentry/node` and `@sentry/browser`, no `@sentry/nextjs`); one scrubber as `beforeSend` and `dataCollection` that collects nothing personal; own `NodeClient` and scope on servers (no global `init`, no tracing); reports from the API's 5xx handler (request id), the worker's final job failures (job id, queue), Next.js `onRequestError` and the error boundaries; `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE` (a Docker build argument); no DSN, nothing sent | Accepted |
| [BE-0041](./BE-0041-operations-health-check-and-csp-reports.md) | `check-operations-health` every 5 minutes on `maintenance` (one attempt): queue backlog, stalled and failed jobs, failed builds, disk, backup marker age, TLS certificate, ClamAV signature age, each with an `OPERATIONS_*` threshold and a fixed Sentry event name, unset paths skipped; `POST /v1/security/csp-reports` takes `application/csp-report` and `application/reports+json` (16 KB, `csp-report` bucket, no `Origin` needed) and keeps only directive, blocked host and page path of our own pages | Accepted |
