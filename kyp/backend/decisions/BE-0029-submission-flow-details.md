# BE-0029 — The submission flow: tokens and errors, the scan hand-off, file lifetimes and the preview prefix

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P6-BE-03 to P6-BE-11, P6-BE-16) |
| **Affects** | `apps/api/src/modules/submissions/`, `apps/api/src/modules/game-builds/` (preview tokens and the preview check), `apps/api/src/modules/games/games.drafts.ts`, `apps/worker/src/game-processing/scan-submission-file.job.ts`, `apps/worker/src/maintenance/`, `packages/database` (migration `20261216200000_add_submission_upload_role`), `infrastructure/proxy/templates/zappyo.conf.template`, [../api-design.md](../api-design.md) (submissions, internal), [../game-pipeline.md](../game-pipeline.md), [../storage.md](../storage.md), [../jobs-and-worker.md](../jobs-and-worker.md), [../security.md](../security.md) |

## Context

[Decision 0028](../../decisions/0028-phase-6-submission-rules.md) sets the statuses, tokens, routes, file
storage, preview and conversion of developer submissions. Building them left choices 0028 does not make: which
error each bad token gets, who decides a submission's status after a scan, when files are deleted, how the
proxy trusts the preview folder, and what conversion copies.

## Decision

### Tokens and errors

- **Stored as hashes only.** A token is 32 random bytes (base64url); `submission_tokens` keeps its SHA-256.
  Every developer email carries a **fresh** `STATUS` token (180 days), so no token is ever read back.
- **Errors per token kind.** A missing, wrong, expired or other submission's upload token is
  `403 FORBIDDEN` (the same answer for each, so it tells nothing). An unknown, used or expired verify token is
  `400 INVALID_TOKEN` (the page shows "ask for a new link"). An unknown or expired status token is `404`
  (the page cannot tell a typo from a deleted submission).
- **Closed submissions** are `403 SUBMISSIONS_CLOSED` with `details.reason` (`SWITCHED_OFF`,
  `TERMS_NOT_PUBLISHED`). Missing rights or terms, and an `EXTERNAL_IFRAME` without its address, are the
  contract's `400 VALIDATION_ERROR`.
- **Buckets.** `verify-email` uses the `submission-status` bucket (60 an hour; a link is clicked, not
  guessed). Resend answers `202` without sending for a submission that no longer waits for its email.

### Uploads

- **A new column, not a new table.** `upload_sessions.submission_file_role` (migration
  `20261216200000_add_submission_upload_role`, with a check that it is set exactly when the session belongs
  to a submission) says what a session uploads, so completing it creates the right `submission_files` row.
- **Replace or add.** A new game ZIP or icon replaces the earlier file of its role (its stored files are
  deleted after the commit); screenshots add up to `maxScreenshots`. A file can also be removed:
  `DELETE /v1/submissions/{submissionId}/files/{fileId}` (not in 0028; the form needs it to take a screenshot
  back).
- **Error codes.** Outside the upload statuses: `409 INVALID_STATE_TRANSITION`. Too large: `413
  UPLOAD_TOO_LARGE` before anything is signed. Too many screenshots, or a ZIP for an external game:
  `422 SUBMISSION_FILE_LIMIT`.
- **Cleanup exemption.** `cleanup-upload-sessions` keeps a **completed** session that has a `submission_id`
  and no build. Conversion gives the ZIP session a build, from which point the normal build rules apply.

### Scanning

- **The worker saves, the API decides.** `scan-submission-file` writes each file's result
  (`SubmissionFileScanResultSchema` in `scan_result`), then calls
  `POST /internal/submissions/{id}/scan-finished`. The API moves the submission and sends the emails, as for
  the other worker hand-offs ([BE-0010](./BE-0010-worker-starts-scheduled-publish-through-the-api.md)). A sweep
  every 5 minutes (`requeue-stuck-submission-scans`) queues lost scans again and finishes submissions whose
  finish call never came.
