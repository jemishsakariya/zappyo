# Jobs and Worker

Everything slow runs in the worker, not in an API request. The worker is a separate process (`apps/worker`)
that takes jobs from BullMQ queues stored in Redis.

> **Status (checked against the code, P8-BE-14, 2026-12-17):** built. `apps/worker/src/jobs.ts` registers
> **31 jobs and 20 schedules** on the five queues; every job in section 4 is built and has tests, except
> `fetch-ad-reports`, which is **blocked** and not built (P5-BE-11). By phase: the skeleton and
> `cleanup-expired-sessions` and `send-email` (Phase 1); `process-image`, `delete-media-files`,
> `process-build`, the build housekeeping (`delete-build-files`, `apply-build-headers`,
> `purge-inactive-builds`, `requeue-stuck-builds`, `cleanup-upload-sessions`, `cleanup-temp-files`),
> `publish-scheduled-content`, `disable-game-origin`, `check-external-urls`, `check-external-url` and
> `delete-game-files` (Phase 2); `revalidate-web-cache` (Phase 3); `build-seo-reports` (Phase 4);
> `scan-submission-file`, `expire-submissions`, `purge-submission-files` and `requeue-stuck-submission-scans`
> (Phase 6); `flush-event-buffer`, `rollup-daily-statistics`, `finalise-daily-statistics`,
> `compute-trending`, `purge-old-analytics-events`, `purge-soft-deleted`, `purge-old-inbox-items` and
> `measure-storage-usage` (Phase 7); `check-operations-health` (Phase 8), and jobs that fail for good are
> reported to Sentry. Jobs read settings with one reader, `apps/worker/src/common/settings.ts`
> (`readSettings(database, group)`: the stored values over the defaults, the defaults when they no longer
> fit; `isFeatureEnabled(database, flag)`), read again on every run so a saved change applies to the next
> run (P7-BE-10).

## 0. How it is built

| Piece | Where |
|---|---|
| Queue names, `JobSpec` per job (payload schema, attempts, backoff, timeout, stable id), stored job shape `{ payload, requestId }`, retention, `queuePrefixOf()` | `packages/validation/src/jobs/` (shared by API and worker) |
| `defineJob(spec, handler)`: checks the payload (a bad one fails at once with `UnrecoverableError`, no retry), gives the handler a logger with `jobId`, `jobName`, `requestId`, `attempt`, logs start and end, enforces the timeout, passes an `AbortSignal` that fires at the timeout or shutdown | `apps/worker/src/common/define-job.ts` |
| One BullMQ worker per queue; a job that used all attempts is logged at `error`; `close()` waits for running jobs up to `WORKER_SHUTDOWN_TIMEOUT_MS`, then aborts them | `apps/worker/src/common/runtime.ts` |
| Repeatable jobs: `upsertJobScheduler` with the job name as id, so registering twice keeps one schedule | `apps/worker/src/common/scheduler.ts`, list in `apps/worker/src/jobs.ts` |
| Typed producer: `createJobProducer({ redisUrl, prefix, logger }).enqueue(spec, payload, { requestId })`. `buildApp` creates one (Redis is reached on the first add) and closes it with the app | `apps/api/src/common/queues/job-producer.ts` |
| Email outbox: `emailOutbox.send(payload, { requestId })` queues `send-email`; tests pass one that keeps the emails in memory (`testApp.emails`) | `apps/api/src/common/email/` |
| Emails after a commit (P6-BE-15, decision 0028 section 6): `notifier.sendAfterCommit(payload, options)` and `notifier.notifyStaff(email, options)` add the sender name and reply-to address from the `email` settings group, never throw (a queue that is down is logged with the template and `dedupeKey`, never an address, and the saved change still answers success), and send a staff email as one job per `staffNotificationAddresses` entry with `dedupeKey` `{event}:{sha256(address)[:16]}` | `apps/api/src/common/email/email-notifier.ts` |
| Storage: the worker reads the same `STORAGE_*` variables as the API (checked by `@zappyo/storage`) and gives every job `storage` | `apps/worker/src/config/`, `apps/worker/src/common/define-job.ts` |
| The API's internal routes: the worker reads `API_INTERNAL_URL` and `API_INTERNAL_SECRET` (both required) and gives every job `internalApi`, whose calls send the secret, refuse redirects and stop at 60 seconds or when the job is stopped ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)) | `apps/worker/src/common/internal-api.ts` |
| The website's revalidate endpoint: the worker reads `WEB_INTERNAL_URL` and `REVALIDATE_SECRET` (required in production; elsewhere both may be left out, and the secret is required when the address is set) and gives every job `website` (or `null`). A network error or `5xx` throws `WebsiteUnavailableError` (retried); a `4xx` throws `WebsiteRefusedError`, which the job turns into a failure that is not retried (P3-BE-07) | `apps/worker/src/common/website.ts` |
| `process-image`: `image-variants.ts` checks the real format with sharp (PNG, JPEG, WebP, AVIF, GIF; SVG and everything else refused), at most 40 megapixels, turns the image upright, drops metadata and makes WebP and AVIF at the fixed widths, never wider than the original (an animated GIF gets animated WebP only). The job stores them with `Cache-Control: public, max-age=31536000, immutable` and sets `READY` (a GIF that moves keeps kind `GIF`) or `FAILED`. `delete-media-files` deletes the asset's prefix and row, unless something uses it again | `apps/worker/src/media-processing/` |
| `process-build`: runs the build stages of [game-pipeline.md](./game-pipeline.md) section 5 in the build's work folder under `WORKER_TEMP_DIR`, saving stage, progress and log; resumes at the saved stage; checks for shutdown and cancel between stages and file batches. Its services include the ClamAV client (`clamav`) and `tempDir` | `apps/worker/src/game-processing/` |
| `send-email`: renders the template (`renderEmail` from `@zappyo/email-templates`), sends through the transport. SMTP (Nodemailer) when `SMTP_HOST` is set; otherwise the log transport writes subject and text (with the link) to the worker log, never the address. Production requires `SMTP_HOST` and `EMAIL_FROM`. The job's `fromName` replaces the display name of `EMAIL_FROM` (the address stays) and its `replyTo` sets Reply-To | `apps/worker/src/email/`, `packages/email-templates/` |

