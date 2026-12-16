# Phase 6 — Developer Submission System · Backend

| | |
|---|---|
| **Status** | Blocked (only P6-BE-15's real delivery waits for the owner's Gmail address and app password; every step is built and tested, CI green) |
| **Area** | Backend |
| **Depends on** | Backend Phase 5 done (Phase 2 pipeline is the hard requirement); platform steps P6-PL-01 to P6-PL-03 in [../../plans/phase-6-developer-submissions.md](../../plans/phase-6-developer-submissions.md) (plan review, local mail catcher, bot protection) |
| **Last updated** | 2026-12-16 |

## Goal

An independent developer can submit a game through the public form, verify their email and upload files
safely. Files stay quarantined. A reviewer sees scan results, previews the game in isolation, leaves notes,
and requests changes, approves or rejects, with emails sent at each step. An approved submission becomes a
**draft** game, never a published one. Contact messages and game problem reports are handled too.

## Read first

- [../api-design.md](../api-design.md) (submissions, developers, contact, game-reports)
- [../database-design.md](../database-design.md) (sections 6, 7), [../game-pipeline.md](../game-pipeline.md)
- [../security.md](../security.md) (sections 2, 4), [../jobs-and-worker.md](../jobs-and-worker.md) (email queue)
- [../../security.md](../../security.md)

## In scope / Out of scope

- **In:** developers and submissions data, the public submission API with bot check, rate limits and
  idempotency, email verification, token-protected uploads to quarantine, scanning, the review workflow,
  isolated preview, conversion to a draft game, all submission emails, the email settings group, contact
  form, game reports.
- **Out:** developer login, developer dashboard and revenue sharing (the data model leaves room; not built);
  the public form UI (frontend); the review screens (admin panel).

## Review notes from P5-PL-05 (2026-12-16)

The Phase 5 phase review checked this plan against the code. P6-PL-01 settles each note below (in a decision record where it is a choice) and moves it into its step before any code is written.

**Settled in P6-PL-01 (2026-12-16):** every note below is decided in [decision 0028](../../decisions/0028-phase-6-submission-rules.md); the steps follow it where they differ.