- **Outcomes per file.** Malware, an unsafe archive or an image that does not decode: `UNSAFE` (the
  submission is rejected by the system, staff are emailed, the developer is not; a reviewer can explain).
  A safe ZIP that fails at or after engine detection (for example no entry point): `CLEAN` with
  `previewStatus = FAILED`, so the reviewer sees the problem with no preview. A failure before that (a
  missing upload, a storage error on the last attempt): `FAILED`, which a reviewer sees in the queue.
- **The `STORE` stage takes `keyOf(path)`** instead of a game key, so the same stage writes a game build or a
  submission preview build. The preview build id is a UUID v7, like every id the API checks.
- **The preview key** is given when the submission first enters `SCANNING`, and game keys avoid preview keys
  (and the other way round).

### Expiry and retention

- **Expiry deletes at once.** `expire-submissions` (hourly) moves `PENDING_EMAIL_VERIFICATION` and
  `AWAITING_FILES` past `unverifiedExpiryHours`, and `CHANGES_REQUESTED` past `changesRequestedExpiryDays`,
  to `EXPIRED` and deletes their files in the same run.
- **Retention.** `purge-submission-files` (daily) deletes the files of a `REJECTED` submission once its
  `REJECTED` history row is older than `rejectedRetentionDays`, and anything an `EXPIRED` submission still
  has (a safety net for an expiry that failed half-way). Deleting means: abort open multipart uploads, delete
  `uploads/{session}/` of every session and the `submissions/{id}/` prefix in quarantine and in the games
  bucket, set `files_deleted_at`, and delete the upload session rows. The submission, its file rows (names,
  sizes, checksums, scan results), reviews and history stay as the minimal record. A converted submission is
  never touched: its game's build has its own lifecycle.

### Preview

- **The proxy checks the prefix it is given.** The preview check answers `X-Zappyo-Preview-Prefix`. The
  proxy accepts it only through a `map` that matches exactly `games/{the host's key}/builds/{the URL's build
  id}` or `submissions/{uuid}/builds/{the URL's build id}`; anything else maps to a folder that does not
  exist, so the answer is `404`. A bug in the API can therefore never point a preview at another build or
  outside a `builds/` folder.
- **Deploy order.** The proxy and the API change together: a new proxy with an old API (no header) serves
  every preview as `404`. Public play does not use the header and is unaffected.

### Decisions and conversion

- A decision the current status does not allow and a lost race are the same `409 SUBMISSION_STATUS_CHANGED`
  (the admin page reloads either way).
- Only a `CLEAN` file whose files still exist can be downloaded; otherwise `422 BUSINESS_RULE_FAILED`.
- **Conversion's runtime config** is the preview's config (the values the scan detected, such as the
  aspect ratio) with `LIFECYCLE` as the only capability, or the defaults when there is none. The game's
  `isAdsEnabled` follows 0028 (off when the developer declared ads or third-party SDKs). `EXTERNAL_IFRAME` submissions get no build
  (`buildId: null`); their address is copied to the game.

## Why

- One error per token kind gives each page one clear message without telling an attacker which part was
  wrong.
- Letting the API decide the status keeps every status move, email and audit rule in one module; the
  worker only knows how to scan.
- Deleting files when a submission expires keeps quarantine small; nobody needs the files of a submission
  that was never verified or answered.
- Checking the prefix in the proxy keeps the rule "a game host never names a submission" true even if the
  API answered wrongly.

## Consequences

- The migration `20261216200000_add_submission_upload_role` must be deployed with this code.
- The proxy template and the API deploy together (see Deploy order).
- A rejected submission's files are kept `rejectedRetentionDays` for appeals; an expired one's are not.

## When to revisit

- If developers need to appeal expiries, keep their files until a retention period as for rejections.
- If previews move to their own host, drop the `games/` branch of the proxy map.