- **Status server.** `/health/live` and `/health/ready` (PostgreSQL `SELECT 1`, Redis `PING`, the storage
  buckets, ClamAV `PING`, each with a 2-second limit; 503 when one fails) on `WORKER_STATUS_PORT` (default 4002) and
  `WORKER_STATUS_HOST` (default `127.0.0.1`; the Docker image uses `0.0.0.0`), for the container health
  check. It starts after the queues and closes on shutdown (`apps/worker/src/common/status-server.ts`).
- BullMQ keys live under `zappyo:{env}:bull:…` (`queuePrefixOf`), next to the API's own Redis keys.
- **Job ids use `.`, not `:`.** BullMQ refuses `:` in custom ids, so the ids in the tables below are built
  with `stableJobId(name, …parts)`, which joins with `.` and turns any `:` into `.`
  (`process-build:{buildId}` is stored as `process-build.{buildId}`).
- Concurrency per queue: `WORKER_CONCURRENCY_<QUEUE>` (for example `WORKER_CONCURRENCY_EMAIL`).
- Temp disk: `WORKER_TEMP_DIR` (default: the system temp folder plus `zappyo-worker`) holds one work folder
  per build being processed.

## 1. Why a worker

- A request must answer fast. Processing a 500 MB game, resizing images or talking to a slow mail server
  cannot happen inside it.
- A job can be retried safely when storage, the database or the mail server has a bad moment.
- The worker can be moved to its own server later without changing the API.

## 2. Queues