- **P6-BE-01, statuses:** `SUBMISSION_STATUSES` already exists (`packages/validation/src/common/statuses.ts`, 7 values, used by the admin status badges). It has no `EXPIRED` (P6-BE-04, P6-BE-16) and no state for "email verified, uploads not finished". Settle the list and the transition table.
- **P6-BE-01, tables:** `game_reports` (database-design.md section 6) has no `build_id`, which P6-FE-08 sends; contact messages and reports have no status history, which P6-AD-01's `StatusTimeline` expects; `submission_files` has nothing for a preview build. Nothing stops the application updating history rows today, not even `audit_logs`: choose a trigger or a convention. `games` already has `developerName` and `developerWebsite` (the games list's `developer` filter searches them): decide how `developer_id` relates to them.
- **P6-BE-02:** the rate-limit buckets exist (`submission-create`, `submission-upload`, `contact`, `game-report`, `email-resend` in `apps/api/src/common/rate-limit/buckets.ts`); reuse them and decide whether "per email per day" needs a new key.
- **P6-BE-03 and P6-BE-13:** `SETTINGS_GROUP_KEYS` has no `submissions`, `email` or `contact` group; list each group's fields, and which `GameType`s a developer may submit (`EXTERNAL_IFRAME` and `CUSTOM` exist).
- **P6-BE-04:** api-design.md says `verify-email` moves the submission to `SCANNING` unconditionally; resend is keyed by `submissionId` while the verify page holds only the token. Allow resend by an expired token and update api-design.md.
- **P6-BE-05:** `uploads.service.ts` serves admins only (`AdminSessionContext`; `permissionForPurpose('SUBMISSION_FILE')` is `null`), a `MEDIA` upload goes straight to the public media bucket, and `cleanup-upload-sessions.job.ts` deletes a completed upload's quarantine files after 24 hours unless its build is queued, scanning or processing: a submission ZIP has no build, so it would be deleted before review. Add a non-admin actor, keep the icon and screenshots in quarantine, exempt submission sessions from the cleanup, and add `GET` (resume) and `DELETE` (cancel) for submission uploads.
- **P6-BE-06 and P6-BE-09:** the pipeline and previews assume a game: keys are `games/{gameKey}/builds/{buildId}/` (`packages/storage/src/keys.ts`), `GameBuild.gameId` is required, `stages/configure.ts` writes a game's runtime config, preview tokens carry a `gameKey` and the proxy serves only `preview-{gameKey}.<GAME_DOMAIN>`. Write a decision on a submission preview's key, prefix, host and stage changes, and whether conversion runs the pipeline again.
- **P6-BE-08, P6-BE-10:** api-design.md has no route for downloading a quarantined file, the email preview, the sidebar and dashboard counts, the developer's re-upload after "changes requested" or a new upload token; email templates render only in the worker (`apps/worker/src/email/templates/index.ts`). Add the routes, and move the renderer to a shared package if the preview stays.
- **P6-BE-11:** an admin game has no link to its submission (P6-AD-05's banner needs one: add `sourceSubmissionId`). Phase 5: a converted game gets `isAdsEnabled = true` and only the `LIFECYCLE` capability; state how the submission's third-party SDK details set the ads switch and the `ADS_*` capabilities.
- **P6-BE-12:** api-design.md has no `DELETE` for developers and no admin step builds a developers screen: add both or cut the scope and its test.
- **P6-BE-15:** the sender is the `EMAIL_FROM` environment variable (an `email` settings group would need the worker to read settings); `SEND_EMAIL.to` is one address (staff lists need one job each); new templates go in `EmailMessageSchema` (`packages/validation/src/jobs/email.jobs.ts`); `EmailOutbox.send` answers `503` when the queue is down, against "never blocks the API request". Decide each.

## Steps

### Schema and shared helpers

- [x] **P6-BE-01 — Tables for this phase**
  - **Do:** Migration for `developers`, `game_submissions`, `submission_files`, `submission_reviews`,
    `submission_status_history`, `submission_tokens`, `contact_submissions`, `game_reports`.
  - **Where:** `packages/database/prisma/`.
  - **Depends on:** P2-BE-01.
  - **Decided (P6-PL-01):** the column, events-table and trigger changes in 0028 section 2; `SUBMISSION_STATUSES` gains `AWAITING_FILES` and `EXPIRED` and `SUBMISSION_TRANSITIONS` (section 1) goes in `@zappyo/validation`.
  - **Done when:** schema and [../database-design.md](../database-design.md) agree.
  - **Tests:** integration — developer email unique (case-insensitive); idempotency key unique; status
    history rows cannot be updated by the application.
  - **Plan change (P2-BE-01):** also add `games.developer_id` (FK to `developers`, `RESTRICT`, with its
    index) and `upload_sessions.submission_id` (FK to `game_submissions`), both nullable. P2-BE-01 left them
    out because their tables did not exist yet.
  - **Built (2026-12-16):** migration `20261216180000_add_developers_and_submissions`: `developers`,
    `game_submissions`, `submission_files`, `submission_reviews`, `submission_status_history`,
    `submission_tokens`, `contact_submissions`, `contact_submission_events`, `game_reports`,
    `game_report_events`; `games.developer_id`, `games.source_submission_id`, `games.external_check_failures`;
    `upload_sessions.submission_id` with the one-owner check; `forbid_update()` and its four triggers; the
    check constraints. Contracts for every Phase 6 route in `packages/validation/src/{submissions,developers,
    inbox,contact,game-reports}/`, `IdempotencyKeyHeadersSchema`, the new error codes, `SUBMISSION_STATUSES`
    with `AWAITING_FILES` and `EXPIRED`, `SUBMISSION_TRANSITIONS` with `canMoveSubmission`. The admin status
    badges know the two new statuses. Details in [BE-0026](../decisions/BE-0026-phase-6-table-details.md).
  - **Tests (passed, 2026-12-16):** `packages/database` integration (`pnpm run test:integration`, 6 files,
    73 tests, with the new `submissions-schema.integration.test.ts`: developer email unique ignoring case and
    lowercase-only, reuse after soft delete, a developer with a submission or game cannot be deleted,
    idempotency key unique, preview key format, no self-duplicate, history and event rows refuse `UPDATE` but
    can be deleted, one upload owner); `enums.test.ts` (32); `packages/validation` unit
    (`submission-transitions.test.ts`, `submissions.schemas.test.ts`, `phase-6-json-schema.test.ts`, common:
    139); admin `status-badge.test.tsx` (15); the API games, game-builds and uploads integration files (103)
    and the worker `process-build` and `build-housekeeping` integration files (95), whose upload sessions now
    have an owner. A fresh database migrated with `migrate deploy` shows no drift (`prisma migrate diff`).

- [x] **P6-BE-02 — Bot-check verifier and idempotency helper**
  - **Do:** One module that verifies the bot-check token server-side (provider chosen in P6-PL-03), with a
    test double. A reusable `Idempotency-Key` helper that stores the first response in Redis for 24 hours.
  - **Where:** `apps/api/src/common/bot-check/`, `common/http/idempotency.ts`.
  - **Depends on:** P1-BE-09, P6-PL-03.
  - **Done when:** a public form route enables both with one line of config each.
  - **Tests:** unit — verifier maps provider answers to pass or fail and fails closed on provider error.
    Integration — missing or bad token `403`; the same idempotency key returns the first response and
    creates one row; a different body with the same key is refused.
  - **Built (2026-12-16):** the verifier came with P6-PL-03 (`apps/api/src/common/bot-check/`,
    `config: { botCheck: true }`). `apps/api/src/common/http/idempotency.ts`: `config: { idempotency: true }`
    requires a UUID `Idempotency-Key`, reserves `idem:{routeHash}:{key}` for 60 seconds (a repeat meanwhile is
    `409 IDEMPOTENCY_KEY_IN_PROGRESS`), keeps a `2xx` answer for 24 hours with a hash of the route parameters
    and body without `botCheckToken`, replays it with `Idempotent-Replayed: true` before the bot check runs,
    answers `422 IDEMPOTENCY_KEY_REUSED` for another request, frees the key after a refusal or failure, and
    answers `503` when Redis is down. Registered in `app.ts` before the bot check. New bucket
    `submission-status` (60 / hour). The route's rate limit still counts a replay (it runs on arrival).
  - **Tests (passed, 2026-12-16):** unit `bot-check.test.ts` (14, with P6-PL-03), `idempotency.test.ts` (3:
    key order, bot-check token left out, parameters and body change the hash), `rate-limiter.test.ts`.
    Integration `idempotency.integration.test.ts` (8, real Redis, a form route behind both hooks): missing or
    malformed key `400`; same key and body replays the first answer and creates one row, even with a token
    the bot check would refuse; kept 24 hours; another body or route parameter `422`; different keys create
    two rows; a refusal and a failed bot check (`403`) free the key; `409` while the first runs; Redis down
    `503` with nothing created. `player-auth.routes.integration.test.ts` (missing or bad bot-check token
    `403`, nothing created).

### Submission (public side)

- [x] **P6-BE-03 — Submission settings and creation**
  - **Do:** The `submissions` settings group (open or closed, allowed game types, size limits, terms
    version). `GET /v1/submissions/config`. `POST /v1/submissions` with every field in spec section 12,
    required rights confirmation and terms agreement (version stored), bot check, rate limit, idempotency.
    Find or create the developer by email. Detect likely duplicates (same developer and title) and link
    them. Status starts `PENDING_EMAIL_VERIFICATION`. Returns a submission upload token.
  - **Where:** `apps/api/src/modules/submissions/`, `modules/developers/`, `packages/validation/src/submissions/`.
  - **Decided (P6-PL-01):** settings fields and defaults, "open only when the terms page is published", the terms version and the per-email limit in 0028 sections 3–4; `POST …/uploads-finished` in section 1.
  - **Depends on:** P6-BE-01, P6-BE-02.
  - **Done when:** a valid form creates one submission and one developer record.
  - **Tests:** integration — closed submissions refused with a clear code; missing rights confirmation or
    terms refused; disallowed game type refused; duplicate flagged, not blocked; rate limit; neither ZIP nor
    external URL given is refused.
  - **Built (2026-12-16):** `apps/api/src/modules/submissions/` (`submissions.service.ts`, `submission-flow.ts`,
    `submissions.repository.ts`, `submission-tokens.ts`, `submissions.rules.ts`, `submissions.routes.ts`).
    `GET /v1/submissions/config`; `POST /v1/submissions` (`submission-create`, `botCheck`, `idempotency`):
    `403 SUBMISSIONS_CLOSED` with `details.reason` when switched off or the `developer-terms` page is not
    published, terms version `developer-terms@r<n>` (`409 TERMS_CHANGED`), `422 GAME_TYPE_NOT_ALLOWED`,
    `429 SUBMISSION_LIMIT_REACHED` per email per day counted in Postgres, the developer found or created by
    email, a likely duplicate linked (`duplicate_of_submission_id`), `PENDING_EMAIL_VERIFICATION` with
    `expires_at`, an `UPLOAD` token (hash stored only). Choices beyond 0028 in
    [BE-0029](../decisions/BE-0029-submission-flow-details.md).
  - **Tests (passed, 2026-12-16):** integration — `apps/api/src/modules/submissions/submissions.routes.integration.test.ts` (BE-03 part: config; create with one developer and one
    verify email; the `Idempotency-Key` replay; closed when switched off and when the terms page is
    unpublished; missing rights or terms `400`, a stale version `409 TERMS_CHANGED`; a disallowed type `422`;
    an external game without its address `400`; a duplicate flagged and still created; the per-email daily
    limit `429`; the `submission-create` bucket). Unit — `submissions.rules.test.ts` (14).

- [x] **P6-BE-04 — Email verification**
  - **Do:** Send the verification email on creation; `POST /v1/submissions/verify-email`; resend with its
    own rate limit. On success mark the developer's email verified and move the submission forward (to
    `SCANNING` if files are complete, else it waits for uploads). Unverified submissions expire after a set
    time and their files are deleted.
  - **Where:** `apps/api/src/modules/submissions/verification.*`, `packages/email-templates/`.
  - **Decided (P6-PL-01):** verify moves to `SCANNING` only when files are finished, else `AWAITING_FILES`; resend by `{ token }` or `{ submissionId, uploadToken }` (0028 sections 1 and 5).
  - **Depends on:** P6-BE-03, P1-BE-20, P6-PL-02.
  - **Done when:** nothing reaches the review queue without a verified email.
  - **Tests:** integration — token single-use and expiring; resend limit; wrong token; expiry job removes
    stale submissions and their files; email sent once per `dedupeKey`.
  - **Built (2026-12-16):** `submission-verify-email` queued after the commit (`sendAfterCommit`, dedupe key per
    token); `POST /v1/submissions/verify-email` (single use; `AWAITING_FILES`, or `SCANNING` when the files are
    finished and complete; `400 INVALID_TOKEN`); `POST /v1/submissions/resend-verification` (`email-resend`,
    bot check; `{ token }` used or expired, or `{ submissionId, uploadToken }`; `202`). Worker job
    `expire-submissions` (hourly at :20): `PENDING_EMAIL_VERIFICATION`/`AWAITING_FILES` past
    `unverifiedExpiryHours` and `CHANGES_REQUESTED` past `changesRequestedExpiryDays` move to `EXPIRED` with a
    history row, and their files are deleted at once (`maintenance/submission-files.ts`).
  - **Tests (passed, 2026-12-16):** integration — `apps/api/src/modules/submissions/submissions.routes.integration.test.ts` (the link is single use; a made-up link `400`; an expired
    link refused and a fresh one resent; resend by upload token, a wrong one `403`; the `email-resend` limit
    `429`); worker `maintenance/submission-files.integration.test.ts` (`expire-submissions`: both stages expire
    with history and their files gone from both buckets; not-due and other statuses left alone; a second run
    changes nothing). Mail catcher — worker `email/mailpit.integration.test.ts` (the verify email arrives once
    for two jobs with one dedupe key, the developer's text escaped).

- [x] **P6-BE-05 — Submission uploads**
  - **Do:** Upload sessions with purpose `SUBMISSION_FILE` authorised by the submission upload token: game
    ZIP, icon, screenshots. Same limits and checks as admin uploads, with the submission size limits. Files
    go only to quarantine.
  - **Where:** `apps/api/src/modules/submissions/uploads.*`, reuse `modules/uploads/`.
  - **Decided (P6-PL-01):** a submission actor on upload sessions, all roles in quarantine, `GET` and `DELETE` routes, and the cleanup exemption (0028 section 5).
  - **Depends on:** P6-BE-03, P2-BE-05.
  - **Done when:** a developer's browser can upload large files in parts without any admin session.
  - **Tests:** integration — token for another submission refused; expired token refused; over-size refused
    before signing; file count per role limited; uploads refused after the submission left the upload stage.
  - **Built (2026-12-16):** `submission-uploads.service.ts`: the Phase 2 upload sessions with the submission
    as owner (migration `20261216200000_add_submission_upload_role`: `upload_sessions.submission_file_role`
    and its check), authorised by the `UPLOAD` token in `x-submission-token`; open, `GET` (resume),
    `DELETE` (abort), parts, complete, `DELETE …/files/{fileId}` and `POST …/uploads-finished`; all roles to
    quarantine; sizes from the `submissions` group checked before signing (`413`), screenshots limited
    (`422 SUBMISSION_FILE_LIMIT`), no ZIP for an external game, `409 INVALID_STATE_TRANSITION` outside the upload
    statuses; a new ZIP or icon replaces the old. `cleanup-upload-sessions` keeps a completed submission upload
    without a build.
  - **Tests (passed, 2026-12-16):** integration — `apps/api/src/modules/submissions/submissions.routes.integration.test.ts` (a ZIP and an icon uploaded in parts, resumed, finished,
    `SCANNING` with two scan jobs once verified; another submission's token and an expired token `403`; an
    over-size file `413` with no session made, the screenshot limit `422`; a ZIP for an external game `422`;
    uploads after the stage `409`; the icon replaced and a removed file deleted); worker
    `build-housekeeping.integration.test.ts` (a completed submission upload is kept); database
    `submissions-schema.integration.test.ts` (9: the role check with the owner check).

- [x] **P6-BE-06 — Scanning submitted files**
  - **Do:** `scan-submission-file` job: archive checks, ClamAV, safe extraction into a private preview build
    using the Phase 2 stages (stored under a submission-only prefix, never on a published game). Save scan
    results per file. When all files are scanned move the submission to `PENDING_REVIEW`, or auto-reject on
    malware with a notice to staff. Notify staff by email of a new submission ready for review.
  - **Where:** `apps/worker/src/game-processing/scan-submission-file.job.ts`.
  - **Decided (P6-PL-01):** stages take a destination; preview builds under `submissions/{submissionId}/builds/{previewBuildId}/`; images decoded and re-encoded to a WebP preview (0028 section 5).
  - **Depends on:** P6-BE-05, P2-BE-17.
  - **Done when:** every submission in the review queue has a scan result and, when safe, a previewable build.
  - **Tests:** integration — clean ZIP ends `PENDING_REVIEW` with a preview build; each `evil-*` fixture is
    flagged and never previewable; EICAR is rejected; job twice is a no-op; images verified as real images.
  - **Built (2026-12-16):** `apps/worker/src/game-processing/scan-submission-file.job.ts`: a game ZIP runs the
    Phase 2 stages (`STORE` now takes `keyOf`) into `submissions/{submissionId}/builds/{previewBuildId}/` (a
    UUID v7, `common/new-id.ts`); an image is scanned by ClamAV and decoded by
    `media-processing/submission-image.ts` (PNG, JPEG, WebP; WebP copy in quarantine). Per-file results in
    `scan_result` (`SubmissionFileScanResultSchema`), then `POST /internal/submissions/{id}/scan-finished`, where
    the API moves the submission to `PENDING_REVIEW` (`staff-new-submission`) or `REJECTED`
    (`staff-submission-auto-rejected`, no developer email). Idempotent; `requeue-stuck-submission-scans` every
    5 minutes.
  - **Tests (passed, 2026-12-16):** worker integration — `scan-submission-file.integration.test.ts` (38: a clean
    ZIP `CLEAN` with a `READY` preview build of v7 id under `submissions/` only; a second run changes nothing;
    each `evil-*` fixture as `FIXTURES` expects and never previewable; EICAR in a ZIP and as an image `UNSAFE`,
    generated at run time; a real image decoded with its true type and size and a WebP copy; a non-image, and
    an SVG declared as PNG, `UNSAFE`; a submission not scanning left alone; a missing upload `FAILED`);
    `submission-files.integration.test.ts` (the requeue sweep). Unit — `submission-image.test.ts` (4),
    `new-id.test.ts` (2), `jobs.test.ts`. API — `submissions.admin.integration.test.ts` (scan-finished: clean to `PENDING_REVIEW` with one staff
    email, repeated without a second; unsafe to `REJECTED` with staff only; waits while a file scans; `403`
    without the secret).

- [x] **P6-BE-07 — Status lookup for developers**
  - **Do:** `GET /v1/submissions/status` with the status token from the email. Returns the public status and
    any change request message. No internal notes.
  - **Where:** `apps/api/src/modules/submissions/status.*`.
  - **Decided (P6-PL-01):** `POST /v1/submissions/status` with `{ token }` and `POST /v1/submissions/status/upload-token` for re-uploads (0028 section 5).
  - **Depends on:** P6-BE-04.
  - **Done when:** a developer can see where their submission stands from the emailed link.
  - **Tests:** integration — valid token shows status; internal notes never included; bad token `404`.
  - **Built (2026-12-16):** `POST /v1/submissions/status` (`{ token }`, `submission-status`) →
    `PublicSubmissionStatusSchema` without notes or scan details; `POST /v1/submissions/status/upload-token`
    (a fresh `UPLOAD` token only while `CHANGES_REQUESTED`, else `409`). A bad or expired token `404`.
  - **Tests (passed, 2026-12-16):** integration — `apps/api/src/modules/submissions/submissions.routes.integration.test.ts` (the status with a valid token, an internal note never
    shown, a bad token `404`, the upload token `409` then `200` after a change request); `submissions.admin.integration.test.ts` (the re-upload uses
    the status token from the change request email).

### Review (admin side)

- [x] **P6-BE-08 — Submission list, detail and notes**
  - **Do:** List with filters; detail with developer, files, scan results, review entries and status
    history; add internal notes; signed download of a quarantined file (audit-logged).
  - **Where:** `apps/api/src/modules/submissions/submissions.admin-routes.ts`.
  - **Decided (P6-PL-01):** also `…/files/{fileId}/image`, `…/files/{fileId}/download`, `…/email-preview` and `GET /v1/admin/inbox-counts` (0028 sections 6 and 9).
  - **Plan change (2026-12-16):** `GET /v1/admin/inbox-counts` was built with P6-BE-12 to P6-BE-14
    (`modules/inbox/`, [BE-0028](../decisions/BE-0028-inbox-events-and-links.md)); this step no longer builds it.
  - **Depends on:** P6-BE-06.
  - **Done when:** a reviewer has everything needed to decide on one screen.
  - **Tests:** integration — `submissions.view` reads, `submissions.review` writes; filters; download URL is
    short-lived and logged.
  - **Built (2026-12-16):** `submissions.admin-routes.ts` and `submission-review.service.ts`: the list (status,
    game type, developer, `q`, `from`/`to`, scan summary), the detail (no storage key, preview key or token),
    notes, `…/files/{fileId}/image` (the WebP copy, `private, no-store`, `nosniff`), `…/files/{fileId}/download`
    (a five-minute signed URL as an attachment, clean files only, audit `submissions.file_downloaded`) and
    `…/email-preview` (rendered by `@zappyo/email-templates`).
  - **Tests (passed, 2026-12-16):** integration — `submissions.admin.integration.test.ts` (`submissions.view` reads and filters by `q`, status, type,
    developer, email and date, and the body holds no `uploads/` or `submissions/` key nor the preview key;
    `submissions.view` cannot write and other admins cannot read; a note; the WebP image and `404` for a ZIP;
    the download URL with `X-Amz-Expires=300`, attachment, the real bytes and an audit row; an unsafe file
    `422`; the email preview escaped).

- [x] **P6-BE-09 — Isolated preview of a submission**
  - **Do:** `POST …/preview-token` for the submission's preview build, using the same preview host, token
    and checks as game builds. No admin cookie reaches the game domain.
  - **Where:** `apps/api/src/modules/submissions/preview.*`, reuse `modules/game-builds/preview.*`.
  - **Decided (P6-PL-01):** a `preview_key` per submission, a token kind, and the preview check answering `X-Zappyo-Preview-Prefix` for the proxy (0028 section 5).
  - **Depends on:** P6-BE-06, P2-BE-19.
  - **Done when:** a reviewer can play the submitted game safely before any game record exists.
  - **Tests:** integration — token works only for that submission's build; a flagged or rejected file has no
    preview; expired token refused.
  - **Built (2026-12-16):** `submissions.preview_key` given on entering `SCANNING` (game keys avoid it); preview
    tokens of kind `submission` (`game-builds/preview-token.ts`); the preview check answers
    `X-Zappyo-Preview-Prefix` for both kinds; `POST /v1/admin/submissions/{id}/preview-token` (audit
    `submissions.preview_issued`). Proxy template: `auth_request_set $preview_prefix` and a `map` that accepts
    only `games/{host key}/builds/{URL build}` or `submissions/{uuid}/builds/{URL build}`, else a folder that
    does not exist (`404`).
  - **Tests (passed, 2026-12-16):** integration — `submissions.admin.integration.test.ts` (`204` with the `submissions/…` prefix and the admin frame
    policy; another build or another submission's host `403`; the game-origin check refuses the preview key;
    an unsafe file `409`, a rejected submission and a file flagged later `403`; an expired token `403` with a
    manual clock); `origin-check.routes.integration.test.ts` (25: the game prefix on a game preview, none on a
    game page); unit `preview-token.test.ts` (8). Proxy — `infrastructure/proxy` `pnpm test:integration`
    (65 in 2 files: a submission preview served from the named folder only for its build and host; no prefix, another
    game's or build's prefix and a climbing prefix `404`; game hosts cannot name a submission build; the media
    host serves neither `submissions/` nor `uploads/`).

- [x] **P6-BE-10 — Review decisions**
  - **Do:** Request changes, approve, reject (reason required) as transactional state changes with the
    transition table, status history rows, audit entries and a developer email each. After "changes
    requested" the developer can upload again with a fresh token and the submission returns to scanning.
    **Approval never publishes anything.**
  - **Where:** `apps/api/src/modules/submissions/review.*`, email templates.
  - **Depends on:** P6-BE-08.
  - **Done when:** every decision is recorded, emailed once, and reversible only through allowed transitions.
  - **Tests:** unit — the transition table, allowed and refused moves. Integration — each decision writes
    history, audit and one email; reject without a reason refused; two reviewers deciding at once, one wins;
    approving creates no game and changes no game status.
  - **Built (2026-12-16):** request changes, approve and reject in one transaction each (`UPDATE … WHERE status =
    <read>`, history with `email_kind`, a review row, an audit entry, one email after the commit);
    `409 SUBMISSION_STATUS_CHANGED` for a move the table refuses or a lost race. A change request sets
    `expires_at` and clears `files_finished_at`; new files and `uploads-finished` return to `SCANNING`.
  - **Tests (passed, 2026-12-16):** unit — validation `submission-transitions.test.ts` (6: the table, allowed and
    refused moves). Integration — `submissions.admin.integration.test.ts` (each decision: one history row with its `email_kind`, one review, one
    audit entry, one email with its dedupe key; reject without a reason and an empty change request `400`; a
    decision from `SCANNING` `409`; two reviewers at once, one `200` and one `409`, one row and one email;
    approving leaves every game and its status unchanged and queues nothing: **approval never publishes**;
    the re-upload with a new upload token returns to `SCANNING` and scans only the new ZIP). Mail catcher —
    `mailpit.integration.test.ts` (the rejection reason escaped).

- [x] **P6-BE-11 — Convert to a draft game**
  - **Do:** `POST …/convert` for an `APPROVED` submission: create a `DRAFT` game filled from the submission,
    link the developer, copy the checked files into a first build through the normal pipeline, register icon
    and screenshots as media, set status `CONVERTED_TO_DRAFT`. Needs `submissions.review` and `games.create`.
    Can run only once.
  - **Where:** `apps/api/src/modules/submissions/convert.*`.
  - **Decided (P6-PL-01):** conversion runs `process-build` again from the quarantined ZIP, copies images into media processing, sets `games.source_submission_id`, `developer_id` and the names, and the ads switch from the SDK details (0028 sections 2 and 5).
  - **Depends on:** P6-BE-10, P2-BE-09, P2-BE-17.
  - **Done when:** the new game appears in the admin games table as a draft with a build being processed.
  - **Tests:** integration — conversion creates exactly one draft game; second call refused; not-approved
    submission refused; the game is not public; the publish rules of Phase 2 still apply to it.
  - **Built (2026-12-16):** `POST /v1/admin/submissions/{id}/convert` (`submissions.review` + `games.create`):
    one transaction creates the `DRAFT` game (`games.drafts.ts`: developer, names, `source_submission_id`,
    `isAdsEnabled` from the SDK details, the preview's runtime config with `LIFECYCLE` only), a `QUEUED` build
    from the quarantined ZIP upload, a media asset per checked image, and `CONVERTED_TO_DRAFT`; after the
    commit the images are copied to media processing, `process-build` and `process-image` are queued and the
    preview files are deleted. Audit `submissions.converted`.
  - **Tests (passed, 2026-12-16):** integration — `submissions.admin.integration.test.ts` (without `games.create` `403`; not approved `409`; exactly
    one `DRAFT` game with the developer, title, ads on, `LIFECYCLE`, the build from the ZIP session and the
    icon; `process-build` and `process-image` queued; the preview build deleted, the ZIP kept; a second call
    `409`; `GET /v1/games/{slug}` `404`; publish `422 GAME_NOT_READY`; ads off when SDKs are declared).

- [x] **P6-BE-12 — Developers module**
  - **Do:** List, detail (with submissions and games) and edit with internal notes.
  - **Where:** `apps/api/src/modules/developers/`.
  - **Decided (P6-PL-01):** no delete route (0028 section 9); the "cannot be hard-deleted" test checks the foreign key.
  - **Depends on:** P6-BE-01.
  - **Done when:** staff can see a developer's whole history.
  - **Tests:** integration — permission refusals; a developer with games cannot be hard-deleted.
  - **Built (2026-12-16):** `modules/developers/` (`GET /v1/admin/developers`, `GET …/{developerId}`,
    `PATCH …/{developerId}`; no `DELETE`). The list is one SQL query with the submission and game counts and the
    last submission as subqueries; `q` matches the name, contact name or email with `%`, `_` and `\` escaped;
    `verified`; sorts `name` (ignoring case), `createdAt`, `lastSubmissionAt` (nulls last). The detail lists
    the submissions and games newest first. The edit takes `name`, `contactName`, `website`, `internalNotes`
    with the loaded `updatedAt`, saves nothing when nothing changes, and writes the new audit action
    `developers.updated` with `details.changedFields`. Reads need `submissions.view`, the edit
    `submissions.review`.
  - **Tests (passed, 2026-12-16):** integration — `developers.integration.test.ts` (7: counts, last submission,
    `q` by name and email with `%` and `_` taken literally, `verified`, every sort with nulls last; the detail's
    submissions and games newest first; `404`; the edit with its audit entry naming only the changed fields,
    clearing the website, an unchanged edit logging nothing; `409 STALE_UPDATE`, the email and an `http`
    website refused; `submissions.view` reads, `submissions.review` edits, other admins `403`; no `DELETE`
    route and `developer.delete` refused by the foreign key for a developer with a game).

### Contact and reports

- [x] **P6-BE-13 — Contact form**
  - **Do:** `GET /v1/contact/config` (inquiry types from settings), `POST /v1/contact` with bot check, rate
    limit and idempotency; staff notification email; admin list, detail and update (status, priority,
    notes, resolution).
  - **Where:** `apps/api/src/modules/contact/`.
  - **Decided (P6-PL-01):** the `contact` settings group and the events table (0028 sections 2–3).
  - **Depends on:** P6-BE-02.
  - **Done when:** a message from the site reaches the admin inbox and can be worked to resolution.
  - **Tests:** integration — validation; bot check required; rate limit; note and status history kept;
    `contact.manage` required.
  - **Built (2026-12-16):** `modules/contact/`: `GET /v1/contact/config` (the `contact` group's inquiry
    types, `public, max-age=300`); `POST /v1/contact` (`contact` bucket, `botCheck`, `idempotency`; a key the
    settings do not list is `400` on `inquiryType`; stores the IP hash and user agent; after the commit
    `notifyStaff` sends `staff-contact-received` with Reply-To the visitor and the link
    `{admin}/inbox/contact?open={id}`); the admin list (`status` with `OPEN`, `inquiryType`, `priority`, `q`,
    sorts), detail with the events, and `PATCH` through `common/inbox/inbox-update.ts` (events in a fixed
    order, a note with a status change is the `STATUS` reason, `resolvedAt` and `handledBy`), all
    `contact.manage` ([BE-0028](../decisions/BE-0028-inbox-events-and-links.md)).
  - **Tests (passed, 2026-12-16):** unit — `common/inbox/inbox-update.test.ts` (7: event order, the note as the
    status reason, a note alone, unchanged values, `resolvedAt` set and cleared, the `OPEN` filter, the user
    agent cut). Integration — `contact.integration.test.ts` (11: config; stored with an IP hash and one staff
    email with Reply-To and the inbox link; an `Idempotency-Key` replay stores one message; no key `400`, no
    or a wrong bot-check token `403`; an unknown inquiry type and invalid fields `400`; `201` while the queue
    is down; the sixth message in an hour `429`; the `OPEN` list with the label and `403` without
    `contact.manage`; a message worked to resolution with every event in order, reopened; `409` and the
    events refusing an update; `404`).

- [x] **P6-BE-14 — Game reports**
  - **Do:** `POST /v1/games/{slug}/reports` with the reason list in spec section 14, bot check and rate
    limit; admin list, detail and update. Copyright reports are marked high priority and notify staff.
  - **Where:** `apps/api/src/modules/game-reports/`.
  - **Decided (P6-PL-01):** the body also takes `buildId`, `pageUrl` and `viewport`; the events table (0028 section 2).
  - **Depends on:** P6-BE-02.
  - **Done when:** staff can triage reports per game.
  - **Tests:** integration — unpublished game `404`; reason enum enforced; rate limit; copyright report
    priority and notification; `reports.manage` required.
  - **Built (2026-12-16):** `modules/game-reports/`: `POST /v1/games/{slug}/reports` (`game-report` bucket,
    `botCheck`, `idempotency`; only a public game, `PUBLIC_GAME_WHERE`; a `buildId` that is not the game's is
    dropped; `COPYRIGHT` is `HIGH` and sends `staff-copyright-report` with Reply-To the reporter and the link
    `{admin}/inbox/game-reports?open={id}`; others `NORMAL`, no email); the admin list (`gameId`, `reason`,
    `status` with `OPEN`, `priority`, sorts) and detail with `similarOpenCount`, and `PATCH` as the contact
    inbox, closing records `resolvedBy`, all `reports.manage`. With the inboxes, `modules/inbox/` serves
    `GET /v1/admin/inbox-counts` (any admin; `null` for each count the caller may not see).
  - **Tests (passed, 2026-12-16):** integration — `game-reports.integration.test.ts` (9: stored with build,
    page, window size, IP hash and no email; copyright `HIGH` with one staff email; another game's build
    dropped and an empty email kept as none; a draft or unknown slug `404`, an unknown reason or bad window
    size `400`; a wrong token `403`; the eleventh report in an hour `429`; `similarOpenCount` falling and
    rising as one report is dismissed and reopened, `resolvedBy`, filters and the priority sort; `409`;
    `403` without `reports.manage`, `404`); `inbox.integration.test.ts` (3: the three counts, `null` for each
    missing permission, `401` signed out).

### Email

- [x] **P6-BE-15 — Email settings, templates and test send**
  - **Do:** The `email` settings group (sender name and address, reply-to, staff notification addresses).
    Templates for: submission verification, submission received, changes requested, approved, rejected, new
    submission (staff), contact received (staff), copyright report (staff). `POST …/settings/email/test`.
    All email text escapes user-supplied values.
  - **Where:** `packages/email-templates/`, `modules/settings/`.
  - **Decided (P6-PL-01):** `EMAIL_FROM` stays the address; one job per recipient; a shared renderer package; queuing after commit never fails the request (0028 section 6).
  - **Depends on:** P1-BE-20, P1-BE-21.
  - **Done when:** every email in this phase is sent from the worker with a dedupe key.
  - **Tests:** unit — each template renders with sample data and escapes HTML in user fields. Integration
    (mail catcher) — test send arrives; SMTP failure is retried and never blocks the API request.
  - **Plan change (P2-BE-22):** the external URL recheck asks to flag a game "after several failures in a
    row" and notify an admin ([../game-pipeline.md](../game-pipeline.md) section 12). P2-BE-22 built the
    daily recheck without it, because there is no failure counter and no staff notification yet. Add it
    here, with the staff notification addresses: a `games.external_check_failures` counter (reset by a
    `VALID` result and by a new address), set by `recheck` in `external-source.service.ts`; after 3 failed
    daily checks in a row, a "published external game is failing" staff email (deduplicated per game and
    day) and a flag the admin game table can filter on. Tests: the counter rises and resets; the email is
    queued once on the third failure.
  - **Built (2026-12-16):** package `packages/email-templates` (`@zappyo/email-templates`: `renderEmail`,
    `layout.ts` with `escapeHtml`, `oneLine`, `formatUtc`, a details table and a quoted message), moved from
    the worker, which renders with it; the eleven Phase 6 templates in `EmailMessageSchema` (kebab-case names,
    [BE-0026](../decisions/BE-0026-phase-6-table-details.md)); `send-email` takes `fromName` and `replyTo`
    (the transport keeps `EMAIL_FROM`'s address and sets the display name and Reply-To); settings groups
    `submissions`, `email`, `contact` with the 0028 section 3 defaults; `submissionsOpen` in `GET /v1/settings`
    (the switch and a published `developer-terms` page, `DEVELOPER_TERMS_PAGE_SLUG`), the public settings now a
    `settings:public` read group cleared by the `settings` tag, which a `developer-terms` page appearing or
    leaving adds; `common/email/email-notifier.ts` (`sendAfterCommit`, `notifyStaff`: never throws, logs no
    address, one job per staff address); `POST /v1/admin/settings/email/test` (`settings.manage`, `202`); the
    `games.external_check_failures` counter in `recheck` and `PUT …/external-source`,
    `EXTERNAL_CHECK_ALERT_AFTER = 3`, the `staff-external-game-failing` email for a published game once per
    game and day, `externalCheckFailing` on `GET /v1/admin/games` and `externalCheckFailures` on the admin game
    and its list row. The emails of P6-BE-04 to P6-BE-14 are queued by their own steps through the notifier
    ([BE-0027](../decisions/BE-0027-emails-after-commit-and-the-public-settings-read.md)).
  - **Tests (passed, 2026-12-16):** unit — `packages/email-templates` `render-email.test.ts` (22: every
    template, hostile values escaped, a text part, one-line subjects); `email-notifier.test.ts` (6: sender and
    reply-to from settings, one job per staff address, a queue failure never throws and logs no address,
    settings that cannot be read); `pages.cache-tags.test.ts` (the `developer-terms` page refreshes
    `settings`); `cached-reads.test.ts`; `transport.test.ts` (`senderAddress`); validation `settings.schemas.test.ts`
    (the new groups). Integration — `settings.phase-6.integration.test.ts` (8: groups read and save, duplicate
    addresses and inquiry keys refused, `submissionsOpen` follows the switch and the terms page through publish
    and unpublish, the test email's payload, a new key per click, `400`, `403`, `503`);
    `external-source.routes.integration.test.ts` (3 new: the count rises, one email on the third failure with
    the same dedupe key that day, `VALID` resets, a new address resets, no email for a draft; the list filter
    and the detail field). Mail catcher — worker `mailpit.integration.test.ts`: the test email arrives in
    Mailpit with the settings' sender name and Reply-To; with the SMTP server down the job is retried
    (`delayed`, one attempt made) and nothing is delivered, while the API side never waits for SMTP. Suites:
    API unit 589, API integration 763, worker unit 321, worker `src/email` integration 5, validation 890.

- [x] **P6-BE-16 — Retention for submissions**
  - **Do:** Maintenance job that deletes files of rejected and expired submissions after the retention
    period and keeps a minimal record.
  - **Where:** `apps/worker/src/maintenance/`.
  - **Depends on:** P6-BE-10.
  - **Done when:** quarantine does not grow with old submissions.
  - **Tests:** integration — only files past retention are deleted; converted submissions' builds are untouched.
  - **Built (2026-12-16):** worker job `purge-submission-files` (daily at 04:00): `REJECTED` submissions whose
    `REJECTED` history row is older than `rejectedRetentionDays`, and `EXPIRED` ones that still have files or
    sessions, lose their files (uploads, `submissions/{id}/` in both buckets) and upload session rows; the
    submission, file rows, reviews and history stay. Converted submissions and game builds are never touched.
  - **Tests (passed, 2026-12-16):** worker integration — `submission-files.integration.test.ts` (only files past
    retention deleted, the record kept; what an expiry left behind cleaned; a converted submission and its
    game's build untouched).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Submission transition table, bot-check verifier, email templates and escaping, duplicate detection | Vitest |
| Integration | Create, verify, upload with tokens, scanning with good and malicious fixtures, review decisions under concurrency, conversion to draft, contact and report flows, rate limits, idempotency, emails through the mail catcher | Vitest + real Postgres/Redis/Garage/ClamAV |
| End-to-end | Scenarios 16 and 17 are owned by P6-PL-04 | Playwright |
| Manual checks | Read each email in a real mail client; follow a status link | — |

## Definition of done

- [x] All steps ticked.
- [x] All tests listed above pass in CI (CI run 49926811709 on `6279a81`, all nine jobs green, 2026-12-16).
- [x] Lint and type-check pass (the CI lint, type-check, unit and build job).
- [x] A test proves approval never publishes a game (`submissions.admin.integration.test.ts`, P6-BE-10).
- [x] kyp docs updated (list below).

## Docs to update when this plan is finished

- [../api-design.md](../api-design.md), [../database-design.md](../database-design.md), [../jobs-and-worker.md](../jobs-and-worker.md).
- [../security.md](../security.md) — final rate limits and the bot-check provider.
- [../game-pipeline.md](../game-pipeline.md) — how submission preview builds are stored.
- [../README.md](../README.md) — current state line.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P6-BE-15 (real delivery only) | The owner's Gmail address and app password (Gmail is the chosen SMTP server) | 2026-12-04 |
| P6-BE-02 (production keys only) | Bot-check site and secret keys | 2026-12-04 |
| P6-BE-03 (terms text only) | Developer submission terms, reviewed by the owner | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-06 | P6-BE-01 also adds `games.developer_id` and `upload_sessions.submission_id`, which P2-BE-01 left out. |
| 2026-12-06 | P2-BE-22: P6-BE-15 also adds the external URL failure counter and the staff email for a published external game that keeps failing its daily check. |
| 2026-12-16 | Reviewed in the Phase 5 phase review (P5-PL-05): notes for P6-PL-01 under "Review notes from P5-PL-05". |
| 2026-12-16 | P6-PL-01: reviewed at phase start against the code; each step carries its "Decided (P6-PL-01)" line from decision 0028. |
| 2026-12-16 | P6-BE-01 built and tested: the Phase 6 tables, the append-only trigger, all Phase 6 contracts and the transition table ([BE-0026](../decisions/BE-0026-phase-6-table-details.md)). |
| 2026-12-16 | P6-BE-02 built and tested: the `Idempotency-Key` hook (`config: { idempotency: true }`) and the `submission-status` bucket; the bot-check verifier came with P6-PL-03. |
| 2026-12-16 | P6-BE-15 built and tested: `@zappyo/email-templates`, the Phase 6 templates, the `submissions`, `email` and `contact` settings groups, `submissionsOpen`, the email notifier, the test email route and the external URL failure counter with its staff email and admin filter. |
| 2026-12-16 | P6-BE-12, P6-BE-13 and P6-BE-14 built and tested: the developers module, the contact form and inbox, game reports and their inbox, and `GET /v1/admin/inbox-counts` (moved here from P6-BE-08); a note sent with a status change is that event's reason ([BE-0028](../decisions/BE-0028-inbox-events-and-links.md)). |
| 2026-12-16 | P6-BE-03 to P6-BE-11 and P6-BE-16 built and tested: the developer submission flow (create, email confirmation and expiry, uploads with the upload token, `scan-submission-file` with private preview builds under `submissions/`, the status page, the review queue, decisions, the private preview through `X-Zappyo-Preview-Prefix` and the proxy `map`, conversion to a draft game, retention); new migration `20261216200000_add_submission_upload_role` ([BE-0029](../decisions/BE-0029-submission-flow-details.md)). Suites run: API unit 611, API integration 838, worker unit 330, worker integration 171, validation 890, email templates 22, proxy integration 65, database submissions schema 9. |
| 2026-12-16 | For P6-AD-05: `AdminGameSchema` and `toAdminGame` gain `sourceSubmissionId`, so the game editor can link a converted game to its submission; the convert integration test reads it back. |
| 2026-12-16 | P6-PL-05: definition of done complete (CI run 49926811709 on `6279a81`, all nine jobs green, 2026-12-16); status `Blocked` only by real email delivery (the owner's Gmail details). |
