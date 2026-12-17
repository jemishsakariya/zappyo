# 0028 — Phase 6 rules for submissions, their files and previews, emails, inboxes and bot protection

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P6-PL-01, the review of the Phase 6 plans against the code of Phases 1–5). The limits in section 3 are defaults the owner can change in the panel. |
| **Affects** | The four Phase 6 plans; [backend/api-design.md](../backend/api-design.md) (developers, submissions, contact, game-reports), [backend/database-design.md](../backend/database-design.md) sections 6, 7 and 14, [backend/game-pipeline.md](../backend/game-pipeline.md), [backend/jobs-and-worker.md](../backend/jobs-and-worker.md), [security.md](../security.md), [adminpanel/screens.md](../adminpanel/screens.md), [AD-0009](../adminpanel/decisions/AD-0009-our-own-upload-client-instead-of-uppy.md) |

## Context

The Phase 6 plans were written before Phases 1–5 were built. The Phase 5 review (P5-PL-05) listed what no
longer fits the code; the notes are at the top of each Phase 6 plan. The main gaps:

- The status list has no state for an expired submission or for "email verified, files not finished".
- The pipeline, the storage keys, the preview token and the proxy's preview host all assume a **game**:
  a submission has no game, no game key and no `game_builds` row.
- Upload sessions serve admins only, a `MEDIA` upload lands in the public media bucket, and the upload
  cleanup deletes a finished upload's quarantine files after 24 hours unless a build is using them.
- Emails render only in the worker; the sender is an environment variable; one job sends to one address;
  queuing an email answers `503` when Redis is down.
- `submit-game` and `contact-us` are reserved slugs, so their text cannot be a CMS page at that address.
- The website's CSP does not allow direct uploads to storage or a bot-check widget; the admin CSP allows a
  game frame only on the build preview route and images only from the media host.

## Decision

### 1. Statuses and the transition table

Nine statuses (`SUBMISSION_STATUSES` gains `AWAITING_FILES` and `EXPIRED`):

| From | To | When |
|---|---|---|
| (new) | `PENDING_EMAIL_VERIFICATION` | `POST /v1/submissions` |
| `PENDING_EMAIL_VERIFICATION` | `AWAITING_FILES` | Email verified, files not yet finished |
| `PENDING_EMAIL_VERIFICATION`, `AWAITING_FILES` | `SCANNING` | Email verified **and** files finished (whichever comes second) |
| `PENDING_EMAIL_VERIFICATION`, `AWAITING_FILES` | `EXPIRED` | Not both done within `submissions.unverifiedExpiryHours`; files deleted at once |
| `SCANNING` | `PENDING_REVIEW` | Every file scanned and nothing unsafe found (a safe build that cannot run, e.g. no entry point, still goes to review with the problem shown and no preview) |
| `SCANNING` | `REJECTED` | Malware or an unsafe archive (the `evil-*` cases); reason written by the system; staff notified |
| `PENDING_REVIEW` | `CHANGES_REQUESTED`, `APPROVED`, `REJECTED` | Reviewer decision (message or reason required except for approve) |
| `CHANGES_REQUESTED` | `SCANNING` | The developer uploaded again and finished |
| `CHANGES_REQUESTED` | `REJECTED` | Reviewer decision |
| `CHANGES_REQUESTED` | `EXPIRED` | No new files within `submissions.changesRequestedExpiryDays` |
| `APPROVED` | `CONVERTED_TO_DRAFT` | Convert |

`REJECTED`, `EXPIRED` and `CONVERTED_TO_DRAFT` are final. Every move writes one
`submission_status_history` row in the same transaction, using `UPDATE … WHERE status = <expected>`, so
two reviewers acting at once get one success and one `409 SUBMISSION_STATUS_CHANGED`. The table lives in
`@zappyo/validation` (`SUBMISSION_TRANSITIONS`) so the API and the admin panel use the same one.

"Files finished" is a new public call, `POST /v1/submissions/{submissionId}/uploads-finished` (upload
token): it checks the required files (a game ZIP unless the game type is `EXTERNAL_IFRAME`, which needs
`external_url` instead; an icon; screenshots optional) and records `files_finished_at`.

### 2. Tables

As in database-design.md section 7, with these changes:

- `game_submissions` adds `files_finished_at`, `preview_key` (unique, same shape as a game key, never equal
  to any game key: section 5) and `expires_at`. `rejection_reason` stays; the change request message is the
  newest `REQUEST_CHANGES` review.