| Queue | Used for | Concurrency (default) | Notes |
|---|---|---|---|
| `game-processing` | Build processing and file operations on builds | 2 | Heavy on disk and CPU. Kept low on one server. |
| `media-processing` | Image variants | 4 | CPU-bound (sharp) |
| `email` | Sending email | 5 | No rate limiter: the five slots are the only limit (the SMTP provider's limits are not known yet) |
| `analytics` | Event buffer flush, daily summaries and their final run, trending, raw-event retention | 1 | One at a time so summaries never overlap |
| `maintenance` | Scheduled publishing, cleanup, cache refresh, retention | 2 | Mostly repeatable jobs |

Concurrency is configuration. Each queue has its own BullMQ worker so a slow game build never delays an email.

## 3. Rules every job follows

These repeat the rules in [conventions.md](./conventions.md), because they matter most here.

1. Defined with `defineJob()`. Payload validated by a Zod schema from `packages/validation/src/jobs/`.
2. The payload carries **ids only**. The job loads fresh data itself.
3. **Idempotent.** The job checks the current state first and does nothing if the work is already done.
4. **Stable job id** so the same work cannot be queued twice.
5. Recoverable errors are thrown and retried with exponential backoff. Permanent errors are saved on the
   record and not retried.
6. When all attempts are used, the job stays in the failed set, is logged at `error`, and the record it
   worked on shows the failure.
7. Every job has a timeout, and so does everything a job waits on: queries (30 s statement timeout), storage,
   the API and website calls, SMTP and the worker's own Redis commands. The numbers are in
   [security.md](./security.md) section 15 (P8-BE-07).
8. Every log line carries `jobId`, `jobName` and the `requestId` of the request that created it.

Default retention: completed jobs are removed after 24 hours or 1,000 jobs; failed jobs are kept for 14 days.

## 4. Jobs

### Queue `game-processing`

| Job | Payload | Job id | Attempts / backoff | What it does and updates |
|---|---|---|---|---|
| `process-build` | `{ buildId }` | `process-build:{buildId}` | 5 / exponential from 30 s | Runs the staged pipeline in [game-pipeline.md](./game-pipeline.md). Updates `game_builds.status`, `processing_stage`, `progress_percent`, `processing_log`, results or error. Timeout 60 minutes. |
| `apply-build-headers` | `{ buildId }` | `apply-build-headers:{buildId}` | 5 / exponential from 30 s | **Built** (P2-BE-23). Queued by every save of a game's runtime configuration, for each build `READY`, `QUEUED`, `SCANNING` or `PROCESSING` whose files are not deleted. Rewrites a `READY` build's stored headers to the isolation setting as it is when the job runs, from the manifest (type and encoding as `STORE` saved them; checksum kept); files that already match are not touched, so running it twice changes nothing. A build still being processed fails and is retried (`FINALIZE` also re-reads the setting); a failed, rejected or deleted build is skipped; a setting changed during the rewrite is applied again. It purges nothing: behind Cloudflare, files already cached keep their old headers until they expire, so purge the game's host by hand in the dashboard after changing its isolation setting (noted in P8-PL-05). |
| `delete-build-files` | `{ buildId }` | `delete-build-files:{buildId}` | 5 / exponential from 1 min | **Built** (P2-BE-23). Queued by the admin's delete and the daily purge, after the API set `files_deleted_at` under the game's row lock. Deletes the build's prefix, its manifest and what is left of its upload in quarantine; the row stays. Keeps everything, with a log line, if the build is not marked deleted, is the game's live build, or is `QUEUED`, `SCANNING` or `PROCESSING`. Safe to repeat. |
| `delete-game-files` | `{ gameId, gameKey, buildIds }` | `delete-game-files:{gameId}` | 8 / exponential from 1 min | **Built** (P2-BE-29). Queued by the admin's "Delete forever" inside the transaction that deletes the game row, with a 15-second delay ([BE-0012](./decisions/BE-0012-delete-forever-queues-the-file-job-first.md)). While the row still exists it deletes nothing and throws, so it is tried again; a rolled-back delete ends as a failed job with every file kept. Then deletes `games/{gameKey}/` and each build's manifest, unless another game now has the key. Upload folders are left to `cleanup-upload-sessions`. Safe to repeat. |
| `check-external-url` | `{ gameId, date }` | `check-external-url:{gameId}:{date}` | 3 / exponential from 1 min | **Built** (P2-BE-22). Asks the API (`POST /internal/external-url-checks/{gameId}`) to check the game's saved URL again; the API saves the result and audits a change of status ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)). Logs a failing URL as a warning. The game stays published. The API counts failures in a row (`games.external_check_failures`, P6-BE-15) and, from the third, queues the `staff-external-game-failing` email to each staff address, once per game and day. |
| `scan-submission-file` | `{ fileId }` | `scan-submission-file:{fileId}` | 5 / exponential from 30 s | **Built** (P6-BE-06, [BE-0029](./decisions/BE-0029-submission-flow-details.md)). Queued by the API for each unscanned file when a submission enters `SCANNING`. A game ZIP runs the build stages of [game-pipeline.md](./game-pipeline.md) ("Submission preview builds") and stores a private preview build under `submissions/{submissionId}/builds/{previewBuildId}/`; an icon or screenshot is scanned by ClamAV and decoded with sharp, keeping a WebP copy in quarantine. Saves `scan_status`, `scan_result` and the preview fields on the file, then asks the API (`POST /internal/submissions/{id}/scan-finished`) to move the submission and send the emails. Nothing is published. A file already finished, a submission not `SCANNING`, or one whose files were deleted is left alone (it only tells the API again). On the last attempt the file is marked `FAILED` and the API is still told. Timeout 60 minutes. |
| `disable-game-origin` | `{ gameId }` | `disable-game-origin:{gameId}` | 5 / exponential from 10 s | **Built** (P2-BE-21). After an emergency disable: if the game is still disabled, purges its host from Cloudflare's cache (purge by hostname, `common/edge-cache.ts`, P8-PL-05). Without `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_PURGE_TOKEN` it logs that no CDN is configured and purges nothing. A refused purge (`4xx`, `success: false`) fails at once with Cloudflare's error codes (`UnrecoverableError`, never the token); a timeout, `429` or `5xx` is retried. |

### Queue `media-processing`

| Job | Payload | Job id | Attempts / backoff | What it does and updates |
|---|---|---|---|---|
| `process-image` | `{ mediaAssetId }` | `process-image:{mediaAssetId}` | 4 / exponential from 5 s | Reads `original.<ext>`, checks the file really is an image, strips metadata, creates WebP and AVIF variants at fixed widths, stores them, fills `width`, `height`, `variants`, `checksumSha256`, sets status `READY` or `FAILED` (also `FAILED` when the original is missing). An asset that is not `PROCESSING` is left alone. Added by the API when a media upload completes. |
| `delete-media-files` | `{ mediaAssetId }` | `delete-media-files:{mediaAssetId}` | 5 / exponential from 1 min | Deletes every file of an asset the admin deleted (the API hides it at once), then its row. Keeps both if a game or category uses the asset again. |

### Queue `email`

| Job | Payload | Job id | Attempts / backoff | What it does and updates |
|---|---|---|---|---|
| `send-email` | `{ template, to, variables, dedupeKey, fromName?, replyTo? }` | `send-email:{dedupeKey}` | 6 / exponential from 1 min | Renders the template and sends it through SMTP with Nodemailer. `dedupeKey` (for example `submission-approved:{submissionId}`) stops the same email going out twice. `fromName` and `replyTo` come from the `email` settings group (the API adds them; the worker reads no settings). The mail server gets 10 s to accept the connection, 10 s to greet and 60 s for each later answer (`SMTP_TIMEOUTS`, P8-BE-07); a timeout fails the attempt, which is retried. |

- `send-email` is the one job whose payload is not ids only: invite and reset links carry a one-time token
  that is stored only as a hash, so the link travels with the job. These tokens are single-use and
  short-lived (30 minutes for a reset, 72 hours for an invite). Dedupe keys: `admin-invite:{tokenId}`,
  `admin-password-reset:{tokenId}`.
- An SMTP answer in the 500s (no such mailbox, wrong login) fails the job at once, without retries. The
  error keeps only the SMTP code, because the server's text often repeats the address.
- The email is plain text plus a simple HTML version in the brand purple `#6214B7` and the light-theme colours
  (`packages/email-templates/src/layout.ts`). Every value is escaped for HTML; a subject is one line (control
  characters and line breaks become spaces, `oneLine`); a visitor's message is quoted as text, never as HTML;
  times are written in UTC. The renderer is its own package so the API can show the admin the same email
  (P6-BE-10's preview) that the worker sends.
- One recipient per job. A staff email is one job per staff address, so one bad address cannot stop the
  others and a retry sends only the one that failed.

Email templates (`EmailMessageSchema` in `packages/validation/src/jobs/email.jobs.ts`; names are kebab-case,
[BE-0026](./decisions/BE-0026-phase-6-table-details.md)): `admin-invite`, `admin-password-reset` (P1-BE-20),
`player-verify-email`, `player-password-reset` (Phase 3), and for Phase 6 (P6-BE-15):
`submission-verify-email`, `submission-received`, `submission-changes-requested`, `submission-approved`,
`submission-rejected`, `staff-new-submission`, `staff-submission-auto-rejected`, `staff-contact-received`,
`staff-copyright-report`, `staff-external-game-failing` and `email-settings-test`. Dedupe keys of the Phase 6
emails: `{template-event}:{id}` (for example `contact:{contactSubmissionId}`), a staff email adds
`:{address hash}`, `external-game-failing:{gameId}:{YYYY-MM-DD}` sends at most one a day per game, and the
test email uses a new UUID per click.

Email is always sent from the worker, never from an API request, so a slow mail server cannot delay anyone.

### Queue `analytics`

| Job | Payload | Job id | Attempts / backoff | What it does and updates |
|---|---|---|---|---|
| `flush-event-buffer` | `{}` | repeatable | 3 / fixed 10 s | **Built** (P7-BE-04). Takes batches of 2,000 events from the Redis buffer (`LPOP` with a count; at most 25 batches a run) and inserts each in one statement into `analytics.analytics_events`, creating a missing day partition first; an event already stored is skipped (its id). A batch it cannot store goes back to the head of the list in its order and the job fails, to be retried; an invalid record is dropped and counted. Uses its own Redis connection (`JobServices.analyticsBuffer`). Timeout 5 minutes. |
| `rollup-daily-statistics` | `{ date? }` (default today, UTC) | repeatable | 5 / exponential from 1 min | **Built** (P7-BE-05). Rebuilds the daily summary rows for one date from raw events in one transaction ([analytics.md](./analytics.md) section 6). Safe to rerun: it replaces that date's rows. Never adds plays. Timeout 15 minutes. |
| `finalise-daily-statistics` | `{ date? }` | repeatable | 5 / exponential from 1 min | **Built** (P7-BE-05). The final run: for the date given (refused, with a warning, unless it has ended), or else for every earlier day not final yet (oldest first, at most 31), rebuilds the day and adds its successful loads to `games.plays_count` exactly once (`analytics_rollup_days.finalized_at`). Then asks the API to refresh the lists (`POST /internal/analytics/refresh-rankings`). Timeout 30 minutes. |
| `compute-trending` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P7-BE-06). Recalculates `trending_score` and `popularity_score` of the public games from the summaries with the `analytics` settings, gives `has_hot_badge` and `has_top_badge` to the top games, sets every other game back to zero (only changed rows are written), then asks the API to refresh the lists (`POST /internal/analytics/refresh-rankings`). Timeout 10 minutes. |
| `purge-old-analytics-events` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P7-BE-12). Creates the day partitions from today to 7 days ahead that are missing, then drops the partitions older than `analytics.rawEventRetentionDays`, but never one whose day is not final (logged as a warning and kept). Running it twice changes nothing more. Timeout 10 minutes. |
| `fetch-ad-reports` | `{ providerId, date }` | `ad-report:{providerId}:{date}` | 5 / exponential from 5 min | Pulls provider-reported numbers into `ad_reporting_snapshots`. **Blocked** (P5-BE-11) until AdSense and H5 Games Ads approve the live site and give access to their reporting APIs; not built. The table and the admin report that reads it exist (P5-BE-01, P5-BE-10): until this job stores a row the report answers `WAITING_FOR_PROVIDER_APPROVAL`. Nothing fills the table by hand or with made-up numbers. |

### Queue `maintenance`

| Job | Payload | Job id | Attempts / backoff | What it does and updates |
|---|---|---|---|---|
| `publish-scheduled-content` | `{}` | repeatable | 3 / exponential from 1 min | **Built** for games (P2-BE-21) and for CMS pages and blog posts (P4-BE-09). Asks the API to publish the games (`POST /internal/publish-scheduled`), pages (`POST /internal/pages/publish-scheduled`) and posts (`POST /internal/blog/posts/publish-scheduled`) whose `scheduled_publish_at` has passed; the three asks are made even when one fails, and then the job fails to be retried. The API uses the same service functions and rules as a manual publish ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)); a game no longer ready goes back to `DRAFT`. Logs only when something changed. |
| `revalidate-web-cache` | `{ tags }` (1–5,000) | none (each call is kept) | 6 / exponential from 2 s | Calls the website's revalidate endpoint with the tags, 100 per call. A `4xx` answer is not retried. Without `WEB_INTERNAL_URL` (allowed outside production) it only logs a warning. See [caching.md](./caching.md). |
| `cleanup-upload-sessions` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P2-BE-23), in the worker (plain storage housekeeping). Open sessions past `expiresAt`: aborts the multipart upload, deletes what arrived and marks the session `EXPIRED` (200 a run). Then the quarantine folders `uploads/{sessionId}/` (10,000 a run, oldest first): deletes one whose session is gone, `ABORTED` or `EXPIRED`, or `COMPLETED` past `expiresAt` with no build waiting or being processed; a `FAILED` build keeps its upload until then, for Retry. A completed submission upload that has no build is kept: the submission's expiry and retention delete it (P6-BE-05). |
| `expire-submissions` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P6-BE-04). Submissions `PENDING_EMAIL_VERIFICATION` or `AWAITING_FILES` past `expires_at` (`unverifiedExpiryHours`) and `CHANGES_REQUESTED` past `expires_at` (`changesRequestedExpiryDays`): each moves to `EXPIRED` with a system history row (`UPDATE … WHERE status = <expected>`, so a developer acting at the same moment wins or loses cleanly), then its files are deleted at once (open uploads aborted, `uploads/{session}/`, `submissions/{id}/` in both buckets, `files_deleted_at`). Timeout 15 minutes. Running it again changes nothing. |
| `purge-submission-files` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P6-BE-16). Deletes the files of `REJECTED` submissions whose `REJECTED` history row is older than `rejectedRetentionDays`, and whatever an `EXPIRED` submission still has, then their upload session rows; the submission, file rows, reviews and history stay. Converted submissions and every game build are never touched. Timeout 30 minutes. |
| `requeue-stuck-submission-scans` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P6-BE-06). Asks the API (`POST /internal/submissions/requeue-stuck-scans`) to queue `scan-submission-file` again for files of a `SCANNING` submission untouched for 10 minutes, and to finish submissions whose files are all scanned but whose finish call never arrived. Timeout 5 minutes. |
| `cleanup-expired-sessions` | `{}` | repeatable | 3 / exponential from 1 min | **Built.** Deletes admin and player sessions that ended or expired, and admin sign-in, player and submission tokens that were used or expired, more than 30 days ago, in batches of 1,000 (at most 20 batches a run for each kind). A session or token still in use is never touched (P7-BE-12, [BE-0034](./decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md)). |
| `purge-inactive-builds` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P2-BE-23). Asks the API (`POST /internal/purge-inactive-builds`) to delete the inactive `READY` builds beyond the retention settings (`games.keptInactiveBuilds`, `games.inactiveBuildMinAgeDays`), with the admin's delete rules and audit entries, and to queue `delete-build-files` again for builds deleted in the last two days ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)). |
| `requeue-stuck-builds` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P2-BE-23). Asks the API (`POST /internal/requeue-stuck-builds`) to queue `process-build` again for every build still `QUEUED` 5 minutes after its last change (its job could not be added while Redis was down), and for every build `SCANNING` or `PROCESSING` unchanged for 90 minutes (its job lost with Redis's data; a finished job is kept, not replaced; P8-BE-13). The stable job id keeps a build that has a job from being processed twice. |
| `purge-soft-deleted` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P7-BE-12). Asks the API (`POST /internal/purge-binned-games`) to delete forever, with the admin's delete-forever rules, up to 50 games in the bin for more than `GAME_BIN_RETENTION_DAYS` (30); `delete-game-files` then removes their files ([BE-0012](./decisions/BE-0012-delete-forever-queues-the-file-job-first.md)). A game with a build or upload still running is skipped until the next run; logs how many were deleted and skipped. Only games are purged: other soft-deleted rows are kept ([BE-0031](./decisions/BE-0031-administration-jobs-and-feature-flags.md)). Timeout 15 minutes. |
| `purge-old-inbox-items` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P7-BE-12). Deletes the contact messages and game reports that are `RESOLVED` or `DISMISSED` and were received and closed more than `INBOX_RETENTION_DAYS` (730) ago, with their history rows (`ON DELETE CASCADE`), 500 a batch, at most 20 batches of each a run, oldest first; the delete checks the rule again, so an item reopened meanwhile stays. Open items are never deleted. Logs the counts. Timeout 15 minutes ([BE-0034](./decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md)). |
| `check-external-urls` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P2-BE-22). Asks the API (`POST /internal/external-url-checks`) to queue `check-external-url` for each published external game with an address; logs how many. Timeout 5 minutes. |
| `measure-storage-usage` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P7-BE-08). Lists each bucket (`quarantine`, `games`, `media`) for its size and object count, reads the biggest games and the builds the retention rule will clean from `game_builds.total_size_bytes`, and measures its own temporary folder; saves the day's row in `storage_usage_snapshots` (a second run that day replaces it) and deletes snapshots older than 366 days. Timeout 30 minutes. |
| `build-seo-reports` | `{}` | `build-seo-reports` (repeatable, and one at a time when an admin asks) | 3 / exponential from 1 min | **Built** (P4-BE-05). Asks the API (`POST /internal/seo/reports/build`) to build the missing-metadata and broken-links reports and store them; logs the counts. The call has the internal API's 60-second limit. |
| `cleanup-temp-files` | `{}` | repeatable | 3 / exponential from 1 min | **Built** (P2-BE-23). Removes the work folders `{WORKER_TEMP_DIR}/builds/*` untouched for 6 hours, unless their build is `QUEUED`, `SCANNING` or `PROCESSING`; folders of unknown builds, or not named by a build id, go too. Cleans the temp folder of the worker that runs it. |
| `check-operations-health` | `{}` | repeatable | 1 (the next run is 5 minutes away) | **Built** (P8-BE-12). Runs the operations checks (`apps/worker/src/operations/`): queue backlog, oldest waiting job and jobs failed for good per queue, failed builds in the last hour, free disk of `WORKER_TEMP_DIR` and `OPERATIONS_DATA_VOLUME_PATH`, the backup marker's age, the TLS certificate's expiry and ClamAV's signature age (`VERSION`). Each problem is logged and sent to Sentry as a named event (`operations.*`, [deployment.md](../deployment.md) section 10); a check whose path is not set is skipped with a log line; a check that throws is reported as `operations.check-failed` and the rest still run ([BE-0041](./decisions/BE-0041-operations-health-check-and-csp-reports.md)). Writes nothing. |