- `submission_files` adds `file_role`-specific results: `mime_type`, `width`, `height` (images), and for the
  game ZIP the preview build: `preview_build_id` (uuid), `preview_status` (`NONE`, `PROCESSING`, `READY`,
  `FAILED`), `preview_entry_point`, `preview_engine`, `files_deleted_at`. `upload_session_id` links the file
  to its upload.
- `submission_status_history` adds `email_kind` (nullable): the developer email that change queued, so the
  review screen can list the emails sent.
- `upload_sessions.submission_id` (FK, `CASCADE`) and `games.developer_id` (FK, `RESTRICT`) and
  `games.source_submission_id` (FK, `SET NULL`, unique). An upload session has exactly one owner: a check
  constraint requires one of `created_by_admin_id` and `submission_id`.
- `game_reports` adds `build_id` (FK to `game_builds`, `SET NULL`) and `page_url`, `viewport`.
- Contact messages and game reports drop the `internal_notes` jsonb column for an events table each:
  `contact_submission_events` and `game_report_events` (`kind`: `NOTE`, `STATUS`, `PRIORITY`,
  `RESOLUTION`; `from_value`, `to_value`, `message`, `admin_user_id`, `created_at`). Submission notes are
  `submission_reviews` rows of kind `NOTE`.
- **History is append-only by trigger.** One function, `forbid_update()`, raises an error on `UPDATE`; a
  `BEFORE UPDATE` trigger uses it on `submission_status_history`, `submission_reviews`,
  `contact_submission_events` and `game_report_events`. Deletes stay possible, for retention and cascades.
  `audit_logs` keeps its current rule (no code updates it); adding the trigger there is not in this phase.

**`developer_id` and the developer name on games.** `games.developer_name` and `developer_website` stay the
display fields an editor can change. Conversion fills them from the developer record and sets
`developer_id`. The games list's developer filter keeps searching the names.

### 3. Settings groups and defaults

Three new groups in `SETTINGS_GROUP_KEYS`:

| Group | Field | Default |
|---|---|---|
| `submissions` | `isOpen` | `true` |
| | `allowedGameTypes` | every type except `CUSTOM` (a custom adapter needs an admin) |
| | `maxZipSizeMb` | `500` |
| | `maxImageSizeMb` | `5` |
| | `maxScreenshots` | `8` |
| | `maxPerEmailPerDay` | `3` |
| | `unverifiedExpiryHours` | `72` |
| | `changesRequestedExpiryDays` | `30` |
| | `rejectedRetentionDays` | `90` |
| `email` | `senderName` | `Zappyo` |
| | `replyToAddress` | empty (no Reply-To) |
| | `staffNotificationAddresses` | empty list (at most 10) |
| `contact` | `inquiryTypes` | `GENERAL` General question, `GAME_PROBLEM` A problem with a game, `ADVERTISING` Advertising, `PARTNERSHIP` Partnerships, `COPYRIGHT` Copyright, `PRIVACY` Privacy, `OTHER` Other (key and label; keys unique) |