## 5. Scheduled (repeatable) jobs

Registered once at worker start by `common/scheduler.ts`. Times are UTC and fixed in code
(`SCHEDULES` in `apps/worker/src/jobs.ts`); changing one is a code change.

| Job | Schedule (default) |
|---|---|
| `flush-event-buffer` | Every minute (the scheduler takes cron patterns, to the minute) |
| `publish-scheduled-content` | Every minute |
| `compute-trending` | Every 30 minutes, at :10 and :40 |
| `rollup-daily-statistics` (today so far) | Every hour, at :05 |
| `finalise-daily-statistics` (yesterday and any earlier day not final) | Daily at 00:20 |
| `requeue-stuck-builds` | Every 5 minutes |
| `requeue-stuck-submission-scans` | Every 5 minutes |
| `check-operations-health` | Every 5 minutes |
| `expire-submissions` | Every hour, at :20 |
| `cleanup-upload-sessions` | Every hour, at :15 |
| `cleanup-temp-files` | Every hour, at :45 |
| `cleanup-expired-sessions` | Daily at 03:00 |
| `purge-inactive-builds` | Daily at 03:30 |
| `purge-soft-deleted` | Daily at 03:45 |
| `purge-submission-files` | Daily at 04:00 |
| `measure-storage-usage` | Daily at 04:15 (after the build purges, so it shows what they left) |
| `purge-old-analytics-events` | Daily at 04:30 |
| `purge-old-inbox-items` | Daily at 04:45 |
| `check-external-urls` | Daily at 05:00 |
| `build-seo-reports` | Daily at 05:30 |
| `fetch-ad-reports` (blocked, not built, not registered) | Daily, once built |

Rules for repeatable jobs:

- Registering is idempotent: starting two workers does not create two schedules.
- Each repeatable job is safe if it runs late, twice, or overlaps with a manual run.
- A repeatable job that finds a lot of work does a bounded batch and lets the next run continue.
- **Running one by hand** ([BE-0034](./decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md)):
  `pnpm --filter @zappyo/worker run-job <name>` (from source, reading the root `.env`) or
  `node dist/run-job.js <name>` (a built worker) runs one repeatable job once, now, outside the queue, with
  the services the worker builds (`common/services.ts`), and exits 0, 1 when the job failed, or 2 when the
  name is not a repeatable job (jobs with a payload of their own are only ever queued). Safe because of the
  rule above. For operators (for example `compute-trending` after a change of the `analytics` settings) and
  for the website's browser test of the calculated lists (`apps/web/tests/site-wide/rankings.spec.ts`).
  On the server: `infrastructure/production/deploy.sh compose production run --rm --no-deps worker node
  dist/run-job.js <name>` (`--no-deps`, so the `migrate` step is not run again); the runbooks in
  [../runbooks.md](../runbooks.md) use it.

## 6. How the API adds a job

- The worker never imports API code either. A job that must apply the API's own rules, such as the
  scheduled publish, asks the API through an internal route instead
  ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)).