**Submissions are open only when** `isOpen` is on **and** the `developer-terms` page is published.
Until the terms have their legal review (see the overview plan's Blocked items) the page stays a draft and
the public site shows the closed notice: that is the intended behaviour. `GET /v1/submissions/config`
answers `isOpen` and, when closed, `closedReason` (`SWITCHED_OFF` or `TERMS_NOT_PUBLISHED`). The same
value is in the public site settings (`submissionsOpen`) so the home block and footer can follow it.

**Terms version.** The accepted version is the `developer-terms` page's newest revision number, stored as
`developer-terms@r<n>` in `accepted_terms_version`. The form sends the version it showed; a different
current version answers `409 TERMS_CHANGED` and the form asks the developer to read and agree again.

**Page texts.** `/submit-game` reads the `submission-guidelines` page (body) and the FAQ group of scope
`DEVELOPER`; it links to `developer-terms`. `/contact-us` has fixed text in the website plus the inquiry
types; no CMS page is read. Both stay reserved slugs.

### 4. Limits, rate limits and idempotency

- Per address: the existing buckets — `submission-create` (3/day), `submission-upload` (30/hour),
  `email-resend` (3/hour), `contact`, `game-report` (10/hour). New bucket `submission-status` (60/hour)
  for status lookups.
- Per email: `submissions.maxPerEmailPerDay`, counted in Postgres (submissions of that developer in the last
  24 hours), answered `429 SUBMISSION_LIMIT_REACHED` with `Retry-After`.
- `Idempotency-Key` (a UUID, required on `POST /v1/submissions`, `POST /v1/contact` and the report route):
  the first response is kept in Redis for 24 hours under the route and key, with a hash of the body. The same
  key and body replays the first response; the same key with another body answers
  `422 IDEMPOTENCY_KEY_REUSED`. `game_submissions.idempotency_key` stays unique as the last guard.

### 5. Files: upload, quarantine, scanning, previews, conversion

- **Uploads.** Submission uploads use the Phase 2 upload sessions with a submission as the actor: purpose
  `SUBMISSION_FILE` and a role (`GAME_ZIP`, `ICON`, `SCREENSHOT`). All three roles go to the **quarantine**
  bucket (a submission's images never go to the media bucket). New public routes beside create, parts and
  complete: `GET …/upload-sessions/{id}` (parts already uploaded, to resume) and `DELETE …/upload-sessions/{id}`
  (abort). `cleanup-upload-sessions` leaves sessions with a `submission_id` alone once completed; open ones
  still expire. Submission retention (P6-BE-16) deletes them.
- **Tokens** (`submission_tokens`, only a SHA-256 hash stored): `UPLOAD` (returned by create, 24 hours; a
  fresh one is issued from the status page when changes are requested), `EMAIL_VERIFY` (24 hours, single
  use), `STATUS` (180 days, in every developer email). The developer status page and the re-upload use the
  `STATUS` token: `POST /v1/submissions/status` (body `{ token }`, not a query string, so it is not logged)
  and `POST /v1/submissions/status/upload-token`.
- **Resend.** `POST /v1/submissions/resend-verification` takes `{ token }` (an unused verify token,
  expired or not) or `{ submissionId, uploadToken }` (the form's "Check your email" state).
- **Scanning.** `scan-submission-file` runs the Phase 2 stages (download, archive checks, extraction,
  ClamAV, engine detection, entry point, storing) with a **destination** passed in instead of a game:
  the preview build is stored under `submissions/{submissionId}/builds/{previewBuildId}/` in the games
  bucket. The game hosts can never name that prefix: the proxy builds their keys as `games/{gameKey}/…`.
  The `configure` stage writes a preview runtime config (ads off, no game settings) for a submission.
  Images are checked by decoding them with sharp and re-encoded to a WebP preview stored in quarantine at
  `submissions/{submissionId}/images/{fileId}.webp`; a file that does not decode is unsafe.
- **Preview.** A submission's `preview_key` is random, game-key shaped, and checked against both
  `games.game_key` and other submissions when made. `POST /v1/admin/submissions/{id}/preview-token` issues a
  preview token of kind `submission` (the signer's payload gains a kind; game-build tokens are unchanged).
  The preview host stays `preview-{key}.<GAME_DOMAIN>`. The preview check answers with
  `X-Zappyo-Preview-Prefix` (`games/{gameKey}/builds/{buildId}` or
  `submissions/{submissionId}/builds/{buildId}`), and the proxy reads it with `auth_request_set` instead of
  building the game path itself. A flagged, rejected or expired submission has no preview.
- **Conversion runs the pipeline again.** `POST …/convert` creates the `DRAFT` game, then a first
  `game_builds` row from the submission's quarantined ZIP upload session and queues the normal
  `process-build` (which scans again and stores under `games/{gameKey}/…`). Icon and screenshots are copied
  from quarantine into the normal media processing and attached to the game. The submission preview files
  are deleted after conversion. One transaction creates the game, the build row, the media rows, the status
  change and `source_submission_id`; the jobs are queued after it commits.
- **Ads on conversion.** `isAdsEnabled` is `false` when the submission declares existing ads or third-party
  SDKs, otherwise `true`. Capabilities: `LIFECYCLE` only; `ADS_*` are switched on by an editor who has
  checked that the game calls the SDK.

### 6. Emails

- **Sender.** The sender address stays the `EMAIL_FROM` environment variable (Gmail sends only as the
  account's address). The `email` group sets the display name and Reply-To; the code that queues an email
  reads the group and puts `fromName` and `replyTo` in the job.
- **One job per recipient.** Staff emails queue one `SEND_EMAIL` job per address, each with its own
  `dedupeKey` (`<event>:<id>:<address hash>`).
- **Shared renderer.** The templates move from `apps/worker/src/email/templates/` to a new package,
  `@zappyo/email-templates`, used by the worker to send and by the API for the admin email preview
  (`POST /v1/admin/submissions/{id}/email-preview`). Every user-supplied value is escaped; every email has
  a text part.
- **Never blocks.** Emails are queued after the database transaction commits. If the queue cannot be
  reached the request still succeeds and the error is logged (the developer can press Resend; staff see the
  counts in the panel). `EmailOutbox.send` keeps its `503` for callers that want it; Phase 6 routes use a
  `sendAfterCommit` helper that never throws.
- New templates: `SUBMISSION_VERIFY_EMAIL`, `SUBMISSION_RECEIVED`, `SUBMISSION_CHANGES_REQUESTED`,
  `SUBMISSION_APPROVED`, `SUBMISSION_REJECTED`, `STAFF_NEW_SUBMISSION`, `STAFF_SUBMISSION_AUTO_REJECTED`,
  `STAFF_CONTACT_RECEIVED`, `STAFF_COPYRIGHT_REPORT`, `STAFF_EXTERNAL_GAME_FAILING`, `EMAIL_SETTINGS_TEST`.

### 7. Bot protection

Cloudflare Turnstile, recorded with its keys and test mode in
[0029](./0029-cloudflare-turnstile-for-public-forms.md) (P6-PL-03). It guards submission create, resend
verification, contact, game reports and player registration (security.md already promises registration a
bot check from Phase 6).

### 8. Website

- **CSP.** Report-only, as today. The proxy adds per-page sources: the storage upload origin to
  `connect-src` on `/submit-game` and `/submit-game/status`; Turnstile's origin to `script-src` and
  `frame-src` on `/submit-game`, `/contact-us`, `/register` and game pages (the report dialog). The website
  config gains `STORAGE_UPLOAD_ORIGIN`. *Changed by
  [FE-0034](../frontend/decisions/FE-0034-enforced-content-security-policy.md) (P8-FE-07): the policy is
  enforced, and both origins are on every page, because a page reached by a link keeps the first page's
  policy.*
- **Upload client.** The admin's client (AD-0009) moves its transport-free core (slicing, parallel parts,
  progress, pause, resume, retry, cancel) into a new package, `@zappyo/upload-client`; the admin and the
  website each pass their own API calls. Uppy is not used, for the reason in AD-0009.
- **Closed state.** `DeveloperBlock` renders nothing and the footer drops links to `/submit-game` when
  `submissionsOpen` is false; `/submit-game` shows the notice instead of the form.
- **Developer pages.** `/submit-game/verify` and `/submit-game/status` read the token from the URL, then
  remove it with `history.replaceState`; both are `noindex` with `Referrer-Policy: no-referrer`.
- **Report action.** `GamePlayerStage` (`@zappyo/game-adapters`) gains an optional `onReport`; the website
  passes it, the admin preview does not.

### 9. Admin panel

- **Preview route.** `/submissions/[submissionId]/preview`, allowed by the frame rule beside the build
  preview route (`isPreviewPath`).
- **Images.** Quarantined icons and screenshots are shown from
  `GET /v1/admin/submissions/{id}/files/{fileId}/image` (the WebP preview, `Cache-Control: private,
  no-store`), through the admin's API address, which `img-src` allows. The original is downloaded through
  `GET …/files/{fileId}/download` (a five-minute signed URL with `Content-Disposition: attachment`, audit
  logged).
- **Counts.** `GET /v1/admin/inbox-counts` answers only the counts the caller may see (submissions in
  `PENDING_REVIEW`, contact messages and game reports in `NEW` or `IN_PROGRESS`).
- **Reviewer role.** The Submission Reviewer keeps `games.create` without `games.edit`: reviewers create
  drafts and editors finish and publish them. The converted game's banner says so when the editor opens
  read only.
- **Hide game from a report** uses the existing `POST /v1/admin/games/{gameId}/disable` with its reason
  (needs `games.publish`); the report gets a `STATUS` event with the same reason.
- **Settings.** A new step builds the `submissions`, `email` and `contact` settings forms and the test
  send; the tests may also set them through the API.
- **Developers.** List and detail with notes (`submissions.view` reads, `submissions.review` edits). No
  delete route: a developer with games is protected by the foreign key; a developer is removed only by the
  retention rules of a later phase.
- **Tests.** Admin checks go in `apps/admin/tests/`; scenarios 16 and 17 belong to P6-PL-04 in
  `tests/e2e/scenarios/`.

## Consequences

- Easier: one transition table, one preview path in the proxy for both kinds of preview, one upload client,
  one email renderer; the review screen has everything from one API answer.
- Harder: the pipeline stages take a destination instead of a game, and the proxy's preview location reads
  its prefix from the check. Both are covered by the existing pipeline and header tests plus new ones.
- Remember: production keys for Turnstile and the Gmail credentials are still to come (Blocked items);
  submissions stay closed on the live site until the developer terms are reviewed and published.

## When to revisit

When developers get accounts (a dashboard would replace the status token), or if submissions grow past
what one quarantine bucket and one review queue handle comfortably.