- The API never imports worker code. It uses the typed producer in `apps/api/src/common/queues/`:
  `jobs.enqueue(PROCESS_BUILD, { buildId }, { requestId })`, with the job's `JobSpec` from
  `@zappyo/validation`.
- Producers validate the payload with the same schema the worker uses.
- A job that depends on a database change is added **after** the transaction commits. Because every job
  checks state first, a job that arrives for a record that is not ready simply ends.
- If Redis is down, the API request that needed the job fails with `503`, except for analytics events, which
  are dropped and counted; `process-build`, whose build waits `QUEUED` for the stuck-build sweep
  (`requeue-stuck-builds`); and `apply-build-headers`, which is logged (saving the runtime configuration
  again queues it). A build delete answers `503` after the commit: the build stays deleted, and deleting
  again or the next daily purge queues `delete-build-files`. `delete-game-files` is queued **inside** the
  transaction that deletes the game ([BE-0012](./decisions/BE-0012-delete-forever-queues-the-file-job-first.md)),
  so a failed add answers `503` and nothing is deleted. Three adds are only logged: `delete-media-files`
  (the asset stays hidden), `process-image` (the asset stays `PROCESSING`) and `disable-game-origin` (the
  game is already refused; the job only clears CDN copies).
- **Known gap:** nothing sweeps media assets whose `delete-media-files` or `process-image` could not be
  queued. They are rare (Redis down at that moment) and harmless (hidden, or never shown as ready); a sweep
  like `requeue-stuck-builds` can be added if they appear.
- **Running the same work again.** BullMQ keeps a finished job under its stable id (completed for 24 hours,
  failed for 14 days) and ignores a new job with that id. To run it again (a build retry), pass
  `replaceFinished: true`: a completed or failed job with the id is removed first; a waiting or running one
  is kept.

## 7. Graceful shutdown

On `SIGTERM` (every deploy):

1. Stop taking new jobs.
2. Let running jobs finish, up to a time limit (default 60 seconds).
3. Long jobs (`process-build`) check for shutdown between stages and between file batches. They save their
   stage and stop cleanly, so the next worker continues.
4. Close queue, Redis, database and storage connections.
5. Exit. Anything still running is picked up again by BullMQ's stalled-job check.

The API shuts down the same way: stop accepting connections, finish in-flight requests, close connections.

## 8. Watching the queues

- Queue counts and the jobs of each state are shown to admins by `GET /v1/admin/system/queues` and
  `/jobs` (`games.view`, P7-BE-08): named fields only, never a payload, error text without addresses or
  links. The dashboard's `queues` part uses the same counts.
- Failed `process-build` jobs show on the admin dashboard as failed uploads with their reason and a retry
  button.
- A queue dashboard tool for developers may be added in development only. It is never exposed in production
  without admin login.
- Alerts on queue depth, stalled and failed jobs come from `check-operations-health` through Sentry
  ([BE-0041](./decisions/BE-0041-operations-health-check-and-csp-reports.md)).
- **Failures reach Sentry** ([BE-0040](./decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)):
  the runtime reports a job when BullMQ will not run it again (its last attempt, or an `UnrecoverableError`),
  tagged with `jobId`, `jobName`, `queue`, `attempts` and the `requestId` of the request that added it; a
  failed try that will be retried is only logged. `run-job` reports its failure the same way. Without
  `SENTRY_DSN` nothing is sent.

## 9. Checklist for a new job

- [ ] Payload schema in `packages/validation/src/jobs/`.
- [ ] Defined with `defineJob()`; queue, attempts, backoff, timeout chosen on purpose.
- [ ] Stable job id.
- [ ] Idempotent: tested by running it twice.
- [ ] Permanent failures saved on the record; no silent failures.
- [ ] Typed producer in the API if the API adds it.
- [ ] Listed in this file.
