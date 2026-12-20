# Backend API — Endpoint Catalogue

Every endpoint, grouped by module. The rules all endpoints follow are in
[../api-design.md](../api-design.md). Once the API exists, the generated OpenAPI docs are the exact reference;
this file is the map and must list every route.

> **Status (checked at the final docs pass, P8-BE-14, 2026-12-17):** every row below is built. The API
> registers 320 routes (232 under `/v1/admin`, 14 under `/internal`, the rest public, player and health
> routes), and this file has a row for each of them and for nothing else: `apps/api/src/route-catalogue.test.ts`
> compares the two both ways on every pull request (P8-BE-01). One route answers without real data on
> purpose: `GET /v1/admin/ads/reports` reads stored provider numbers, and nothing stores them yet, because
> fetching them (`fetch-ad-reports`, P5-BE-11) is **blocked** on the providers' approval. When you add,
> change or remove a route, update its row here in the same commit.

How to read the tables:

- **Access** is `public` (no login), `player` (player session required), `admin` (any logged-in admin), a
  permission name such as `games.publish` (admin with that permission), or `internal` (private network only,
  never reachable from the internet).
- Browsers call these paths with an `/api` prefix (`/api/v1/games`). The proxy strips `/api`.
- Lists accept `page`, `pageSize`, `sort`, `q` and filters as described in the root file.
- **Ph** is the phase that introduces the route.
- A route with its own rate-limit bucket names it in backticks in **Access**, for example
  "public (rate limited, `search`)"; the global buckets are not named.
- This list and the routes the API registers are compared both ways by `apps/api/src/route-catalogue.test.ts`
  (P8-BE-01): a route without a row, a row without a route, a permission or a bucket the row does not name
  fails the build. Swagger UI's own `/docs` pages are not API routes and are left out.

---

## health

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/health/live` | internal | The process is running. No dependencies checked. | 1 |
| GET | `/health/ready` | internal | Database, Redis and storage answer. Used by the proxy and deploys. | 1 |

Health routes have no `/v1` prefix and are not exposed through the public proxy.

## admin-auth

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| POST | `/v1/admin/auth/login` | public (rate limited, `admin-login`) | Check email and password. Answers `{ next }`: `SIGNED_IN` (a full session; two-factor is off) or `VERIFY_TOTP` (the session waits for the code). | 1 |
| POST | `/v1/admin/auth/totp/verify` | pending session (rate limited, `admin-login`) | Check the 6-digit code or a recovery code. Makes the session full. Answers `{ method: TOTP \| RECOVERY_CODE, recoveryCodesLeft }`. | 1 |
| GET | `/v1/admin/auth/totp` | full session | Whether two-factor is on for me: `{ isEnabled, enabledAt, recoveryCodesLeft }`. | 1 |
| POST | `/v1/admin/auth/totp/enrol` | full session | Create a TOTP secret (kept as pending) and return the QR data. Turning on or moving to a new phone. | 1 |
| POST | `/v1/admin/auth/totp/confirm` | full session (rate limited, `admin-login`) | Confirm the pending secret with a first code: two-factor is on and my other sessions end. Returns recovery codes once. | 1 |
| POST | `/v1/admin/auth/totp/disable` | full session (rate limited, `admin-login`) | Turn two-factor off; needs the password again. Deletes the secret and the recovery codes. `204`. | 1 |
| POST | `/v1/admin/auth/recovery-codes/regenerate` | admin (password re-check; rate limited, `admin-login`) | Replace all recovery codes. | 1 |
| GET | `/v1/admin/auth/session` | admin | Current admin, roles, permissions, the CSRF token, `expiresAt` (absolute end) and `idleTimeoutSeconds`. | 1 |
| POST | `/v1/admin/auth/logout` | admin | End this session. | 1 |
| GET | `/v1/admin/auth/sessions` | admin | List my active sessions. | 1 |
| DELETE | `/v1/admin/auth/sessions/{sessionId}` | admin | End one of my sessions. | 1 |
| POST | `/v1/admin/auth/sessions/end-others` | admin | End every session of mine except this one. `204`. | 1 |
| PATCH | `/v1/admin/auth/profile` | admin | Change my name (`{ displayName }`, 1 to 100 characters). Every session of mine shows it at once. | 1 |
| POST | `/v1/admin/auth/password/change` | admin (rate limited, `admin-login`) | Change my password. Ends my other sessions. | 1 |
| POST | `/v1/admin/auth/password/forgot` | public (rate limited, `password-reset`) | Email a reset link. Always answers the same way. | 1 |
| POST | `/v1/admin/auth/password/reset` | public (rate limited, `admin-login`) | Set a new password with a reset token. | 1 |

- `forgot` (`{ email }`) always answers `200` with the same `{ data: { message } }`. It is limited per IP
  and per email (`password-reset`). Only an active account that has a password gets a link.
- `reset` (`{ token, password }`) takes a reset or an invite token, answers `204` and sets no cookie: the
  admin then signs in with the new password and two-factor. An unknown, used or expired token, or one of a
  disabled account, is `400 INVALID_TOKEN`. Rate limited with `admin-login`.
- `change` (`{ currentPassword, newPassword }`) answers `204` with a new session cookie (and so a new CSRF
  token: read `GET /v1/admin/auth/session` again). A wrong current password is `401 INVALID_CREDENTIALS`
  and counts toward the lockout; the same password again is `400 VALIDATION_ERROR`.
- New admin passwords: 12 to 128 characters, not a very common or trivially patterned password.

## admin-users

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/admin/admin-users` | `admin-users.manage` | List admin accounts. | 1 |
| POST | `/v1/admin/admin-users` | `admin-users.manage` | Create an admin and email an invite link. | 1 |
| GET | `/v1/admin/admin-users/{adminUserId}` | `admin-users.manage` | One admin account. | 1 |
| PATCH | `/v1/admin/admin-users/{adminUserId}` | `admin-users.manage` | Change name, roles, active flag. | 1 |
| POST | `/v1/admin/admin-users/{adminUserId}/disable` | `admin-users.manage` | Disable the account and end its sessions. | 1 |
| POST | `/v1/admin/admin-users/{adminUserId}/enable` | `admin-users.manage` | Enable the account. | 1 |
| POST | `/v1/admin/admin-users/{adminUserId}/reset-totp` | `admin-users.manage` | Turn two-factor off for an admin who lost their phone and end their sessions; they sign in with the password and may turn it on again. | 1 |
| POST | `/v1/admin/admin-users/{adminUserId}/resend-invite` | `admin-users.manage` | Email a new invite link; the old one stops working. | 1 |
| POST | `/v1/admin/admin-users/{adminUserId}/end-sessions` | `admin-users.manage` | Sign the admin out on every device. | 1 |
| POST | `/v1/admin/admin-users/{adminUserId}/send-password-reset` | `admin-users.manage` | Email the admin a 30-minute link to set a new password. | 1 |
| GET | `/v1/admin/roles` | `admin-users.manage` | List roles with their permissions. | 1 |
| POST | `/v1/admin/roles` | `admin-users.manage` | Create a custom role. | 1 |
| PATCH | `/v1/admin/roles/{roleId}` | `admin-users.manage` | Rename a role or change its permissions. | 1 |
| DELETE | `/v1/admin/roles/{roleId}` | `admin-users.manage` | Delete a custom role that nobody holds. | 1 |
| GET | `/v1/admin/permissions` | `admin-users.manage` | The fixed permission list. | 1 |

- `POST /v1/admin/admin-users` answers `201` with the new account (status `INVITED`) and queues the invite
  email. If the queue cannot be reached the account is still created and the error is logged; "Resend
  invite" sends a new link. An email in use is `409 ALREADY_EXISTS`.
- `resend-invite` works only for an active admin with status `INVITED` (else `422 BUSINESS_RULE_FAILED`);
  here a queue failure is `503 SERVICE_UNAVAILABLE`.
- `send-password-reset` works only for an admin with status `ACTIVE` (else `422 BUSINESS_RULE_FAILED`);
  a queue failure is `503 SERVICE_UNAVAILABLE`. `end-sessions` and `send-password-reset` answer `200`
  with the account and refuse your own account (`422`): My account has those tools.
- `PATCH` bodies of accounts and roles must send the `updatedAt` they loaded (`409 STALE_UPDATE`).
  `disable` and `enable` need no body.
- `403 FORBIDDEN` (with `details.missingPermissions`) when the acting admin would give, take away or manage
  permissions they do not hold. `422 LAST_SUPER_ADMIN`, `422 SYSTEM_ROLE` (built-in role delete, any Super
  Admin role change), `409 ROLE_IN_USE` (delete of a held role), `422 BUSINESS_RULE_FAILED` (disable your
  own account or reset your own two-factor).
- `GET /v1/admin/roles` is paginated like every list; `GET /v1/admin/permissions` returns the short fixed
  list from code in one piece.

## audit-logs

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/admin/audit-logs` | `audit-logs.view` | `ListAuditLogsQuerySchema`: `page`, `pageSize`, `adminUserId`, `action` (one of `AUDIT_ACTIONS`), `entityType` (snake_case), `entityId`, `from`, `to` (calendar dates, both included; with both, the report range rule: `from` not after `to`, at most 366 days). Newest first → `listOf(AuditLogListItemSchema)`: `id`, `createdAt`, `admin` (`{ id, displayName, email }`, `null` for the system), `action` (a plain string, so an old action still reads), `entityType`, `entityId`, `summary`. | 7 |
| GET | `/v1/admin/audit-logs/{auditLogId}` | `audit-logs.view` | `AuditLogEntrySchema`: the list fields plus `before` and `after` (`details.before` / `details.after`, `null` when absent), `details` (the other stored facts, such as a reason or changed secret names), `userAgent`, `requestId`. Never the IP hash; secret values were already replaced by `[removed]` when written. | 7 |

Audit entries are **written** from Phase 1 onward. Only the read endpoints wait for Phase 7. `AUDIT_ACTIONS`
lives in `@zappyo/validation` (`audit/audit.schemas.ts`, decision 0030 section 7); the API re-exports it from
`common/audit`. There is no route that changes or deletes an entry, and `audit_logs` has the `forbid_update()`
trigger: an `UPDATE` fails with `P0001`, a `DELETE` still works (migration
`20261217120000_make_audit_logs_append_only`). Built (P7-BE-09): `apps/api/src/modules/audit-logs/`. The
date filters are UTC days: `from` from its midnight, `to` up to the next midnight. Entries with the same time
are ordered by id (UUID v7, the order they were written). `404 NOT_FOUND` for an unknown entry.

## uploads

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| POST | `/v1/admin/upload-sessions` | `builds.upload` or `media.manage` (by purpose; the route asks for a full session and the service checks the permission) | Open an upload session (ZIP, folder or media). Returns ids, part size and part count (both `null` for a folder). A declared size above the `uploads` limit (`maxArchiveBytes`, or `maxMediaBytes` for media) gets `413 UPLOAD_TOO_LARGE`. A folder sends its manifest (`{ relativePath, sizeBytes }` per file): a path that breaks the build path rules, or two paths that are one once letter case is ignored, get `400` with `details.relativePath`; more files than `maxFileCount`, a file over `maxSingleFileBytes` or over 64 MB (one `PUT` each; bigger files go in a ZIP), or a total over `maxExtractedBytes` get `413 UPLOAD_TOO_LARGE`. A media upload is one image stored with its declared type; videos get `422` until video processing is designed. | 2 |
| GET | `/v1/admin/upload-limits` | `builds.upload` or `media.manage` (the route asks for a full session and the service checks) | The five upload limits from the `uploads` settings group (`maxArchiveBytes`, `maxExtractedBytes`, `maxFileCount`, `maxSingleFileBytes`, `maxMediaBytes`), so an uploader sees them before choosing a file without `settings.manage`. Nothing else of the group. | 2 |
| GET | `/v1/admin/upload-sessions/{uploadSessionId}` | same as create | Status and already-uploaded parts, for resume; for a folder, `uploadedFiles` lists the manifest paths already stored with their declared size. | 2 |
| POST | `/v1/admin/upload-sessions/{uploadSessionId}/parts` | same as create (rate limited, `upload-sign`) | Signed URLs for the requested part numbers or folder files. A folder file's URL is a `PUT` of exactly its declared size with `Content-Type: application/octet-stream`; a path not in the manifest gets `400` with `details.relativePaths`. | 2 |
| POST | `/v1/admin/upload-sessions/{uploadSessionId}/complete` | same as create | Finish the upload: every part must have arrived (`400` with `details.partNumbers` otherwise) and the stored size must equal the declared one (`422 UPLOAD_SIZE_MISMATCH`, which ends the session). Creates the `QUEUED` build and queues processing; the worker checks the checksum. A media upload creates a `PROCESSING` media asset instead, moves the file to the media bucket and queues `process-image` (`mediaAssetId` in the answer). A folder upload is completed with an empty body: every manifest file must be stored (`400` with `details.relativePaths` otherwise) with its declared size (`422 UPLOAD_SIZE_MISMATCH` with `details.relativePaths`; those files are deleted and the session stays open so they can be sent again). `202`. | 2 |
| DELETE | `/v1/admin/upload-sessions/{uploadSessionId}` | same as create | Cancel and delete uploaded parts. | 2 |

## games

Public:

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/games` | public | List published games, paginated. Filters: `category` (any of a game's categories), `tag`, `device` (`DESKTOP`, `TABLET`, `PHONE`; a desktop-only game only on `DESKTOP`). `sort`: `popular` (default), `new`, `trending`, `rated` ([BE-0013](./decisions/BE-0013-public-game-orders-badge-and-new-game-position.md)); anything else `400`. Since P7-BE-06 `popular` orders by the stored `popularity_score` and `trending` by `trending_score`, each then by the manual order; `rated` breaks ties with `popularity_score`. The badge is one of `HOT`, `NEW`, `TOP`, in that order of precedence (`badgeOf`). Items: slug, title, short description, icon and thumbnail URLs, primary category with its hue, badge, play count, devices, publication time. `Cache-Control: public, max-age=60`. | 3 |
| GET | `/v1/games/{slug}` | public | One published game page: content blocks, controls, screenshots, visible categories and tags, developer and dates, badge, play count, play info. `faqs`: the game's visible FAQ groups (P4-BE-10, see [faqs](#faqs)). Phase 2 gave the minimal page's fields and `play` ([BE-0011](./decisions/BE-0011-minimal-public-game-resource-in-phase-2.md)). Phase 4 adds `seo`: the page's final title, description, canonical path, index flag and sharing values (see [seo](#seo)). Phase 7 adds the game's `id` (UUID), which the browser's analytics events name ([FE-0031](../frontend/decisions/FE-0031-analytics-client-page-markers-and-public-ids.md)); the schema reads a missing `id` as `null`. `Cache-Control: public, max-age=60`. | 2, 3, 4, 7 |
| GET | `/v1/games/{slug}/related` | public | Related published games, best first: same primary category and shared visible tags ([BE-0013](./decisions/BE-0013-public-game-orders-badge-and-new-game-position.md)). `?limit=` 1–24, default 12; no pages. `404` when the game is not public. | 3 |
| GET | `/v1/games/{slug}/play` | public | Play info only: the page's `play` object (active build or external address, engine, runtime settings, SDK capabilities). `Cache-Control: public, max-age=30`. | 3 |
| POST | `/v1/games/lookup` | public (website `Origin`) | Game tiles for a list of slugs, for the favorites and recently played kept on a visitor's device: body `{ slugs }`, 1–500 slugs, no other field. Answers `{ data: [tile] }` with the list's tile fields: only public games, in the order given, each once. A `POST` because the list does not fit in a web address. `Cache-Control: no-store` (P3-BE-15). | 3 |

Admin:

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/admin/games` | `games.view` | Game table. Search (title, slug, game key); filters: status, type, category, developer, status of the newest build, featured (`featured=true` or `false`, P3-BE-17), a failing external URL (`externalCheckFailing=true`: `EXTERNAL_CHECK_ALERT_AFTER`, 3, or more daily checks failed in a row; `false` the others; P6-BE-15), the bin (`deleted=only`). Sorts: title, created, updated, published (drafts last either way), plays, manual order. Each row (`AdminGameListItem`) has `createdAt`, `updatedAt` and `externalCheckFailures` (the admin game too). | 2 |
| POST | `/v1/admin/games` | `games.create` | Create a draft game with a new permanent `gameKey` and a slug from the title (`409 SLUG_TAKEN` if used). `201`. | 2 |
| GET | `/v1/admin/games/{gameId}` | `games.view` | Full game record for the edit form, also for a game in the bin. `sourceSubmissionId` is the developer submission it was converted from, or `null` (added for P6-AD-05: the editor's banner links back to the submission). | 2, 6 |
| PATCH | `/v1/admin/games/{gameId}` | `games.edit` | Change the Basic and Content fields, categories (the primary one must be among them) and tags, and the Game configuration fields (integration method, supported devices, engine), and the featured flag `isFeatured` (the panel features published games only, [AD-0012](../adminpanel/decisions/AD-0012-featuring-a-game-is-a-game-edit.md)). Sends `updatedAt` to detect stale edits. HTML is sanitised; content fields move `contentUpdatedAt`. A published or scheduled game keeps its integration method: a change is `409 INVALID_STATE_TRANSITION`. With an active build, `gameType` is the engine chosen for it and is saved as that build's `gameTypeOverride` too (`null` there when it is the detected engine; `gameType: null` means the detected engine), so activating the build again keeps it. The game's `activeBuild` gives `detectedGameType`. | 2 |
| GET | `/v1/admin/games/{gameId}/publish-check` | `games.view` | What is still missing before publish: `{ isReady, missing }`, the keys of [game-pipeline.md](./game-pipeline.md) section 11. The disable switch is not in it: the game's `isDisabled` shows that. | 2 |
| POST | `/v1/admin/games/{gameId}/submit-for-review` | `games.edit` | `DRAFT` → `IN_REVIEW`. | 2 |
| POST | `/v1/admin/games/{gameId}/publish` | `games.publish` | Publish now. `422 GAME_NOT_READY` with `details` `{ isReady, missing }` (the publish check) when a requirement is missing; `409 INVALID_STATE_TRANSITION` when the game is already published or is disabled. | 2 |
| POST | `/v1/admin/games/{gameId}/schedule` | `games.publish` | Publish at a set time (`publishAt` in the future, else `400`). Not for a published game. Moving the time of a scheduled game is the same call. | 2 |
| POST | `/v1/admin/games/{gameId}/cancel-schedule` | `games.publish` | `SCHEDULED` → `DRAFT`. | 2 |
| POST | `/v1/admin/games/{gameId}/unpublish` | `games.publish` | `PUBLISHED` → `HIDDEN`. | 2 |
| POST | `/v1/admin/games/{gameId}/archive` | `games.publish` | Move to `ARCHIVED`. | 2 |
| POST | `/v1/admin/games/{gameId}/disable` | `games.publish` | Emergency switch: stop serving the game at once. Body: the reason, for the audit log. | 2 |
| POST | `/v1/admin/games/{gameId}/enable` | `games.publish` | Undo an emergency disable. Body: the reason. | 2 |
| POST | `/v1/admin/games/{gameId}/duplicate` | `games.create` | Copy a game as a new draft with its categories, tags, media and runtime config, without builds, with a new `gameKey` and a `…-copy` slug. `201`. | 2 |
| DELETE | `/v1/admin/games/{gameId}` | `games.delete` | Move to the bin (soft delete). `204`. | 2 |
| POST | `/v1/admin/games/{gameId}/restore` | `games.delete` | Undo a soft delete. `409 SLUG_TAKEN` if another game took the slug meanwhile; `409 INVALID_STATE_TRANSITION` if the game is not in the bin. | 2 |
| POST | `/v1/admin/games/{gameId}/delete-forever` | `games.delete` | Delete a game in the bin for good: its row, builds, runtime configuration, media and catalogue links and uploads; the media library keeps its images. Queues `delete-game-files` for the stored files first ([BE-0012](./decisions/BE-0012-delete-forever-queues-the-file-job-first.md)). `204`. `409 INVALID_STATE_TRANSITION` if the game is not in the bin, or a build is waiting or being processed, or an upload is still open; `503 SERVICE_UNAVAILABLE` (nothing deleted) if the job cannot be queued. Audited as `games.deleted_forever`. | 2 |
| POST | `/v1/admin/games/bulk` | per action | Bulk publish, unpublish (hide), archive (`games.publish`), delete (`games.delete`), set category (`games.edit`; adds it and makes it primary). Up to 100 games. Without the action's permission the whole request is `403`; set category with a category that does not exist is `400`. Otherwise `200` with a result per game in request order (`isSuccess`, and `error` with the code, message and details the one-game route would give, e.g. `GAME_NOT_READY` with `missing`). Each game runs in its own transaction, so a refused game is left as it was and the others go on. | 2 |
| PUT | `/v1/admin/games/order` | `games.edit` | Save the manual order (`sort_order`, the list's `sortOrder` sort): the listed games (up to 500, not in the bin, else `400` and nothing saved) take positions 0, 1, 2…; every other game takes the next number, after them. One save at a time; no game's `updatedAt` moves. `204`. | 2 |
| GET | `/v1/admin/games/{gameId}/runtime-config` | `games.view` | Runtime configuration; the defaults with `updatedAt: null` while none is saved. | 2 |
| PUT | `/v1/admin/games/{gameId}/runtime-config` | `games.edit` | Replace runtime configuration (aspect ratio, orientation, permissions, isolation, allowlists). Sends the loaded `updatedAt` (`null` for the defaults); a different one is `409 STALE_UPDATE`. | 2 |
| PUT | `/v1/admin/games/{gameId}/media` | `games.edit` | Set icon, thumbnail, featured, banner, social image, screenshots (in the given order) and the preview from media assets, every role at once. Assets must be `READY`; the preview takes a GIF until video uploads exist, the other roles a still image (`422` otherwise). A game edit: sends the loaded `updatedAt` (`409 STALE_UPDATE` otherwise), moves it, and answers the whole game. | 2 |
| PUT | `/v1/admin/games/{gameId}/external-source` | `games.edit` | Set an external game URL (Method C), body `{ externalUrl, updatedAt }` (`https://` only, else `400`). A game edit: the loaded `updatedAt` is compared before the remote site is asked and again when saving (`409 STALE_UPDATE`), and it moves. The URL is checked at once ([game-pipeline.md](./game-pipeline.md) section 12) and saved with the result: `{ externalUrl, externalCheckStatus, externalCheckReason, externalCheckedAt, failure, updatedAt }` (`updatedAt` is the game's new version, which the next edit sends), where `failure` names the check that failed (`NOT_HTTPS`, `DOMAIN_NOT_ALLOWED`, `PRIVATE_ADDRESS`, `UNREACHABLE`, `TOO_MANY_REDIRECTS`, `BAD_STATUS`, `NOT_HTML`, `EMBEDDING_REFUSED`). A failed check is still `200`: the admin reads why. A game that is not external gets `422 BUSINESS_RULE_FAILED`. A **published** game keeps its working address: a new URL that fails gets `422 EXTERNAL_URL_INVALID` (`details` `{ externalCheckStatus, failure }`) and nothing changes. Audit `games.external_source_updated`. | 2 |

## game-builds

On every row below, a game in the bin answers `404 NOT_FOUND`, like a game that does not exist.

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/admin/games/{gameId}/builds` | `games.view` | Version history, newest version first, with size, status and the active build marked. Paginated. A game in the bin gets `404`. | 2 |
| GET | `/v1/admin/games/{gameId}/builds/{buildId}` | `games.view` | One build: status, stage, progress, detected engine, scan result, processing log and error. Polled during processing. Stored JSON that does not match its schema is shown as empty. | 2 |
| PATCH | `/v1/admin/games/{gameId}/builds/{buildId}` | `builds.upload` | Override the entry point (only `QUEUED` or `FAILED`: used by the next run) or the engine (also `READY`; the game's engine follows when the build is active); change the version note (any status). Needs the loaded `updatedAt` (`409 STALE_UPDATE`); a status that does not allow the change gets `409 INVALID_STATE_TRANSITION`. | 2 |
| POST | `/v1/admin/games/{gameId}/builds/{buildId}/retry` | `builds.upload` | Retry a `FAILED` build while its upload is still in quarantine: it goes back to `QUEUED` with its error cleared and `process-build` is added again. `REJECTED` (final), any other status, or an upload no longer kept get `409 INVALID_STATE_TRANSITION`. If storage cannot be reached to check the upload, `503 STORAGE_UNAVAILABLE`. | 2 |
| POST | `/v1/admin/games/{gameId}/builds/{buildId}/cancel` | `builds.upload` | A `QUEUED` build ends `FAILED` / `CANCELLED` at once; a `SCANNING` or `PROCESSING` one gets `isCancelRequested`, and the worker ends it at its next check. An ended build gets `409 INVALID_STATE_TRANSITION`. | 2 |
| POST | `/v1/admin/games/{gameId}/builds/{buildId}/preview-token` | `games.preview` | A private preview URL for a `READY` build: `{ url, expiresAt }`, with the token as the first path segment on `preview-{gameKey}.<GAME_DOMAIN>`, valid for 15 minutes. A build that is not `READY`, or whose files were deleted, gets `409 INVALID_STATE_TRANSITION`. Each issued URL is audit-logged as `game_builds.preview_issued` (the build, its version and the admin; never the token), as [AD-0006](../adminpanel/decisions/AD-0006-untrusted-game-preview-on-the-game-domain.md) requires. | 2 |
| POST | `/v1/admin/games/{gameId}/builds/{buildId}/activate` | `builds.activate` | Make this build the active one (new version or rollback): `{ gameId, activeBuildId, previousBuildId }`. Runs under the game's row lock, so two activations run one after the other. A build that is not `READY`, or whose files were deleted, gets `409 INVALID_STATE_TRANSITION`; a build of another game `404`. The build that is already active answers `200` and changes nothing. | 2 |
| DELETE | `/v1/admin/games/{gameId}/builds/{buildId}` | `builds.delete` | Delete an inactive build's files; the version stays in the history with `filesDeletedAt` set, so preview, activate and retry refuse it at once. Runs under the game's row lock, like activate. The live build, or one `QUEUED`, `SCANNING` or `PROCESSING`, gets `409 INVALID_STATE_TRANSITION` (cancel it first); a build of another game `404`. Queues `delete-build-files` after the commit; if the queue cannot be reached the build stays deleted and the answer is `503 SERVICE_UNAVAILABLE` (deleting again, or the next daily purge, queues it). Deleting a build already deleted queues the job again and audits nothing. `204`, audit `game_builds.deleted`. | 2 |
| GET | `/internal/preview-check` | internal | Called by the proxy for each preview request. Checks the preview token. `204` with the per-game headers and `X-Zappyo-Preview-Prefix`, the storage folder to serve (`games/{gameKey}/builds/{buildId}`, or `submissions/{submissionId}/builds/{buildId}` for a token of kind `submission`: a clean game ZIP with a `READY` preview whose files exist, a submission not rejected, expired or converted, an active admin), or `403`. The prefix was added in P6-BE-09. | 2, 6 |
| POST | `/internal/submissions/{submissionId}/scan-finished` | internal | Called by `scan-submission-file` after it saved a file's result (P6-BE-06). Once no file is `PENDING` or `SCANNING`, moves a `SCANNING` submission to `REJECTED` (a file `UNSAFE`: system reason, `staff-submission-auto-rejected` to each staff address, no developer email) or `PENDING_REVIEW` (`staff-new-submission` to each staff address). Otherwise, or a second time, it changes nothing. `200 SubmissionScanFinishedSchema` (`{ status }`), `404`, or `403`. | 6 |
| POST | `/internal/submissions/requeue-stuck-scans` | internal | Called by the worker's `requeue-stuck-submission-scans` every 5 minutes: queues `scan-submission-file` again for files of a `SCANNING` submission left `PENDING` or `SCANNING` for 10 minutes, and finishes submissions whose files are all done but whose finish call never came. `200 RequeuedSubmissionScansSchema` (`{ requeuedFiles, finishedSubmissions }`), or `403`. | 6 |
| GET | `/internal/game-origin-check` | internal | Called by the proxy for HTML documents on the game domain. Says whether the game may be served and which per-game headers to add. `204` or `403`. | 2 |
| POST | `/internal/publish-scheduled` | internal | Called by the worker every minute: publishes the scheduled games whose time has come ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)). `200` with `{ published, skipped }`, or `403`. | 2 |
| POST | `/internal/pages/publish-scheduled`, `/internal/blog/posts/publish-scheduled` | internal | Called by the worker's `publish-scheduled-content` every minute: publishes the CMS pages or blog posts still `SCHEDULED` whose time has come, at most 50 a run, with the publish button's change, audit entry (`pages.published` or `blog_posts.published` with no admin and `scheduled: true`) and website refresh, sent once for the run. A page or post changed meanwhile is left for the next run. `200` with `{ published }`, or `403`. Built (P4-BE-09). | 4 |
| POST | `/internal/external-url-checks` | internal | Called by the worker's daily `check-external-urls`: queues one `check-external-url` job per published external game with an address. `200` with `{ queued }`, or `403`. | 2 |
| POST | `/internal/purge-binned-games` | internal | Called by the worker's daily `purge-soft-deleted` (P7-BE-12): deletes forever, with the rules of the admin's `delete-forever` ([BE-0012](./decisions/BE-0012-delete-forever-queues-the-file-job-first.md)), up to 50 games that have been in the bin longer than `GAME_BIN_RETENTION_DAYS` (30), oldest first; the audit entry `games.deleted_forever` has no admin. A game restored and binned again meanwhile, or with a build or upload still running, or whose file job cannot be queued, is skipped until the next run. `200 PurgedBinnedGamesSchema` (`{ deleted, skipped }`), or `403` ([BE-0031](./decisions/BE-0031-administration-jobs-and-feature-flags.md)). | 7 |
| POST | `/internal/purge-inactive-builds` | internal | Called by the worker's daily `purge-inactive-builds`: deletes, with the rules of the admin's delete, the `READY` inactive builds beyond the newest `keptInactiveBuilds` of each game that are at least `inactiveBuildMinAgeDays` old (games in the bin are left alone), and queues `delete-build-files` again for every build deleted in the last two days. `200` with `{ deleted }`, or `403`. | 2 |
| POST | `/internal/requeue-stuck-builds` | internal | Called by the worker's `requeue-stuck-builds` every 5 minutes: queues `process-build` again for every build still `QUEUED` 5 minutes after its last change (a waiting or running job is kept), and for every build `SCANNING` or `PROCESSING` unchanged for 90 minutes (any existing job is kept). `200` with `{ requeued }`, or `403`. | 2 |
| POST | `/internal/external-url-checks/{gameId}` | internal | Called by the worker's `check-external-url`: checks the game's saved URL again and saves the result without moving `updatedAt`. It counts failures in a row (`games.external_check_failures`: `VALID` sets it to 0, as does a new address through `PUT …/external-source`); a **published** game at 3 or more gets the `staff-external-game-failing` email queued after the commit to each staff address, deduplicated per game and day (P6-BE-15). `200` with `{ externalCheckStatus }` (`null` when the game was not checked: not external, no URL, in the bin, unknown, or the URL changed during the check), or `403` (the secret is checked before the id). | 2 |

## categories

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/categories` | public | Visible categories as a tree: flat, in tree order, each with `parentSlug`, `depth`, hue, icon, featured and indexable flags and `gamesCount` (published games the public sees, [BE-0014](./decisions/BE-0014-public-catalogue-counts-and-category-tree.md)). A category under a hidden parent is hidden too. `Cache-Control: public, max-age=300`. | 3 |
| GET | `/v1/categories/{slug}` | public | One visible category: the list item's fields plus description, banner and `ancestors` (for breadcrumbs); `404` when hidden, deleted, under a hidden parent or unknown. `faqs`: the category's visible FAQ groups (P4-BE-10); the `seo` block came with P4-BE-02. Phase 7 adds the category's `id` for `category_view` (FE-0031). `Cache-Control: public, max-age=300`. | 3, 4, 7 |
| GET | `/v1/admin/categories` | `categories.manage` or `games.view` | All categories (at most 500) as a tree: flat, in tree order, each with `parentId` and `depth`. `games.view` reads it too, for the game table's category filter and the game editor's category picker (`CATEGORY_TREE_PERMISSIONS`; the route is `authenticated` and the service checks). | 2 |
| POST | `/v1/admin/categories` | `categories.manage` | Create. `descriptionHtml` is sanitised on save, here and on change (backend security.md section 1). | 2 |
| GET | `/v1/admin/categories/{categoryId}` | `categories.manage` | One category. Like every admin category answer, it gives the icon and banner as media summaries (`icon`, `banner`: id, public URL, size, alt text, or `null`) next to their ids. | 2 |
| PATCH | `/v1/admin/categories/{categoryId}` | `categories.manage` | Edit, move under another parent (`CATEGORY_TOO_DEEP` beyond three levels, `CATEGORY_CYCLE` under its own subcategory), toggle visibility or featured. | 2 |
| PUT | `/v1/admin/categories/order` | `categories.manage` | Save order within a parent. | 2 |
| POST | `/v1/admin/categories/{categoryId}/merge` | `categories.manage` | Merge into another category: its games move there and it is deleted (`CATEGORY_HAS_CHILDREN` while it has subcategories). The redirect is added from P4-BE-03. | 2 |
| DELETE | `/v1/admin/categories/{categoryId}` | `categories.manage` | Delete. Refused with `CATEGORY_HAS_GAMES` unless a target is given (`?targetCategoryId=`), and with `CATEGORY_HAS_CHILDREN` while it has subcategories. | 2 |

## tags

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/tags` | public | Visible tags with `gamesCount`, paginated; `sort` by `gamesCount` (default `-gamesCount`) or `name`. `?category=<slug>` lists only the tags of that category's public games, counted there (the category page's tag pills; empty for a hidden or unknown category) ([BE-0014](./decisions/BE-0014-public-catalogue-counts-and-category-tree.md)). `Cache-Control: public, max-age=60`. | 3 |
| GET | `/v1/tags/{slug}` | public | One visible tag: name, description, indexable flag, `gamesCount`, and (Phase 4) its `seo` block; `404` when hidden, deleted or unknown. `Cache-Control: public, max-age=60`. | 3, 4 |
| GET | `/v1/admin/tags` | `tags.manage` or `games.edit` | List and search tags (`q` matches name or slug; `sort` by `name`, `gamesCount` or `createdAt`). `games.edit` reads it too, for the game editor's tag input (`TAG_LIST_PERMISSIONS`; the route is `authenticated` and the service checks). | 2 |
| GET | `/v1/admin/tags/{tagId}` | `tags.manage` | One tag, as the list gives it: for a link to a tag's edit dialog when the tag is not on the current page (P4-AD-06). | 4 |
| POST | `/v1/admin/tags` | `tags.manage` | Create. | 2 |
| PATCH | `/v1/admin/tags/{tagId}` | `tags.manage` | Edit. | 2 |
| POST | `/v1/admin/tags/{tagId}/merge` | `tags.manage` | Merge into another tag: each game keeps the target once and this tag is deleted. The redirect is added from P4-BE-03. | 2 |
| DELETE | `/v1/admin/tags/{tagId}` | `tags.manage` | Delete; the tag is taken off every game. | 2 |

## media

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/admin/media` | `media.manage`, `games.edit`, `categories.manage` or `collections.manage` (the route asks for a full session and the service checks; the picker inside a form needs only the form's permission) | Media library. Filters: kind, status, search (title, alt text, file name). Sorts: `createdAt`, `title`, `sizeBytes`. `url` is the widest WebP variant on the assets host, `null` until processed. | 2 |
| GET | `/v1/admin/media/{mediaAssetId}` | `media.manage` | One asset with its variants and where it is used. | 2 |
| PATCH | `/v1/admin/media/{mediaAssetId}` | `media.manage` | Edit alt text and title. A new alt text refreshes the pages that show it: each public game with the file as a screenshot, and the blog and each published post with it as featured image (P4-FE-14). | 2 |
| DELETE | `/v1/admin/media/{mediaAssetId}` | `media.manage` | Delete. Refused while a game, a category, a collection (cover) or an ad campaign (image, P5-BE-05) uses the asset (`422 MEDIA_IN_USE`, `details.usage`). Hides it at once and queues `delete-media-files`, which removes its files and row. `204`. | 2 |

Media files are uploaded through the `uploads` module with purpose `MEDIA`.

The request and response schemas of every Phase 2 route are in `packages/validation/src/` (`categories/`,
`tags/`, `media/`, `games/`, `game-builds/`, `uploads/`), built in P2-BE-02. Request bodies are strict: an
unknown key is a `400`.

## collections

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/collections` | public | Published collections, newest first (`publishedAt`), paginated, with the live count of public games and the cover URL. `public, max-age=60`. | 3 |
| GET | `/v1/collections/{slug}` | public | One published collection: `{ data: { …, gamesCount, games }, meta }`, where `games` is one page of game tiles in the admins' order (games the public cannot see left out) and `meta` pages them. A draft or deleted collection is `404`. Phase 4 adds `data.seo`. `public, max-age=60`. | 3, 4 |
| GET | `/v1/admin/collections` | `collections.manage` | List. Filters: `q` (title, slug), `status`. Sorts: `title`, `createdAt`, `updatedAt` (default `-updatedAt`). | 3 |
| POST | `/v1/admin/collections` | `collections.manage` | Create (`DRAFT` unless sent `PUBLISHED`; slug from the title when not given; `409 SLUG_TAKEN`). | 3 |
| GET | `/v1/admin/collections/{collectionId}` | `collections.manage` or `seo.manage` | One collection with its whole game list; each game has `isVisibleToPlayers`. An SEO Manager reads it to see the editor read only beside its SEO card (decision 0025 point 3; the route is `authenticated` and the handler checks, P4-AD-02). | 3, 4 |
| PATCH | `/v1/admin/collections/{collectionId}` | `collections.manage` | Edit, with the `updatedAt` read (`409 STALE_UPDATE`). The first publication sets `publishedAt`, which is then kept. | 3 |
| PUT | `/v1/admin/collections/{collectionId}/games` | `collections.manage` | Replace the ordered game list (at most 200, no repeats, with `updatedAt`). Games must exist and not be in the bin (`400`). | 3 |
| DELETE | `/v1/admin/collections/{collectionId}` | `collections.manage` | Delete (soft). `204`. | 3 |

Rules: [BE-0016](./decisions/BE-0016-collection-rules.md). Contracts: `packages/validation/src/collections/`.

## homepage

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/homepage` | public | Visible sections in order, each resolved to what the website draws (`{ data: [...] }`, a union on `type`: game tiles, categories, text or, for `RECENTLY_PLAYED` and `FAVORITES`, only `limit`). A section with nothing to show is left out. Built in a fixed number of queries. `public, max-age=60`. | 3 |
| GET | `/v1/admin/homepage/section-types` | `homepage.manage` | Every section type with `hasGames`, `allowsManualGames`, `isPerVisitor` and its default settings (`null` when a field must be chosen). | 3 |
| GET | `/v1/admin/homepage/sections` | `homepage.manage` | All sections in order, with settings and hand-picked games (each with `isVisibleToPlayers`). | 3 |
| POST | `/v1/admin/homepage/sections` | `homepage.manage` | Create a section at the end; `settings` are checked against the type and get its defaults; the key is made from the title. At most 40 sections (`422`). | 3 |
| PATCH | `/v1/admin/homepage/sections/{sectionId}` | `homepage.manage` | Edit title, type, settings, visibility, with the `updatedAt` read (`409 STALE_UPDATE`). A new type without settings starts from its defaults. | 3 |
| PUT | `/v1/admin/homepage/sections/order` | `homepage.manage` | Save section order: every section, once (`400` otherwise). | 3 |
| PUT | `/v1/admin/homepage/sections/{sectionId}/games` | `homepage.manage` | Replace the hand-picked game list (at most 48, with `updatedAt`); only `MANUAL` and the types with `source` (`400` for others). Games must exist and not be in the bin. | 3 |
| DELETE | `/v1/admin/homepage/sections/{sectionId}` | `homepage.manage` | Delete. `204`. | 3 |

Rules: [BE-0017](./decisions/BE-0017-homepage-section-rules.md). Contracts: `packages/validation/src/homepage/`
(`HOMEPAGE_SECTION_SETTINGS` holds each type's settings).

## search

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/search` | public (rate limited, `search`) | Public games matching `q` (trimmed, at most 100 characters; words, "phrases", `or`, `-excluded`), best match first: text rank, then popularity, then the Popular order. Paginated game tiles (`listOf`). A missing or blank `q` gives an empty page; a longer one or control characters `400` ([BE-0015](./decisions/BE-0015-search-query-rules.md)). `Cache-Control: public, max-age=60`. | 3 |
| GET | `/v1/search/suggestions` | public (rate limited, `search`) | Up to 8 game tiles whose title is close to `q` (a prefix or one typo still matches), closest first; none for fewer than 2 characters. `Cache-Control: public, max-age=60`. | 3 |

## player-auth

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| POST | `/v1/auth/register` | public (rate limited, `register`; also per email; bot check from P6-PL-03: `botCheckToken`, `403 BOT_CHECK_FAILED`) | Create a player account and email a 24-hour confirmation link. `202` with the same message whether the email is new or used; a used email gets a "you already have an account" email instead ([BE-0020](./decisions/BE-0020-player-account-rules.md)). Does not log in. `403 REGISTRATION_CLOSED` when the `registration` setting is off. | 3 |
| POST | `/v1/auth/verify-email` | public | Confirm the email with the token from the link (single use; `400 INVALID_TOKEN` when used or expired). `204`. | 3 |
| POST | `/v1/auth/verify-email/resend` | player (rate limited, `email-resend`) | Email a new confirmation link; older links stop working. Nothing is sent when the email is confirmed. `204`. | 3 |
| POST | `/v1/auth/login` | public (rate limited, `player-login`; also per email) | Log in: sets `__Host-zappyo_session` and answers the player and the CSRF token. One `401 INVALID_CREDENTIALS` for every failure. Unconfirmed accounts may log in. Ends the session the browser already had. | 3 |
| POST | `/v1/auth/logout` | player or nobody | End this session (if any) and clear the cookie. `204`. | 3 |
| POST | `/v1/auth/logout-everywhere` | player | End every session of the player and clear the cookie. `204`. | 3 |
| GET | `/v1/auth/session` | public | Current player (`id`, `email`, `displayName`, `isEmailVerified`, `preferences`) and the CSRF token, or `null` for both. `no-store`. | 3 |
| POST | `/v1/auth/password/forgot` | public (rate limited, `password-reset`; also per email) | Email a 30-minute reset link to an active account. The same answer for every email. | 3 |
| POST | `/v1/auth/password/reset` | public (rate limited, `player-login`) | Set a new password with the token (single use); confirms the email and ends every session. `204`. | 3 |
| PATCH | `/v1/auth/account` | player | Change `displayName`, `preferences` (`{ theme: 'dark' \| 'light' }`; only the keys sent change), or both. Answers the player; every open session of the player sees the change on its next request ([BE-0024](./decisions/BE-0024-player-account-settings-and-deletion.md)). | 3 |
| POST | `/v1/auth/password/change` | player (rate limited, `player-login`) | Change password: needs the current one (`401 INVALID_CREDENTIALS`), ends my other sessions and gives this one a new token (new cookie). `204`. | 3 |
| DELETE | `/v1/auth/account` | player (rate limited, `player-login`) | Delete my account and all of my data: `{ password }` (`401 INVALID_CREDENTIALS` when wrong). Ends every session, removes favorites, votes, play history and saved progress, lowers the game counters, deletes the account; the email can register again. `204`, cookie cleared. | 3 |

## player-library

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/me/favorites` | player (confirmed email) | My favorite public games, newest first, as game tiles (`listOf`). `403 EMAIL_NOT_VERIFIED` until the email is confirmed ([BE-0021](./decisions/BE-0021-player-library-rules.md)). Still answers while the `favorites` feature is off, so a player keeps seeing what was saved ([BE-0031](./decisions/BE-0031-administration-jobs-and-feature-flags.md)). | 3 |
| PUT | `/v1/me/favorites/{slug}` | player (confirmed email) | Add a favorite; again changes nothing. `404` for a game players cannot see; `422 FAVORITES_LIMIT` past 1,000. `204`. `403 FEATURE_DISABLED` while the `favorites` feature is off (P7-BE-11). | 3 |
| DELETE | `/v1/me/favorites/{slug}` | player (confirmed email) | Remove a favorite; one that is not there changes nothing. `204`. `403 FEATURE_DISABLED` while the `favorites` feature is off. | 3 |
| POST | `/v1/me/favorites/sync` | player (confirmed email) | Merge the browser's favorites (`{ slugs }`, up to 200; unknown and hidden games ignored) and answer every favorite slug. `403 FEATURE_DISABLED` while the `favorites` feature is off. | 3 |
| GET | `/v1/me/recently-played` | player | My recently played public games, newest first, with `playedAt` (at most 50). | 3 |
| POST | `/v1/me/recently-played/sync` | player | Merge plays (`{ plays: [{ slug, playedAt }] }`: the browser's list after login, or one new play); each game keeps its latest time; answers the list. | 3 |
| GET | `/v1/games/{slug}/rating` | public (reads the player session) | `{ data: { myVote, summary } }`: this voter's vote (`1`, `-1` or `null`) and `{ likes, dislikes, likePercent }`, or `null` below `ratingMinimumVotes` (settings group `player`). Sets no cookie. `404` for a game players cannot see ([BE-0022](./decisions/BE-0022-ratings-and-the-anonymous-voter.md)). `403 FEATURE_DISABLED` while the `ratings` feature is off, like `PUT` and `DELETE` (P7-BE-11); the game's rating summary in the public game data stays. | 3 |
| PUT | `/v1/games/{slug}/rating` | public (rate limited, `rating`) | Set or change the vote: `{ value: 1 }` (like) or `{ value: -1 }` (dislike). A player votes as the player; a visitor gets the `__Host-zappyo_voter` cookie with their first vote. One vote per voter per game. Same answer as `GET`. | 3 |
| DELETE | `/v1/games/{slug}/rating` | public (rate limited, `rating`) | Take back the vote; none changes nothing. Same answer as `GET`. A request with both a player session and a voter cookie first moves the visitor's votes to the player (the player's own vote wins) and clears the cookie. | 3 |
| GET | `/v1/me/progress/{slug}` | player (confirmed email) | `{ data: { data, savedAt } }`: my save for this game, both `null` when there is none. Only public games with the `PROGRESS` capability: `422 PROGRESS_NOT_SUPPORTED` for another public game, `404` for a game players cannot see ([BE-0023](./decisions/BE-0023-saved-progress-rules.md)). | 3 |
| PUT | `/v1/me/progress/{slug}` | player (confirmed email) | Save progress: `{ data }`, any JSON, replacing the last save; `null` clears it. At most `progressMaxBytes` bytes of JSON text (settings group `player`), otherwise `413 PAYLOAD_TOO_LARGE` and nothing changes. Same answer as `GET`. | 3 |

Anonymous visitors keep favorites and recently played in the browser only. No endpoint is called for them.

## seo

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/seo/settings` | public | `canonicalOrigin`, the verification codes, the default social image URL and `staticRoutes`: the final `seo` values of each fixed page (`home`, `games`, `new-games`, `popular-games`, `trending-games`, `faq`, `blog`, `contact-us` since P6-FE-07). Cached in Redis; `public, max-age=300`. | 4 |
| GET | `/v1/seo/redirects/resolve` | public | Given `path` (normalised: lower case, no trailing slash, no doubled `/`; `?` and `#` refused with `400`), `{ data: { toPath, statusCode } }`, or `{ data: null }` when it has no redirect. Used by the website on a 404. Cached in Redis per path, misses too; `public, max-age=60`. A found redirect's hit is counted after the answer is sent (not awaited; a failure is only logged); the website caches each answer, so the count is website lookups. | 4 |
| GET | `/v1/seo/sitemap` | public | Sitemap index data: `{ data: { sitemaps: [{ type, count, pages, lastModified }] } }`, one row per type in the order `static`, `games`, `categories`, `tags`, `collections`, `pages`, `blog`; `pages` is the number of files (`SITEMAP_PAGE_SIZE`, 5,000 URLs each), `lastModified` the latest change of a listed item. `public, max-age=300`. | 4 |
| GET | `/v1/seo/sitemap/{type}` | public | One file: `?page=` (from 1), `{ data: [{ path, lastModified, imageUrl }], meta }`, at most 5,000 entries. Only items the public sees **and** that may be indexed: games by the public game rule and `is_indexable`, newest first, with the thumbnail as `imageUrl`; visible, indexable categories and tags with at least the settings' minimum games; published, indexable collections, pages and posts. `static` lists the fixed pages (home, `/games`, the new, popular and trending lists, `/faq`, `/blog`, `/contact-us`) and the blog categories with a published post. Paths come from `publicPaths`; the website adds the canonical origin. A page past the last file is `404`; an unknown type `400`. | 4 |
| GET | `/v1/seo/robots` | public | `{ data: { disallow, sitemapPath } }`: `ROBOTS_ALWAYS_DISALLOWED` (the personal and account pages, `/internal/`, `/api/`, `/admin/`, `/preview/`; not `/search`), then the `seo` settings' `robotsDisallowedPaths`, without duplicates; `sitemapPath` is `/sitemap.xml`. The website disallows everything outside production itself. | 4 |
| GET | `/v1/admin/seo/sitemap` | `seo.manage` | The same index as `GET /v1/seo/sitemap`, for the admin panel's sitemap status (P4-AD-05): not cached, and open in maintenance mode. | 4 |
| GET | `/v1/admin/seo/settings` | `seo.manage` | The `seo` settings group as `AdminSeoSettingsSchema` (decision 0026): title templates, default description, the default social image as `defaultSocialImageMediaId` plus its `MediaAssetSummary` (`defaultSocialImage`; the stored key is never sent), canonical origin, verification codes, trusted link hosts, the category and tag minimum games to index, extra robots paths; `site` (site name and tagline, for the template examples) and `updatedAt`. A settings manager can also reach the stored group, with its key, through `/v1/admin/settings/seo`. | 4 |
| PUT | `/v1/admin/seo/settings` | `seo.manage` | Save the whole group (`SaveAdminSeoSettingsBodySchema`, with `defaultSocialImageMediaId`; the API stores the key of the image's widest WebP variant and refuses an image not processed yet on `values.defaultSocialImageMediaId`). Stale check, audit `settings.updated`; refreshes the `settings` and `seo` tags. The trusted link hosts apply to rich text saved afterwards. | 4 |
| GET | `/v1/admin/seo/metadata/{entityType}/{entityId}` | session; `seo.manage` or the item's edit permission (checked in the service, [0025](../decisions/0025-phase-4-seo-and-content-rules.md)) | One page's overrides, its own index switch, a game's `SOCIAL` image, `preview` (the values the public gets now), `defaults` (the values with every field left empty: the template filled with the item's own title, its own description or the site default; the admin form's hints and search preview, P4-AD-01) and `warnings` (title over 60 characters, description over 155 or under 50). `entityType`: `game`, `category`, `tag`, `collection`, `page`, `blog-post` (item UUID) or `static-route` (route key, `seo.manage` only). Unknown or deleted items are `404`. | 4 |
| PUT | `/v1/admin/seo/metadata/{entityType}/{entityId}` | as `GET` | Save the overrides (empty text means "use the default"), `isIndexable` (not for fixed pages) and, for a game, `socialImageMediaId`; `updatedAt` is the overrides' (`null` while none exist), else `409 STALE_UPDATE`. Images must be library images (`400`). Audit `seo.metadata_saved`. Refreshes the item's page while the public sees it, plus its list and `seo` when the index switch changed; fixed pages refresh `seo`. | 4 |
| GET | `/v1/admin/seo/reports/missing-metadata` | `seo.manage` | The stored rows of the last build (P4-BE-05), paginated, filters `entityType` and `problem`. Public, indexable games, categories, tags, collections, pages and posts with: `title` `TOO_LONG` (the final title over 60 characters), `description` `MISSING` (no override and no text of its own; categories and tags always have their generated sentence) or `TOO_LONG` (an override over 155 characters), `socialImage` `MISSING` (no override image, no image of its own, no site default). Each row: `id`, `reportType`, `entityType`, `entityId`, `name` (the item's current name, `null` once gone), `field`, `problem`, `linkPath` (`null`), `checkedAt`. | 4 |
| GET | `/v1/admin/seo/reports/broken-links` | `seo.manage` | The same shape for links to this site in public content (game content fields, category and collection descriptions, pages, posts, visible FAQ answers): a path or a full address on the website's origin or the canonical origin, read without query, fragment or trailing slash. `problem` `UNPUBLISHED` (the item exists but the public cannot see it) or `NOT_FOUND`; a path with a redirect is not broken. `field` names the HTML field, or `faq:{faqId}` for an FAQ answer, whose row belongs to the FAQ's game or category, else `STATIC_ROUTE` with the FAQ group's id. | 4 |
| GET | `/v1/admin/seo/reports/status` | `seo.manage` | `{ lastCheckedAt, missingMetadataCount, brokenLinkCount }` of the last build (`null` and zeros before the first). | 4 |
| POST | `/v1/admin/seo/reports/check` | `seo.manage` | Queue `build-seo-reports` now (one at a time: a fixed job id; a finished one is replaced). `202 { data: { queued: true } }`; the panel watches `status` for a newer `lastCheckedAt`. | 4 |
| POST | `/internal/seo/reports/build` | internal secret | Not public API (BE-0010): builds both reports and replaces the stored rows and the run record in one transaction, so a second build gives the same rows. `{ data: { missingMetadata, brokenLinks } }`. | 4 |
| GET | `/v1/admin/redirects` | `redirects.manage` | List redirects, newest first, paginated: `q` (part of either path), `source` (`automatic` or `manual`). Each: `id`, `fromPath`, `toPath`, `statusCode` (`301` or `302`), `source`, `hitCount`, `lastHitAt`, `createdAt`, `updatedAt`. | 4 |
| POST | `/v1/admin/redirects` | `redirects.manage` | Create `{ fromPath, toPath, statusCode }` (`statusCode` defaults to `301`; paths normalised as for resolve). A target that redirects on is replaced by its final target (A→B with B→C is stored A→C), and redirects that pointed at `fromPath` move to that target. `422 REDIRECT_LOOP` when the target leads back to `fromPath`; `409 REDIRECT_FROM_LIVE_PAGE` when the public sees a page at `fromPath` (a fixed page, a public game, a visible category or tag, a published collection, page or post, a blog category); `409 ALREADY_EXISTS` when another redirect starts there. Audit `redirects.created`; refreshes `seo`. `201`. | 4 |
| PATCH | `/v1/admin/redirects/{redirectId}` | `redirects.manage` | Edit: the whole form `{ fromPath, toPath, statusCode, updatedAt }` with the same rules, else `409 STALE_UPDATE`. An automatic redirect becomes manual. Audit `redirects.updated`; refreshes `seo`. | 4 |
| DELETE | `/v1/admin/redirects/{redirectId}` | `redirects.manage` | Delete. Audit `redirects.deleted`; refreshes `seo`. `204`. | 4 |

## pages

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/pages/{slug}` | public | One published CMS page: `{ data: { slug, title, contentHtml, templateKey, isIndexable, publishedAt, updatedAt, seo } }` (sanitised HTML; `seo` from `pageSubject` and the page's override). A draft, unpublished or deleted page is `404`. `public, max-age=60`. Built (P4-BE-06). | 4 |
| GET | `/v1/admin/pages` | `pages.manage` | List: `?q=` (title or slug), `?status=`, `?sort=` (`title`, `createdAt`, `updatedAt`; default `-updatedAt`), paged; `?deleted=only` lists the bin instead (newest moved first by `-updatedAt`, P8-BE-15). Each row has `showInHeader`, `showInFooter`, `needsLegalReview`, `isIndexable`, `deletedAt` (`null` outside the bin) and `updatedBy` (the author of the latest revision, `{ id, displayName }` or `null`). | 4 |
| POST | `/v1/admin/pages` | `pages.manage` | Create a draft: `title`, optional `slug` (else from the title), `contentHtml` (sanitised), `contentJson` (the editor's document, an object or `null`), `showInHeader`, `showInFooter`, `isIndexable`. A slug in `RESERVED_SLUGS` is `400`; a slug in use `409 SLUG_TAKEN`. Saves revision 1; removes an automatic redirect from the path. Audit `pages.created`. `201`. | 4 |
| GET | `/v1/admin/pages/{pageId}` | `pages.manage` or `seo.manage` | One page with `contentHtml`, `contentJson` and `revisionNumber` (the latest). An SEO Manager reads it to see the page beside its SEO card, read only (P4-AD-09, decision 0025 point 3); the route is `authenticated` and checks either permission. | 4 |
| PATCH | `/v1/admin/pages/{pageId}` | `pages.manage` | Edit any create field, and `needsLegalReview: false` to clear the mark; never the status. `updatedAt` as loaded, else `409 STALE_UPDATE`. Saves a revision. A published page's new slug leaves a `301` from the old path. Audit `pages.updated`. | 4 |
| POST | `/v1/admin/pages/{pageId}/publish` | `pages.manage` | Publish now: `{ updatedAt, confirmLegalReviewPending? }`. A page still marked `needsLegalReview` is `409 LEGAL_REVIEW_PENDING` unless `confirmLegalReviewPending: true`; an already published page is `409 INVALID_STATE_TRANSITION`. The first publication sets `publishedAt`. Audit `pages.published`. | 4 |
| POST | `/v1/admin/pages/{pageId}/schedule` | `pages.manage` | Publish at a set time: `{ updatedAt, publishAt, confirmLegalReviewPending? }`. `publishAt` must be in the future (`400`); a published page is `409 INVALID_STATE_TRANSITION` (unpublish it first); a page marked `needsLegalReview` needs the confirmation, as for publish. The page becomes `SCHEDULED` with `scheduledPublishAt`; publish now and unpublish clear the time. Audit `pages.scheduled`. Nothing on the website changes until the worker publishes it. Built (P4-BE-09). | 4 |
| POST | `/v1/admin/pages/{pageId}/unpublish` | `pages.manage` | `{ updatedAt }`. A published or scheduled page becomes `UNPUBLISHED` (`publishedAt` kept); any other is `409 INVALID_STATE_TRANSITION`. Audit `pages.unpublished`. | 4 |
| POST | `/v1/admin/pages/{pageId}/preview-token` | `pages.manage` | Token to preview the page on the website, whatever its status: `{ data: { token, expiresAt } }`, valid 15 minutes, `no-store`. Audit `pages.preview_issued` (status and expiry; never the token). A deleted page is `404`. Built (P4-BE-07). | 4 |
| GET | `/v1/admin/pages/{pageId}/revisions` | `pages.manage` | Revision history, newest first, paged: `{ id, revisionNumber, title, createdAt, createdBy }`. | 4 |
| GET | `/v1/admin/pages/{pageId}/revisions/{revisionId}` | `pages.manage` | One revision with its `contentHtml` and `contentJson`, to view or compare (P4-AD-10). | 4 |
| POST | `/v1/admin/pages/{pageId}/revisions/{revisionId}/restore` | `pages.manage` | `{ updatedAt }`. Copies the revision's title and content (sanitised again) onto the page and saves that as a new revision. A revision of another page is `404`. Audit `pages.revision_restored`. | 4 |
| DELETE | `/v1/admin/pages/{pageId}` | `pages.manage` | Move to the bin (soft delete): the slug is free again; the menu items that link to it and its SEO report rows go (a database trigger); its revisions and SEO override stay for a restore ([BE-0043](./decisions/BE-0043-pages-and-posts-keep-their-rows-in-the-bin.md)). Audit `pages.deleted`. `204`. | 4 |
| POST | `/v1/admin/pages/{pageId}/restore` | `pages.manage` | Take a page out of the bin as a `DRAFT` with no schedule (it was off the website), with its revisions and SEO override; removes an automatic redirect from its path. `409 SLUG_TAKEN` (and nothing changes) when a live page uses the slug now or the website reserved it; `409 INVALID_STATE_TRANSITION` when the page is not in the bin; `404` when there is none. Audit `pages.restored` (before and after). Refreshes what the delete refreshed, and `seo`. Built (P8-BE-15). | 8 |
| GET | `/v1/preview/pages/{pageId}` | preview token | The page as it is now for the website's preview mode: `?token=` (required, else `400`); `{ data: { …the public page, status, publishedAt (or `null`) } }`. The token must be valid, unexpired and for this page, and its admin still active with `pages.manage`, else `403 FORBIDDEN`; a deleted page `404`. Always `Cache-Control: no-store`. A visitor route: no session, closed in maintenance mode. Built (P4-BE-07). | 4 |

## blogs

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/blog/posts` | public | Published posts, newest first (`publishedAt`), paged: `?category=` and `?tag=` (slugs). Each card: `slug`, `title`, `excerpt`, `featuredImageUrl` and `featuredImageAltText`, `author` and `category` (`{ slug, name }` or `null`), `readingTimeMinutes`, `publishedAt`. `public, max-age=60`. Built (P4-BE-08). | 4 |
| GET | `/v1/blog/posts/{slug}` | public | One published post: the card fields, `contentHtml`, `tableOfContents` (`[{ level, text, anchor }]`, `h2`–`h4`), `author` with `bio` and `avatarUrl`, `tags`, `relatedPosts` (the published posts of the manual list in its order, else the newest published posts of the same category; at most three), `isIndexable`, `updatedAt` and the `seo` block. A draft, scheduled, unpublished or deleted post is `404`. `public, max-age=60`. Built (P4-BE-08). | 4 |
| GET | `/v1/blog/categories` | public | The blog categories with at least one published post, in their `sortOrder` then name: `{ slug, name, description, postsCount }` (published posts). `public, max-age=60`. Built (P4-BE-08). | 4 |
| GET | `/v1/blog/categories/{slug}` | public | One blog category for `/blog/category/{slug}`, also when it has no published post yet (`postsCount: 0`); unknown `404`. `public, max-age=60`. Built (P4-BE-08). | 4 |
| GET | `/v1/admin/blog/posts` | `blog.manage` | List: `?q=` (title or slug), `?status=`, `?blogCategoryId=`, `?blogTagId=`, `?authorId=`, `?sort=` (`title`, `createdAt`, `updatedAt`, `publishedAt`; default `-updatedAt`; never-published posts last by `publishedAt`), paged; `?deleted=only` lists the bin instead (newest moved first by `-updatedAt`, P8-BE-15). Each row has the featured image, `author` and `category`, `readingTimeMinutes`, `deletedAt` (`null` outside the bin) and `updatedBy` (the latest revision's admin). Built (P4-BE-08). | 4 |
| POST | `/v1/admin/blog/posts` | `blog.manage` | Create a draft: `title`, optional `slug` (else from the title; never `category` or `page`), `excerpt`, `contentHtml` (sanitised), `contentJson`, `featuredMediaId` (a library image), `authorId`, `blogCategoryId`, `tagIds` (at most 20), `relatedPostIds` (at most 6, in order; existing posts, not itself), `isIndexable`. The reading time (200 words a minute, at least 1) and the table of contents are calculated from the cleaned HTML. Saves revision 1; audit `blog_posts.created`; an unknown reference is `400`, a taken slug `409 SLUG_TAKEN`. `201`. Built (P4-BE-08). | 4 |
| GET | `/v1/admin/blog/posts/{postId}` | `blog.manage` or `seo.manage` | One post with `contentHtml`, `contentJson`, `tableOfContents`, `tags`, `relatedPosts` (the manual list with each post's status) and `revisionNumber`. An SEO Manager reads it to see the post beside its SEO card, read only (decision 0025 point 3, fixed in P8); the route is `authenticated` and checks either permission. Built (P4-BE-08). | 4 |
| PATCH | `/v1/admin/blog/posts/{postId}` | `blog.manage` | Edit any create field; never the status. `updatedAt` as loaded, else `409 STALE_UPDATE`. Saves a revision; a published post's new slug leaves a `301` (P4-BE-03). Audit `blog_posts.updated`. Built (P4-BE-08). | 4 |
| POST | `/v1/admin/blog/posts/{postId}/publish` | `blog.manage` | Publish now: `{ updatedAt }`. The first publication sets `publishedAt`. A published post is `409 INVALID_STATE_TRANSITION`. Audit `blog_posts.published`. Built (P4-BE-08). | 4 |
| POST | `/v1/admin/blog/posts/{postId}/schedule` | `blog.manage` | Publish at a set time: `{ updatedAt, publishAt }`, with the page rules (future time, not a published post); audit `blog_posts.scheduled`. Built (P4-BE-09). | 4 |
| POST | `/v1/admin/blog/posts/{postId}/unpublish` | `blog.manage` | `{ updatedAt }`. A published or scheduled post becomes `UNPUBLISHED` (`publishedAt` kept); any other is `409 INVALID_STATE_TRANSITION`. Audit `blog_posts.unpublished`. Built (P4-BE-08). | 4 |
| POST | `/v1/admin/blog/posts/{postId}/preview-token` | `blog.manage` | Token to preview the post on the website, whatever its status: `{ data: { token, expiresAt } }`, valid 15 minutes, `no-store`. Audit `blog_posts.preview_issued` (never the token). Built (P4-BE-08). | 4 |
| GET | `/v1/admin/blog/posts/{postId}/revisions` | `blog.manage` | Revision history, newest first, paged: `{ id, revisionNumber, title, createdAt, createdBy }`. Built (P4-BE-08). | 4 |
| GET | `/v1/admin/blog/posts/{postId}/revisions/{revisionId}` | `blog.manage` | One revision with its `contentHtml` and `contentJson`. Built (P4-BE-08). | 4 |
| POST | `/v1/admin/blog/posts/{postId}/revisions/{revisionId}/restore` | `blog.manage` | `{ updatedAt }`. Copies the revision's title and content (sanitised again, reading time and table of contents recalculated) onto the post and saves that as the newest revision. Audit `blog_posts.revision_restored`. Built (P4-BE-08). | 4 |
| DELETE | `/v1/admin/blog/posts/{postId}` | `blog.manage` | Move to the bin (soft delete): the slug is free again, the post leaves every other post's manual related list and its SEO report rows go (a database trigger); its revisions, SEO override, tags and own related list stay for a restore ([BE-0043](./decisions/BE-0043-pages-and-posts-keep-their-rows-in-the-bin.md)). Audit `blog_posts.deleted`. `204`. Built (P4-BE-08). | 4 |
| POST | `/v1/admin/blog/posts/{postId}/restore` | `blog.manage` | Take a post out of the bin as a `DRAFT` with no schedule, as the page restore: `409 SLUG_TAKEN` (nothing changes) when a live post uses the slug now or the blog reserved it, `409 INVALID_STATE_TRANSITION` when it is not in the bin, `404` when there is none. Other posts' related lists do not get it back. Audit `blog_posts.restored`. Refreshes what the delete refreshed, and `seo`. Built (P8-BE-15). | 8 |
| GET, POST | `/v1/admin/blog/categories` | `blog.manage` | List (`?q=`, paged, by `sortOrder` then name, with `postsCount`: posts not deleted) and create `{ name, slug?, description, sortOrder }`. A new category takes its address back from an automatic redirect. Audit `blog_categories.created`. Built (P4-BE-08). | 4 |
| PATCH, DELETE | `/v1/admin/blog/categories/{blogCategoryId}` | `blog.manage` | Edit (with `updatedAt`; a new slug leaves a `301` from `/blog/category/{old}`, since a category page is always public) and delete. A category still used by a post that is not deleted is `422 BLOG_CATEGORY_HAS_POSTS`; deleted posts let go of it. Audit `blog_categories.updated`, `blog_categories.deleted`. Built (P4-BE-08). | 4 |
| GET, POST | `/v1/admin/blog/tags` | `blog.manage` | List (`?q=`, paged, by name, with `postsCount`) and create `{ name, slug? }`. Audit `blog_tags.created`. Built (P4-BE-08). | 4 |
| PATCH, DELETE | `/v1/admin/blog/tags/{blogTagId}` | `blog.manage` | Edit (with `updatedAt`) and delete; a deleted tag leaves every post. Audit `blog_tags.updated`, `blog_tags.deleted`. Built (P4-BE-08). | 4 |
| GET, POST | `/v1/admin/blog/authors` | `blog.manage` | List (`?q=`, paged, by name, with the avatar and `postsCount`) and create `{ name, slug?, bio, avatarMediaId (a library image), adminUserId (an existing admin) }`; a bad reference is `400`. Audit `blog_authors.created`. Built (P4-BE-08). | 4 |
| PATCH, DELETE | `/v1/admin/blog/authors/{authorId}` | `blog.manage` | Edit (with `updatedAt`) and delete. An author of a post that is not deleted is `422 BLOG_AUTHOR_HAS_POSTS`. Audit `blog_authors.updated`, `blog_authors.deleted`. Built (P4-BE-08). | 4 |
| GET | `/v1/preview/blog/posts/{postId}` | preview token | The post as it is now for the website's preview mode: `?token=` (required, else `400`); `{ data: { …the public post, status, publishedAt (or `null`) } }`. The token must be valid, unexpired and for this post (a page's token is refused), and its admin still active with `blog.manage`, else `403 FORBIDDEN`; a deleted post `404`. Always `Cache-Control: no-store`; closed in maintenance mode. Built (P4-BE-08). | 4 |

## faqs

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/faqs` | public | `?scope=GLOBAL` (the site FAQ) or `DEVELOPER` (the developer pages' FAQ); any other scope is `400`. `{ data: [{ title, faqs: [{ question, answerHtml }] }] }`: visible groups in their order, each with its visible questions in order; a group with no visible question is left out. Game and category FAQs come in the same shape as `faqs` on `GET /v1/games/{slug}` and `GET /v1/categories/{slug}`. `public, max-age=60`. Built (P4-BE-10). | 4 |
| GET | `/v1/admin/faq-groups` | `faqs.manage`, or see Purpose | Groups with every question (hidden too), by scope, then place; paginated. Filters: `scope`, `gameId`, `categoryId`. With `faqs.manage` every scope; with `games.edit` only `?gameId=` (game groups), with `categories.manage` only `?categoryId=` (category groups); anything else is `403` (decision 0025 point 3). Each group has `ownerName` (the game's title or the category's name). | 4 |
| POST | `/v1/admin/faq-groups` | `faqs.manage`, or the owner's edit permission | Create a group: `scope`, `title`, `isVisible`, and `gameId` for `GAME` or `categoryId` for `CATEGORY` (neither for the others, else `400`). A game group needs a game that exists (one in the bin too), a category group a category that is not deleted, else `400`. Goes after the other groups of its place. Audit `faq_groups.created`. `201` with the group. | 4 |
| PATCH | `/v1/admin/faq-groups/{groupId}` | as POST | Title, visibility, `sortOrder` (the place among the groups of its place) with `updatedAt` (`409 STALE_UPDATE`). The scope and owner never change. Audit `faq_groups.updated`. | 4 |
| DELETE | `/v1/admin/faq-groups/{groupId}` | as POST | Delete with its questions. Audit `faq_groups.deleted`. `204`. | 4 |
| POST | `/v1/admin/faq-groups/{groupId}/faqs` | as POST | Add a question at the end: `question`, `answerHtml` (sanitised; empty once sanitised is `400`), `isVisible`. At most 100 per group (`422 FAQ_GROUP_FULL`). Audit `faqs.created`. `201` with the whole group. | 4 |
| PATCH | `/v1/admin/faqs/{faqId}` | as POST | Question, answer (sanitised), visibility, with `updatedAt` (`409 STALE_UPDATE`). Audit `faqs.updated`. Answers with the whole group. | 4 |
| PUT | `/v1/admin/faq-groups/{groupId}/faqs/order` | as POST | `{ faqIds }`: every question of the group once, else `400`. Audit `faqs.reordered`. Answers with the whole group. | 4 |
| DELETE | `/v1/admin/faqs/{faqId}` | as POST | Delete a question. Audit `faqs.deleted`. `204`. | 4 |

Every change marks its group changed (`updatedAt`) and refreshes only the pages of the group's place: `faqs` for a global or developer group, `game:{slug}` while the game is public, `category:{slug}` while the category is visible. A category merge moves the source's groups after the target's; a category delete removes its groups.

## navigation

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/navigation` | public | All visible menus in one response (`PublicNavigation`): `header`, `main` (the sidebar menus' links), `footer` (one `{ title, links }` section per footer menu that has a link to show) and `social`. Each link is `{ label, href, icon, opensNewTab }`; `href` is a site path or an `https` address. Hidden menus and items are left out, and so is a link to a category, page or collection the public cannot see. Closed in maintenance mode. `Cache-Control: public, max-age=60`. | 4 |
| GET | `/v1/admin/navigation/menus` | `navigation.manage` | Every menu with its items, by location and order. Each item adds `href` (where it leads now, `null` while its target is hidden) and `targetName` (the category's, page's or collection's name). | 4 |
| GET | `/v1/admin/navigation/link-targets` | `navigation.manage` | The admin panel's link picker (P4-AD-16): every category, CMS page and collection that is not deleted, by name, at most 1,000 of each, as `{ categories, pages, collections }` of `{ id, name, href }`; `href` is the current path, or `null` while the public cannot see it (as on a menu item). | 4 |
| POST | `/v1/admin/navigation/menus` | `navigation.manage` | Create a menu: `key` (lower-case words joined by hyphens, unique: `409 ALREADY_EXISTS`), `location` (`HEADER`, `SIDEBAR`, `FOOTER`, `SOCIAL`), `title`, `isVisible`. It goes after the other menus of its location. Audit `navigation.menu_created`. `201`. | 4 |
| PATCH | `/v1/admin/navigation/menus/{menuId}` | `navigation.manage` | `title`, `isVisible`, `sortOrder` with `updatedAt` (`409 STALE_UPDATE`); the key and location never change. Audit `navigation.menu_updated`. | 4 |
| DELETE | `/v1/admin/navigation/menus/{menuId}` | `navigation.manage` | Delete with its items. Audit `navigation.menu_deleted`. `204`. | 4 |
| PUT | `/v1/admin/navigation/menus/{menuId}/items` | `navigation.manage` | `{ items, updatedAt }`: the whole ordered list (at most 50). Each item: `label`, `linkType` (`INTERNAL_PATH`, `EXTERNAL`, `CATEGORY`, `PAGE`, `COLLECTION`), `target` (a site path starting with one `/`, an `https://` address, or the item's id), `icon` (one of the website's `NAV_ICONS`, or `null`), `opensNewTab`, `isVisible`. A target that does not fit its type is `400`; a category, page or collection that does not exist is `400`. Marks the menu changed. Audit `navigation.items_replaced`. | 4 |

Every change refreshes `navigation`. Category, page and collection links are stored by id and resolved to the current path (`publicPaths`) when read, so a renamed item's link follows its new slug.

## advertisements

Module `apps/api/src/modules/advertisements/` (P5-BE-02 to P5-BE-10, P5-BE-12; contracts in
`packages/validation/src/ads/`). Reading needs `ads.view`, changing needs `ads.manage` (the SEO pattern of
decision 0026). Every write is audited (`ads.*`, below) and refreshes the website's `ads` tag; a write
that changes what `/v1/settings` reports (`adSources`) also refreshes `settings`. A secret value is never
sent back, never logged and never written to the audit log ("set" or "cleared" only).

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/ads/config` | public (`X-Website-Secret`, BE-0025) | `PublicAdsConfigSchema`, for the whole site (no query, decision 0027 point 5): `adsEnabled`, `testMode`, the enabled providers with their public ids only, the enabled placements with their page types, devices, sizes and what fills them (an AdSense unit id, or the campaigns that have not ended, highest priority first, with their dates and image), `inGame` (the provider and formats on offer), the frequency limits and break switches, and the consent settings. While the emergency switch is off it is exactly `ADS_OFF_CONFIG` with the consent settings. Cached in Redis (`ads:config`, group `ads`, 300 s); `public, max-age=60`. `503` in maintenance mode, as every visitor route. | 5 |
| GET | `/v1/ads/ads-txt` | public (`X-Website-Secret`) | The saved `ads.txt`, exactly, as `text/plain; charset=utf-8`; `404` while none is saved. The website serves it at `/ads.txt`. Cached in Redis (`ads:txt`, group `ads`, 600 s); `503` in maintenance mode. | 5 |
| GET | `/v1/admin/ads/overview` | `ads.view` | `AdsOverviewSchema`: the status below, each provider (on, needs approval, check result), placements total and enabled, running campaigns, the consent tool. | 5 |
| GET | `/v1/admin/ads/status` | admin (any signed-in admin) | `{ adsEnabled, testMode, offReason }` for the top bar's chips. Not secret. | 5 |
| PUT | `/v1/admin/ads/switch` | `ads.manage` | The emergency switch: `{ adsEnabled, reason }` (a reason of 3 to 500 characters is always needed). No stale check: the switch always wins. Audit `ads.switched_off` or `ads.switched_on` with the reason; refreshes `ads` and `settings`. Answers the status. | 5 |
| GET | `/v1/admin/ads/settings` | `ads.view` | The `ads` settings group as `AdminAdsSettingsSchema`: switch, reason, test mode, interstitial gap and per-visit limit, pre-game and mid-game breaks, `updatedAt`. | 5 |
| PUT | `/v1/admin/ads/settings` | `ads.manage` | Save test mode, the frequency limits and the break switches (`SaveAdsSettingsBodySchema`; the switch and `ads.txt` have their own routes). `updatedAt` as loaded, else `409 STALE_UPDATE`; a gap under `INTERSTITIAL_MIN_GAP_SECONDS` is `400`. Audit `ads.settings_updated` (the changed fields); refreshes `ads` and `settings`. The same group stays reachable, with `settings.manage`, through `/v1/admin/settings/ads`. | 5 |
| GET | `/v1/admin/ads/consent` | `ads.view` | The `consent` settings group with `updatedAt`. | 5 |
| PUT | `/v1/admin/ads/consent` | `ads.manage` | Save it; stale check as above. `tool` is `NONE`, `COOKIEBOT` or `STUB`; with `COOKIEBOT`, `toolId` is required and must be Cookiebot's Domain Group ID, a UUID (`400 VALIDATION_ERROR` otherwise, P8-BE-18). Audit `ads.consent_updated`; refreshes `ads` and `settings`. Also `/v1/admin/settings/consent` with `settings.manage`. | 5 |
| GET | `/v1/admin/ads/ads-txt` | `ads.view` | `{ content, suggestedLines, updatedAt }` (`content` is the saved `adsTxt` of the `ads` group): `suggestedLines` is Google's line (`googleAdsTxtLine`) for each Google provider with a publisher id. `updatedAt` is the `ads` group's. | 5 |
| PUT | `/v1/admin/ads/ads-txt` | `ads.manage` | Save `{ content, updatedAt }`, checked line by line (`400` names the broken lines; comments and blank lines kept); stale check. Audit `ads.txt_updated`; refreshes `ads` and `settings`. | 5 |
| GET | `/v1/admin/ads/providers` | `ads.view` | The three providers in seed order (`internal_promo`, `adsense_display`, `h5_games_ads`): formats, on/off, `publicConfig`, `secrets` (`{ name: { isSet } }` only), `missingFields`, `needsApproval`, the last check (`connectionStatus`, `connectionMessage`, `lastCheckedAt`). Not paginated (a short fixed list). | 5 |
| PATCH | `/v1/admin/ads/providers/{providerId}` | `ads.manage` | `{ isEnabled?, publicConfig?, secrets?, updatedAt }`. `publicConfig` is checked with the provider's schema (`AD_PROVIDER_PUBLIC_CONFIG`; a bad publisher id or an unknown field is `400`) and replaces the stored values; changed values reset the last check to `NOT_CHECKED`. In `secrets` a string sets, `null` clears, a missing name keeps; a name outside `AD_PROVIDER_SECRET_FIELDS` is `400`. Switching on with a required field empty is `422 AD_PROVIDER_INCOMPLETE` with the fields in `details`. Stale check. Audit `ads.provider_updated` (public values before and after, secret names under `encryptedFields.set` and `.cleared`); refreshes `ads` and `settings`. `404` for an unknown id. | 5 |
| POST | `/v1/admin/ads/providers/{providerId}/test-connection` | `ads.manage` | Checks what can be checked without the provider's API, and stores it: `internal_promo` is always `OK`; `adsense_display` needs a publisher id and Google's line in the saved `ads.txt`, else `PROBLEM` with the line to add; `h5_games_ads` needs a publisher id, and says approval cannot be checked here. Keeps the provider's `updatedAt`; refreshes nothing (no public value changes). Audit `ads.provider_checked`. Answers `AdProviderCheckSchema`. | 5 |
| GET | `/v1/admin/ads/placements` | `ads.view` | Every placement, by sort order then key: key, name, page types, `allowedPageTypes` (a system placement's own list; `home` for one an admin added), devices, sizes, `filledBy`, on/off, `isSystem`, its unit and the number of campaigns running in it. Not paginated. | 5 |
| POST | `/v1/admin/ads/placements` | `ads.manage` | Create (`CreateAdPlacementBodySchema`): key format checked, `409 ALREADY_EXISTS` for a key in use. A new placement shows on `home` only (the website draws only the six system placements, plus homepage `AD_SLOT` sections). `filledBy` must serve display ads (`400`). Audit `ads.placement_created`. `201`. | 5 |
| PATCH | `/v1/admin/ads/placements/{placementId}` | `ads.manage` | Edit every field but the key, with `updatedAt` (`409 STALE_UPDATE`). Page types may only narrow to the allowed list (`400` names the others). Audit `ads.placement_updated`. | 5 |
| DELETE | `/v1/admin/ads/placements/{placementId}` | `ads.manage` | Delete one an admin added (its campaign links go; its unit stays, unlinked). A system placement is `422 SYSTEM_PLACEMENT`: switch it off instead. Audit `ads.placement_deleted`. `204`. | 5 |
| GET | `/v1/admin/ads/units` | `ads.view` | Every unit with its provider, format, provider unit id and placement. Not paginated. | 5 |
| POST | `/v1/admin/ads/units` | `ads.manage` | Create (`CreateAdUnitBodySchema`). The provider must serve the format; `internal_promo` has no units (it shows campaigns); an AdSense unit needs a 10-digit slot id; an H5 Games Ads unit has none; only a `DISPLAY` unit links to a placement, one unit per placement (`409 PLACEMENT_HAS_UNIT`). Problems are `400` with the field's path. Audit `ads.unit_created`. `201`. | 5 |
| PATCH | `/v1/admin/ads/units/{unitId}` | `ads.manage` | Edit name, unit id, placement, on/off with `updatedAt`; same rules. Audit `ads.unit_updated`. | 5 |
| DELETE | `/v1/admin/ads/units/{unitId}` | `ads.manage` | Delete. Audit `ads.unit_deleted`. `204`. | 5 |
| GET | `/v1/admin/ads/campaigns` | `ads.view` | Promos and sponsor campaigns, paginated: `status` (`SCHEDULED`, `RUNNING`, `ENDED`, `OFF`, from `campaignStatusAt`), `sort` (`startsAt`, `priority`, `name`, `createdAt`; default `-startsAt`). Each with its image summary and placements. | 5 |
| GET | `/v1/admin/ads/campaigns/{campaignId}` | `ads.view` | One campaign. | 5 |
| POST | `/v1/admin/ads/campaigns` | `ads.manage` | Create (`CreateAdCampaignBodySchema`): `kind` (`PROMO`, `SPONSOR`), name, a ready library image (kind `IMAGE`), an `https://` address or a site path, alt text, start, optional end after the start, priority, on/off, placements (every one must exist). Problems are `400` with the field's path. The image then shows the campaign among its uses (`AD_CAMPAIGN`, so it cannot be deleted while used). Audit `ads.campaign_created`. `201`. | 5 |
| PUT | `/v1/admin/ads/campaigns/{campaignId}` | `ads.manage` | Replace the whole campaign, with `updatedAt` (`409 STALE_UPDATE`). Audit `ads.campaign_updated`. | 5 |
| DELETE | `/v1/admin/ads/campaigns/{campaignId}` | `ads.manage` | Delete. Audit `ads.campaign_deleted`. `204`. | 5 |
| GET | `/v1/admin/ads/reports` | `ads.view` | `AdReportQuerySchema`: `from`, `to` (at most 366 days, `from` not after `to`, else `400`), `breakdown` (`date`, `placement`, `game`, `device`, `country`; default `date`), filters `provider`, `placement`, `gameId`, `device`, `country`. Sums the stored provider snapshots (`ad_reporting_snapshots`) and derives fill rate, CTR, CPM and RPM with `adReportMetrics` (`null` where it would divide by zero). `status` is `WAITING_FOR_PROVIDER_APPROVAL` with zero totals and no rows while no snapshot was ever stored, else `READY`. Never invents numbers; kept apart from our own analytics. Nothing stores snapshots yet: `fetch-ad-reports` (P5-BE-11) is blocked. | 5 |
| GET | `/v1/admin/games/{gameId}/ads` | session; `ads.view` or `games.view` (checked in the service) | `AdminGameAdsSchema`: `isAdsEnabled`, the ad capabilities the game asks for (`interstitial`, `rewarded`, from its runtime config), `ageClassification`, `updatedAt` (the game's). `404` for an unknown or deleted game. | 5 |
| PUT | `/v1/admin/games/{gameId}/ads` | session; `ads.manage` or `games.edit` | `{ isAdsEnabled, updatedAt }`: a game edit (`409 STALE_UPDATE`; moves the game's `updatedAt`). Audit `games.ads_updated`; refreshes the game's page (`game:{slug}`) while the public sees it. The public game answer carries `isAdsEnabled` and `ageClassification`; the website applies them. | 5 |

`GET /v1/settings` reports `adSources` (from the providers that are on) and is refreshed with every
provider change, switch, test mode or consent change. An `AD_SLOT` homepage section whose key matches no
enabled placement draws nothing.

## developers

Built (P6-BE-12). Contracts in `packages/validation/src/developers/`. A developer is created by their first
submission (P6-BE-03), never here. There is no delete route (decision 0028 section 9): `games.developer_id`
is `RESTRICT`, so a developer with games cannot be removed even in the database.

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/admin/developers` | `submissions.view` | `ListDevelopersQuerySchema`: `q` (part of the name, contact name or email; `%` and `_` are plain characters), `verified` (`true`/`false`), `sort` `name` (ignoring case), `createdAt` (default `-createdAt`) or `lastSubmissionAt` (a developer with none last either way) → `AdminDeveloperListItemSchema` with `submissionsCount`, `gamesCount` and `lastSubmissionAt`. | 6 |
| GET | `/v1/admin/developers/{developerId}` | `submissions.view` | `AdminDeveloperSchema`: the list fields plus `emailVerifiedAt`, `internalNotes`, every submission (`id`, `gameTitle`, `status`, `createdAt`) and every game (`id`, `title`, `slug`, `status`), newest first. | 6 |
| PATCH | `/v1/admin/developers/{developerId}` | `submissions.review` | `UpdateDeveloperBodySchema`: `name`, `contactName`, `website` (https or `null`), `internalNotes`, with the loaded `updatedAt` (`409 STALE_UPDATE`). The email is not editable. Audit `developers.updated` with `details.changedFields` (the names only, never the text); sending the same values changes nothing and logs nothing. | 6 |

## submissions

Built (P6-BE-03 to P6-BE-11): the routes of [decision 0028](../decisions/0028-phase-6-submission-rules.md),
with the choices of [BE-0029](./decisions/BE-0029-submission-flow-details.md). Code in
`apps/api/src/modules/submissions/`; contracts in `packages/validation/src/submissions/`; the status moves are
`SUBMISSION_TRANSITIONS`. Tokens travel in a body or the `x-submission-token` header, never in a query string,
and only their SHA-256 hash is stored. Upload routes answer `403 FORBIDDEN` for a missing, wrong, expired or
other submission's upload token, and `409 INVALID_STATE_TRANSITION` once the submission has left the upload
statuses (`PENDING_EMAIL_VERIFICATION`, `AWAITING_FILES`, `CHANGES_REQUESTED`).

Public:

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/submissions/config` | public | `SubmissionsConfigSchema`: `isOpen` (the `submissions.isOpen` setting **and** a published `developer-terms` page), `closedReason` (`SWITCHED_OFF`, `TERMS_NOT_PUBLISHED`), `termsVersion` (`developer-terms@r<n>`, the page's newest revision), allowed game types, size limits, screenshot count, image types. | 6 |
| POST | `/v1/submissions` | public (`submission-create`, bot check, `Idempotency-Key`) | `CreateSubmissionBodySchema` → `201 CreatedSubmissionSchema` (`submissionId`, `status`, a 24-hour `uploadToken` and `uploadTokenExpiresAt`). Finds or creates the developer by email (an existing developer's details are not changed); links a likely duplicate (same developer, same title) without blocking it. `403 SUBMISSIONS_CLOSED` (`details.reason`), `409 TERMS_CHANGED` (`details.currentVersion`), `422 GAME_TYPE_NOT_ALLOWED`, `429 SUBMISSION_LIMIT_REACHED` (`submissions.maxPerEmailPerDay`, counted in Postgres, with `Retry-After`). Missing rights or terms, or an `EXTERNAL_IFRAME` without `externalUrl`, is `400 VALIDATION_ERROR`. Queues `submission-verify-email` after the commit. | 6 |
| POST | `/v1/submissions/verify-email` | email token (`submission-status`) | `VerifySubmissionEmailBodySchema` (`{ token }`) → `VerifiedSubmissionSchema`. Single use. Moves to `SCANNING` when the files are finished and still complete, else `AWAITING_FILES`. Entering `SCANNING` (here, in `uploads-finished` or after new files) gives the submission its preview key, emails `submission-received` and queues one `scan-submission-file` per unscanned file. An unknown, used or expired token is `400 INVALID_TOKEN`. | 6 |
| POST | `/v1/submissions/resend-verification` | public (`email-resend`, bot check) | `ResendSubmissionVerificationBodySchema`: `{ token, botCheckToken }` (an old verify token, used or expired) or `{ submissionId, uploadToken, botCheckToken }` → `202 { sent: true }`. A wrong upload token is `403`, an unknown verify token `400 INVALID_TOKEN`; a submission no longer waiting for its email gets `202` and nothing is sent. | 6 |
| POST | `/v1/submissions/{submissionId}/upload-sessions` | upload token (`submission-upload`) | `CreateSubmissionUploadBodySchema` (`role` `GAME_ZIP`, `ICON` or `SCREENSHOT`, `fileName`, `sizeBytes`; `mimeType` for an image, optional `checksumSha256` for a ZIP) → `201 SubmissionUploadSessionSchema` (`id`, `role`, `status`, `partSizeBytes`, `partCount`, `expiresAt`). Quarantine only. Over `maxZipSizeMb` / `maxImageSizeMb` is `413 UPLOAD_TOO_LARGE` before anything is signed; more than `maxScreenshots`, or a ZIP for `EXTERNAL_IFRAME`, is `422 SUBMISSION_FILE_LIMIT`. | 6 |
| GET | `/v1/submissions/{submissionId}/upload-sessions/{uploadSessionId}` | upload token (`submission-upload`) | `SubmissionUploadSessionDetailSchema`: the session and `uploadedParts` (`partNumber`, `etag`, `sizeBytes`), to resume. | 6 |
| DELETE | `/v1/submissions/{submissionId}/upload-sessions/{uploadSessionId}` | upload token (`submission-upload`) | Abort an open upload and delete its parts. `204`. | 6 |
| POST | `/v1/submissions/{submissionId}/upload-sessions/{uploadSessionId}/parts` | upload token (`submission-upload`) | `SignSubmissionUploadPartsBodySchema` (`partNumbers`) → `SignedUploadUrlsSchema` (`{ partNumber, url }[]`, PUT each part to its URL). | 6 |
| POST | `/v1/submissions/{submissionId}/upload-sessions/{uploadSessionId}/complete` | upload token (`submission-upload`) | `CompleteSubmissionUploadBodySchema` (`parts`: `{ partNumber, etag }`) → `CompletedSubmissionUploadSchema` (`uploadSessionId`, `fileId`, `role`). A new ZIP or icon replaces the earlier one; screenshots add up. `422 UPLOAD_SIZE_MISMATCH` deletes the file. | 6 |
| DELETE | `/v1/submissions/{submissionId}/files/{fileId}` | upload token (`submission-upload`) | Remove a file while uploads are taken (not in 0028; BE-0029). `204`. | 6 |
| POST | `/v1/submissions/{submissionId}/uploads-finished` | upload token (`submission-upload`) | Checks the required files (a game ZIP unless `EXTERNAL_IFRAME`; an icon; `422 SUBMISSION_FILES_MISSING` with `details.missing`), sets `files_finished_at`, and moves an `AWAITING_FILES` or `CHANGES_REQUESTED` submission to `SCANNING` (queuing one scan per unscanned file) → `SubmissionStatusResultSchema`. Before the email is verified it records the time and stays `PENDING_EMAIL_VERIFICATION`. | 6 |
| POST | `/v1/submissions/status` | status token (`submission-status`) | `SubmissionStatusTokenBodySchema` (`{ token }`) → `PublicSubmissionStatusSchema`: title, type, status, dates, `changeRequestMessage`, `rejectionReason`, `canUpload`, file names and roles, the status history without reasons; never internal notes, scan details or storage keys. Unknown or expired token `404`. | 6 |
| POST | `/v1/submissions/status/upload-token` | status token (`submission-status`) | A fresh 24-hour upload token while `CHANGES_REQUESTED` → `SubmissionUploadTokenSchema` (`submissionId`, `uploadToken`, `expiresAt`); `409 INVALID_STATE_TRANSITION` in any other status, `404` for a bad token. | 6 |

Admin. `AdminSubmissionSchema` never carries a storage key, the preview key or a token; images and downloads
go through their own routes. A decision runs in one transaction (`UPDATE … WHERE status = <the status read>`,
a history row naming the email it queues, a review row, an audit entry) and emails the developer once after
the commit; a status the transition table does not allow, or a lost race with another reviewer, is
`409 SUBMISSION_STATUS_CHANGED`:

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/admin/submissions` | `submissions.view` | `ListSubmissionsQuerySchema`: `status`, `gameType`, `developerId`, `q` (title, developer name or email), `from`/`to` (created date), `sort` (default oldest first) → `AdminSubmissionListItemSchema` with a scan summary (`NO_FILES`, `PENDING`, `CLEAN`, `FAILED`, `UNSAFE`). | 6 |
| GET | `/v1/admin/submissions/{submissionId}` | `submissions.view` | `AdminSubmissionSchema`: developer, every field, files (scan status and result, `hasImagePreview`, `previewStatus`, `previewRuntimeConfig`), `isPreviewAvailable`, reviews, history with the email each move sent. | 6 |
| GET | `/v1/admin/submissions/{submissionId}/files/{fileId}/image` | `submissions.view` | The checked WebP copy of a clean icon or screenshot (`image/webp`, `Cache-Control: private, no-store`, `nosniff`); `404` for a ZIP or an image without a copy. | 6 |
| GET | `/v1/admin/submissions/{submissionId}/files/{fileId}/download` | `submissions.review` | `SubmissionFileDownloadSchema` (`url`, `expiresAt`): a five-minute signed URL that downloads the original as an attachment. Only a clean file whose files still exist (`422 BUSINESS_RULE_FAILED` otherwise). Audit `submissions.file_downloaded`. | 6 |
| POST | `/v1/admin/submissions/{submissionId}/notes` | `submissions.review` | `AddSubmissionNoteBodySchema` (`message`): an internal note (`NOTE` review) → `201 AdminSubmissionSchema`. | 6 |
| POST | `/v1/admin/submissions/{submissionId}/email-preview` | `submissions.review` | `SubmissionEmailPreviewBodySchema` (`decision` `REQUEST_CHANGES`, `APPROVE` or `REJECT` with its `message` or `reason`) → `EmailPreviewSchema` (`subject`, `html`, `text`): the email the decision would send, rendered by `@zappyo/email-templates`. Sends nothing. | 6 |
| POST | `/v1/admin/submissions/{submissionId}/preview-token` | `submissions.review` | `PreviewTokenSchema` (`url`, `expiresAt`, 15 minutes) for the submission's preview build: `https://preview-{previewKey}.<GAME_DOMAIN>/{token}/{previewBuildId}/{entryPoint}`, token kind `submission`. `409 INVALID_STATE_TRANSITION` when no clean ZIP has a ready preview, or the submission is rejected, expired or converted. Audit `submissions.preview_issued`. | 6 |
| POST | `/v1/admin/submissions/{submissionId}/request-changes` | `submissions.review` | `RequestSubmissionChangesBodySchema` (`message`) → `AdminSubmissionSchema`. `CHANGES_REQUESTED` with `expires_at` after `changesRequestedExpiryDays`; emails `submission-changes-requested`. Audit `submissions.changes_requested`. | 6 |
| POST | `/v1/admin/submissions/{submissionId}/approve` | `submissions.review` | `ApproveSubmissionBodySchema` (optional `message`) → `AdminSubmissionSchema`. Emails `submission-approved`. Creates no game and publishes nothing. Audit `submissions.approved`. | 6 |
| POST | `/v1/admin/submissions/{submissionId}/reject` | `submissions.review` | `RejectSubmissionBodySchema` (`reason` required, `400` if blank) → `AdminSubmissionSchema`. Emails `submission-rejected` with the reason. Audit `submissions.rejected`. | 6 |
| POST | `/v1/admin/submissions/{submissionId}/convert` | `submissions.review` + `games.create` | → `201 ConvertedSubmissionSchema` (`submissionId`, `status`, `gameId`, `buildId`, `null` for an external game): a `DRAFT` game and its first build from an `APPROVED` submission, once; any other status `409 SUBMISSION_STATUS_CHANGED`. Audit `submissions.converted`. | 6 |
| GET | `/v1/admin/inbox-counts` | any admin | `InboxCountsSchema`: submissions in `PENDING_REVIEW`, open contact messages, open game reports; `null` for a count the caller may not see (`submissions.view`, `contact.manage`, `reports.manage`). `Cache-Control: private, no-store`. Built with P6-BE-12 to P6-BE-14 (planned under P6-BE-08). | 6 |

## contact

Built (P6-BE-13). Contracts in `packages/validation/src/contact/`; the inbox fields and events are shared with
game reports (`packages/validation/src/inbox/`, `apps/api/src/common/inbox/`).

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/contact/config` | public | `ContactConfigSchema`: the `contact` settings group's inquiry types (`key`, `label`) in form order. `Cache-Control: public, max-age=300`. | 6 |
| POST | `/v1/contact` | public (`contact` bucket 5 an hour, bot check, `Idempotency-Key`) | `CreateContactMessageBodySchema` → `201 { data: { sent: true } }`. An inquiry type the settings do not list is `400` on `inquiryType`. Stores a keyed hash of the IP and the user agent; after the commit emails every staff address (`staff-contact-received`, Reply-To the visitor, link `{admin}/inbox/contact?open={id}`); a queue failure never fails the request. | 6 |
| GET | `/v1/admin/contact-submissions` | `contact.manage` | `ListContactSubmissionsQuerySchema`: `status` (an inbox status or `OPEN` = `NEW` and `IN_PROGRESS`), `inquiryType`, `priority`, `q` (name, email or subject), `sort` `createdAt`, `updatedAt`, `priority` → `AdminContactSubmissionListItemSchema` with the type's current label. | 6 |
| GET | `/v1/admin/contact-submissions/{contactSubmissionId}` | `contact.manage` | `AdminContactSubmissionSchema`: the message, resolution, `resolvedAt`, `handledBy` (who last changed the status) and the events, oldest first. | 6 |
| PATCH | `/v1/admin/contact-submissions/{contactSubmissionId}` | `contact.manage` | `UpdateInboxItemBodySchema`: `status`, `priority`, `resolution`, `note`, with the loaded `updatedAt` (`409 STALE_UPDATE`). Each change is an event row (`STATUS`, `PRIORITY`, `RESOLUTION`, then `NOTE`); a note sent with a status change is that `STATUS` event's message instead of a `NOTE`. Closing sets `resolvedAt`, opening again clears it; the status changer is `handledBy`. Recorded in the events table, not the audit log ([BE-0028](./decisions/BE-0028-inbox-events-and-links.md)). | 6 |

## game-reports

Built (P6-BE-14). Contracts in `packages/validation/src/game-reports/`.

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| POST | `/v1/games/{slug}/reports` | public (`game-report` bucket 10 an hour, bot check, `Idempotency-Key`) | `CreateGameReportBodySchema`: `reason` (spec section 14), `message`, optional `reporterEmail`, `buildId`, `pageUrl`, `viewport` (`1280x720`) → `201 { data: { sent: true } }`. Only a game the public can see; any other slug `404`. A `buildId` that is not the game's is dropped. `COPYRIGHT` starts at `HIGH` and emails every staff address (`staff-copyright-report`, Reply-To the reporter when given, link `{admin}/inbox/game-reports?open={id}`); other reasons start at `NORMAL` and send nothing. `403 FEATURE_DISABLED` while the `gameReports` feature is off (P7-BE-11); the admin report routes keep working. | 6 |
| GET | `/v1/admin/game-reports` | `reports.manage` | `ListGameReportsQuerySchema`: `gameId`, `reason`, `status` (or `OPEN`), `priority`, `sort` `createdAt`, `updatedAt`, `priority` → `AdminGameReportListItemSchema` with the game and `similarOpenCount` (the game's open reports, this one included). | 6 |
| GET | `/v1/admin/game-reports/{reportId}` | `reports.manage` | `AdminGameReportSchema`: the list fields plus the message, reporter email, build, page, window size, user agent, resolution, `resolvedAt`, `resolvedBy` and the events. | 6 |
| PATCH | `/v1/admin/game-reports/{reportId}` | `reports.manage` | As the contact PATCH. Closing (`RESOLVED`, `DISMISSED`) records `resolvedBy`; opening again clears it. | 6 |

## analytics

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| POST | `/v1/analytics/events` | public (rate limited, `analytics-ingest`) | `AnalyticsEventBatchBodySchema`: `{ tabId?, entry?, events }`, 1–20 events, the envelope strict (`400` when it is wrong). `tabId` is the per-tab id kept in memory (22–36 URL-safe characters; left out under Do Not Track or Global Privacy Control); `entry` is how the tab arrived (`referrerHost`, `campaignSource`, `campaignMedium`, each nullable), from which the API decides the traffic source of every event in the batch. Each event is then checked alone with `parseBrowserEvents` (`BrowserAnalyticsEventSchema`): an unknown name, an API-only name (`rating_set`, `game_report_submitted`) or invalid properties drops only that event; events older than 24 hours or more than 5 minutes ahead are dropped (`isAcceptedEventTime`). Answers `202` with an empty body and `no-store` at once; no database query in the request. Body limit 64 KB. Rate limited per address (the route) and per tab id (`429`). The API adds the event id, device, country, traffic source, visitor hash and bot flag and pushes the events onto the Redis buffer ([analytics.md](./analytics.md) section 3); a request without a plausible user agent keeps nothing. While `analytics.isCollecting` is off, or Redis cannot be reached (the events are counted in the log as dropped), it still answers `202`. Built (P7-BE-02, P7-BE-03). | 7 |
| POST | `/internal/analytics/refresh-rankings` | internal | Called by the worker after `compute-trending` and `finalise-daily-statistics` (`INTERNAL_REFRESH_GAME_RANKINGS_PATH`): clears the API's cached reads tagged `games` and `home` (game lists, suggestions, homepage) and queues the website refresh of the same tags. `200 RefreshedGameRankingsSchema` (`{ tags }`) with `no-store`, or `403` without the internal secret. Built (P7-BE-06). | 7 |
| GET | `/v1/admin/analytics/overview` | `analytics.view` | `AnalyticsReportQuerySchema` (`from`, `to`: at most 366 days, `from` not after `to`; filters `gameId`, `categoryId`, `device`, `country`, `trafficSource`, `gameType`) → `AnalyticsOverviewSchema`: `range`, `totals` and one row per day of the range (`days`, zeros included). Each carries `AnalyticsMetricsSchema` plus `searches` (`null` while a game, category or game type filter is set). | 7 |
| GET | `/v1/admin/analytics/games` | `analytics.view` | `AnalyticsGamesQuerySchema`: the overview's query plus `page`, `pageSize` and `sort` (`ANALYTICS_GAME_SORT_FIELDS`, default `-launchAttempts`) → `listOf(AnalyticsGameRowSchema)`: `game` (`id`, `title`, `slug`, `gameType`) and the metrics. | 7 |
| GET | `/v1/admin/analytics/games/{gameId}` | `analytics.view` | `AnalyticsGameQuerySchema` (range, `device`, `country`, `trafficSource`) → `AnalyticsGameReportSchema`: `range`, `game`, `totals`, `days`. `404` for an unknown game. | 7 |
| GET | `/v1/admin/analytics/categories` | `analytics.view` | `AnalyticsReportQuerySchema` → `AnalyticsCategoriesReportSchema`: one row per category with activity (`category`, `categoryViews` from `category_view`, and its games' metrics summed; a game in two categories counts in both). | 7 |
| GET | `/v1/admin/analytics/search-queries` | `analytics.view` | `AnalyticsSearchQueriesQuerySchema` (range, `limit` 1–100, default 50) → `AnalyticsSearchQueriesReportSchema`: `totalSearches`, `topTerms` and `zeroResultTerms` (`query`, `searches`, `zeroResultSearches`). Searches belong to no game, so no other filter. | 7 |
| GET | `/v1/admin/analytics/devices` | `analytics.view` | `AnalyticsReportQuerySchema` → `AnalyticsDevicesReportSchema`: one row per `DEVICE_CLASSES` value (`DESKTOP`, `MOBILE`, `TABLET`, `UNKNOWN`) with the metrics. | 7 |
| GET | `/v1/admin/analytics/traffic-sources` | `analytics.view` | `AnalyticsReportQuerySchema` → `AnalyticsTrafficSourcesReportSchema`: one row per `TRAFFIC_SOURCES` value (`DIRECT`, `SEARCH_ENGINE`, `SOCIAL`, `REFERRAL`, `CAMPAIGN`). | 7 |
| GET | `/v1/admin/dashboard` | `dashboard.view` | Phase 2 (built, P2-BE-25): `gamesByStatus` (every status, games not in the bin), `buildsInProgress` (`UPLOADING`, `QUEUED`, `SCANNING`, `PROCESSING`), `buildsFailed` (`FAILED`, `REJECTED`), both leaving out builds whose files were deleted and builds of games in the bin, and `recentBuilds` (the five newest such builds with their game's title; `null` for an admin without `games.view`). Phase 7 (built, P7-BE-08; contract `AdminDashboardSchema`, query `AdminDashboardQuerySchema`: `from` and `to` together or neither, default the last 7 days up to today in UTC; the report range rule, `400 VALIDATION_ERROR` otherwise) adds, each `null` for an admin without the permission named and each read by the same code as its detail screen ([BE-0033](./decisions/BE-0033-dashboard-parts-and-a-part-that-fails.md)): `activity` (`analytics.view`: `range`, `launchAttempts`, `successfulLoads`, `estimatedVisitors`, `days` with zeros, up to 5 `popularGames` with the most launch attempts, games without a launch left out; the overview's and games report's numbers for the range), `pendingSubmissions` (`submissions.view`; the same count as `inbox-counts`), `queues` (`games.view`; as `system/queues`), `storage` (`settings.manage`; `StorageSummarySchema` of the newest snapshot, `NEVER_MEASURED` until the first measurement), `recentActivity` (`audit-logs.view`; the audit log's first 10 rows, `AuditLogListItemSchema`) and `ads` (`ads.view`; `status`, `providers`, `currency`, `totals` of the ad report for the range, `WAITING_FOR_PROVIDER_APPROVAL` with zero totals while no provider has reported). `unavailable` names the parts the admin may see that could not be read this time (each is `null`); the request still answers `200`. | 2, 7 |

How the report numbers read (P7-BE-07, built: `packages/validation/src/analytics/reports.schemas.ts`,
`apps/api/src/modules/analytics/reports.*`):

- Every report reads only the daily summary tables and takes the same range rule as the ad reports
  (`checkDateRange` in `common/date-range.ts`: `from` not after `to`, at most 366 days, both ends counted;
  `400 VALIDATION_ERROR` on `from` or `to`).
- `AnalyticsMetricsSchema` is shared by every row: `pageViews`, `estimatedVisitors`, `playerLoads`,
  `launchAttempts`, `successfulLoads` (of which `successfulLoadsSdkReady`; the rest only loaded their frame),
  `failedLoads` with `failedLoadsByReason` (`TIMEOUT`, `FRAME_FAILED`, `GAME_ERROR`), `sessions`,
  `sessionSeconds`, `gameStarts`, `gameOvers`, `favoritesAdded`, `likes`, `dislikes`, and the derived
  `failureRate` (`failedLoads / launchAttempts`), `averageLoadMs` (load time sum / count) and
  `averageSessionSeconds`, worked out with `analyticsRates` and `null` when the divisor is zero.
- `estimatedVisitors` is the sum of each day's per-tab visitors (decision 0030 section 3): an estimate, and
  named so.
- Page views and visitors come from `site_daily_statistics` while no game, category or game type filter is
  set; with one, from the chosen games' rows. `searches` comes only from the site table.
- Filters: `device` is a `DEVICE_CLASSES` value, `country` a two-letter code, `OTHER` or `UNKNOWN`,
  `trafficSource` a `TRAFFIC_SOURCES` value, `gameType` a game type; `categoryId` and `gameType` filter
  through the game.

## security

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| POST | `/v1/security/csp-reports` | public (`csp-report` bucket 30 a minute; no `Origin` needed) | The website's Content Security Policy reports (`CSP_REPORTS_PATH`; browsers send to `/api/v1/security/csp-reports`). Takes `application/csp-report` (`CspReportUriBodySchema`, the `report-uri` body) and `application/reports+json` (`ReportingApiReportSchema`, a Reporting API delivery of up to 20 reports); other content types `415`, over 16 KB `413`, an unknown shape `400`. Keeps, for each violation on a page of `WEB_ORIGIN`, only the directive, the blocked host and the page path (`CspViolationSchema`), logs it and counts it in Sentry as `csp-violation`; reports about other sites are dropped. Answers `204` with `no-store`. Exempt from the CSRF origin check (`config.browserReport`), since browsers send reports without one ([BE-0041](./decisions/BE-0041-operations-health-check-and-csp-reports.md)). Built (P8-FE-07, collecting). | 8 |

## settings

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/settings` | public | Public settings only (`PublicSettingsSchema`), built field by field: site name, tagline, default theme, branding URLs, maintenance mode, trusted external domains, `registrationOpen`, `adSources`, `submissionsOpen`, and from Phase 7 `analyticsCollecting`, `googleAnalyticsMeasurementId` and `features`. Social links are the navigation's `SOCIAL` menu, not settings. | 1 |
| GET | `/v1/admin/settings` | `settings.manage` | All setting groups. Secret values are masked. | 1 |
| GET | `/v1/admin/settings/{group}` | `settings.manage` | One group of `SETTINGS_GROUP_KEYS`: `general`, `branding`, `maintenance`, `uploads`, `games`, `registration`, `player`, `seo`, `ads`, `consent`, `submissions`, `email`, `contact`, and from Phase 7 `analytics` and `features`. There is no `storage` group: retention stays in the group that owns it (decision 0030 section 7). | 1 |
| PUT | `/v1/admin/settings/{group}` | `settings.manage` | Save one group. Validated by that group's schema. | 1 |
| POST | `/v1/admin/settings/email/test` | `settings.manage` | Built (P6-BE-15). Body `{ to? }` (an email address; default the signed-in admin's own). Queues the `email-settings-test` email from the saved `email` settings (sender name, reply-to) with a new `dedupeKey` per click and a link to the panel's `/system/settings/email`; answers `202 { data: { queued: true } }`. This email is the whole request, so a queue that is down answers `503` (unlike the emails sent after a change). Delivery itself is the worker's: an SMTP failure is retried there. | 6 |
| GET | `/v1/admin/branding/settings` | `settings.manage` | The `branding` group with media ids (`AdminBrandingSettingsSchema`: `logoMediaId`, `iconMediaId`, `faviconMediaId`, the three images as `MediaAssetSummary`, `updatedAt`), as decision 0026 does for SEO (decision 0030 section 7). Each stored key is turned back into its image by the asset's storage prefix; a key whose image is gone reads as no image. The admin Branding screen calls it (`settings.branding.ts`, P7-BE-10). | 7 |
| PUT | `/v1/admin/branding/settings` | `settings.manage` | `SaveAdminBrandingSettingsBodySchema` (the three media ids and the loaded `updatedAt`); the API stores the key of each image's widest WebP variant (`logoKey`, `iconKey`, `faviconKey`) and refuses a missing, deleted, non-image or unprocessed image on `values.<field>MediaId` (`400 VALIDATION_ERROR`, every refused field at once). The settings engine does the rest, as for any group: `409 STALE_UPDATE` from an older `updatedAt`, a `settings.updated` audit entry, and the `settings` cache tag, so `GET /v1/settings` gives the new `branding` URLs at once. | 7 |

Phase 1 ships the settings engine with the `general`, `branding` and `maintenance` groups (saving `general`
also refreshes `seo`, since P4-FE-14: its site name and tagline fill every page's SEO title); Phase 2 adds
`uploads` (P2-BE-05: archive, extracted, file-count, single-file, compression-ratio and media limits, and the
session lifetime) and `games` (P2-BE-22: `trustedExternalDomains`, the trusted external domains list: up to
200 domain names, lowercased, each once, no scheme, path, wildcard or IP address; a domain also covers its
subdomains; empty by default, so no external URL passes until an admin adds its domain; and, from
P2-BE-23, the build retention: `keptInactiveBuilds`, 1–50, default 5, and `inactiveBuildMinAgeDays`, 0–365,
default 7). Phase 3 adds `registration` (P3-BE-09: `isOpen`, off by default; `GET /v1/settings` gives it as
`registrationOpen`) and `player` (P3-BE-12: `ratingMinimumVotes`, 0–10,000, default 10; saving it also
refreshes the game lists and the homepage, [BE-0022](./decisions/BE-0022-ratings-and-the-anonymous-voter.md);
P3-BE-13: `progressMaxBytes`, 1,024–16,384, default 16,384, the Game SDK's limit,
[BE-0023](./decisions/BE-0023-saved-progress-rules.md)). Phase 6 adds `submissions` (`isOpen`, default on,
`allowedGameTypes`, the size, screenshot, daily and expiry limits), `email` (`senderName`, `replyToAddress`,
empty or one address, `staffNotificationAddresses`, at most 10, each once) and `contact` (`inquiryTypes`, 1–20
`{ key, label }`, keys unique), with the defaults of decision 0028 section 3 (P6-BE-15). Phase 7 completes the
list (decision 0030 sections 4 and 7; built, P7-BE-10 and P7-BE-11):
`analytics` (`isCollecting`, default on; `rawEventRetentionDays` 7–730, default 90; `trendingWindowDays` 1–30,
default 7; `trendingHalfLifeDays` 1–30 and not above the window, default 2; `popularWindowDays` 1–365, default
30; `minimumVisitors` 0–100,000, default 5; `hotBadgeTopCount` and `topBadgeTopCount` 0–100, default 12, `0`
gives no such badge; `googleAnalyticsMeasurementId`, empty or a `G-` id, upper-cased, default empty),
`features` (`ratings`, `favorites`, `gameReports`, all on; a switched-off feature's routes answer
`403 FEATURE_DISABLED`), and in `games` the default player behaviour `playerDefaults` (`aspectRatio`,
`orientation`, `isFullscreenAllowed`, `loadingTimeoutSeconds` 5–600, defaults those of
`DEFAULT_RUNTIME_CONFIG`). `playerDefaults` has a schema default, so a save from a screen built before it
(the Games screen sends only its three fields) stores the defaults; a screen that edits it must send it back.
No Phase 7 group has a secret field. Phase 8 adds `accent` to `general` (P8-BE-16: `purple`, the default,
`coral`, `blue`, `violet` or `green`, [../frontend/ui-ux-design-system.md](../frontend/ui-ux-design-system.md)
section 3.3). Like `playerDefaults` it has a schema default, so a save without it stores `purple`; a row
stored before it reads as `purple` because a stored group is always read on top of its defaults, so no
migration was needed.

How the Phase 7 settings are read (built, P7-BE-10 and P7-BE-11,
[BE-0031](./decisions/BE-0031-administration-jobs-and-feature-flags.md)):

- **Player defaults.** A game without its own runtime configuration (no `game_runtime_configs` row) plays
  with `defaultRuntimeConfigOf(games.playerDefaults)`: the column defaults with the four saved player
  defaults on top. `GET /v1/games/{slug}/play`, the public game page, the admin's
  `GET …/runtime-config` (which shows it with `updatedAt: null`), the game-origin and preview header checks,
  a draft made from a submission and the worker's submission preview all read it. The API keeps the `games`
  group in the `settings:games` read (10 minutes, cleared by the `settings` tag). Saving `games` refreshes
  the `settings` and `games` cache tags. A game that has its own row keeps it: the defaults never rewrite a
  saved configuration.
- **Feature flags.** A route names its flag with `config: { feature }`; while the flag is off it answers
  `403 FEATURE_DISABLED` before anything else, and the flags come from the cached public settings, so a save
  takes effect on the next request. If the settings cannot be read the request goes through, as with
  maintenance mode. Guarded: `ratings` → `GET`, `PUT` and `DELETE /v1/games/{slug}/rating`; `favorites` →
  `PUT` and `DELETE /v1/me/favorites/{slug}` and `POST /v1/me/favorites/sync` (the saved list still
  reads); `gameReports` → `POST /v1/games/{slug}/reports`. The worker reads flags and groups with one
  reader, `apps/worker/src/common/settings.ts` (`readSettings`, `isFeatureEnabled`; an unknown flag throws).
- **Kept in code, not settings:** the 30-day cleanup of ended admin sessions and sign-in tokens (security
  records: an admin who can change settings should not be able to shorten them), the 6-hour age after which
  a worker's temporary folder is removed (it must outlast the longest job and its retries), `NEW_BADGE_DAYS`
  (14; `HOT` and `TOP` come from the stored `has_hot_badge` and `has_top_badge`, P7-BE-06) and `GAME_BIN_RETENTION_DAYS` (30).

How the settings endpoints behave (built in P1-BE-21):

- A group reads as `{ group, values, secrets, updatedAt }`. `secrets` holds `{ isSet }` for each of the
  group's secret fields; a value is never returned. A group never saved reads as its defaults with
  `updatedAt: null`.
- `PUT` takes `{ values, secrets?, updatedAt }`. `values` is the whole group, checked with the group's strict
  schema (`400 VALIDATION_ERROR`, details `values.<field>`). In `secrets` a string sets a secret, `null`
  clears it and a missing name keeps it; an unknown name is `400`. An `updatedAt` that is not the stored one
  is `409 STALE_UPDATE`. An unknown group is `400` (the path is validated against the group list).
- `GET /v1/settings` answers `{ siteName, tagline, defaultTheme, accent, branding: { logoUrl, iconUrl,
  faviconUrl }, maintenance: { isEnabled, message, retryAfterSeconds }, trustedExternalDomains }`, built
  field by field. `accent` (P8-BE-16) is the `general` group's accent colour (`purple`, `coral`, `blue`,
  `violet` or `green`); an answer without it reads as `purple`.
  `trustedExternalDomains` (from the `games` group, P2-FE-08) is what the website's `frame-src` allows
  ([../frontend/decisions/FE-0016-external-frame-hosts-from-public-settings.md](../frontend/decisions/FE-0016-external-frame-hosts-from-public-settings.md));
  an answer without it reads as an empty list. `registrationOpen` (P3-BE-09), `adSources` (P5) and
  `submissionsOpen` (P6-BE-15: `submissions.isOpen` **and** a published, not deleted `developer-terms`
  page; an answer without it reads as `false`) follow. Phase 7 adds `analyticsCollecting`
  (`analytics.isCollecting`; an answer without it reads as `false`, so nothing is sent),
  `googleAnalyticsMeasurementId` (`null` while the setting is empty) and `features` (`{ ratings, favorites,
  gameReports }`; an answer without it reads as every feature on). Media URLs are built from
  the stored keys with `publicUrls.media`. `Cache-Control: public, max-age=300`. The API keeps the answer in
  the `settings:public` read group (10 minutes), which every change tagged `settings` clears: a saved group,
  an ad provider change, and the `developer-terms` page appearing or leaving (`tagsForPageChange` adds
  `settings` for that page).
- **Maintenance mode:** while `maintenance.isEnabled` is on, every `/v1/*` route except `/v1/admin/*` and
  `/v1/settings` answers `503 MAINTENANCE_MODE` with the maintenance message and `Retry-After`. Health checks
  and the admin API keep working. If the settings cannot be read, requests go through.

## system

Operational views for admins. Read-only except retry, which reuses the build retry endpoint. Built (P7-BE-08,
the system part): `apps/api/src/modules/system/`, reading BullMQ through
`apps/api/src/common/queues/queue-inspector.ts` (connected on first use, each read given up after 5 seconds
with `503 SERVICE_UNAVAILABLE`).

- **Jobs.** A row is built field by field; the payload is never sent. `gameId`, `buildId` and `submissionId`
  are shown only when they are ids, and never for `send-email`. `failedReason` has email addresses replaced
  by `[address removed]` and links by `[link removed]` before it is cut. `WAITING` counts BullMQ's waiting
  and prioritised lists (a paused queue keeps its jobs there).
- **Failed builds** leave out builds whose files were deleted and builds of games in the bin, as the
  dashboard does, and are ordered by their last change.
- **Storage usage** is read from `storage_usage_snapshots`, written by the worker's `measure-storage-usage`
  (the API holds no listing rights of its own and never shows a storage key).

| Method | Path | Access | Purpose | Ph |
|---|---|---|---|---|
| GET | `/v1/admin/system/queues` | `games.view` | `SystemQueuesSchema`: `queues`, one `SystemQueueSchema` per queue in `QUEUE_NAMES` order (`queue`, `waiting`, `active`, `delayed`, `failed`, `completed`, `isPaused`), and `checkedAt`. | 7 |
| GET | `/v1/admin/system/jobs` | `games.view` | `ListSystemJobsQuerySchema`: `page`, `pageSize`, `queue`, `state` (`WAITING`, `ACTIVE`, `DELAYED`, `FAILED`, `COMPLETED`); newest first → `listOf(SystemJobSchema)`: `id`, `queue`, `name`, `state`, `attemptsMade`, `maxAttempts`, `createdAt`, `processedAt`, `finishedAt`, `failedReason` (cut to 1,000 characters), and `gameId`, `buildId`, `submissionId` read by name from the payload. **Never the payload itself**: a `send-email` payload holds one-time links. | 7 |
| GET | `/v1/admin/system/failed-builds` | `games.view` | `ListFailedBuildsQuerySchema` (`page`, `pageSize`) → `listOf(FailedBuildSchema)`: builds in `FAILED` or `REJECTED`, newest first, with `game` (`id`, `title`, `slug`), `versionNumber`, `status`, `errorCode`, `errorMessage`, `createdAt`, `updatedAt`. Retry uses `POST …/builds/{buildId}/retry` (`builds.upload`). | 7 |
| GET | `/v1/admin/system/storage-usage` | `settings.manage` | `SystemStorageUsageSchema` (`StorageUsageSchema`), the last daily `measure-storage-usage` snapshot: `{ status: 'NEVER_MEASURED' }` until the job has run, else `MEASURED` with `measuredAt`, `totalBytes`, `buckets` (`quarantine`, `games`, `media`: `bytes`, `objectCount`), `biggestGames` (up to 50: `game`, `bytes`, `buildCount`), `inactiveBuilds` (what the build retention rule will clean: up to 50 `builds`, their `count` and `bytes`; never an active build) and `temporaryFiles` (`bytes`, `fileCount` of the measuring worker's own folder). | 7 |

## Internal calls the API makes

These are not API endpoints, but they belong to the contract between apps.

| Call | From → To | Purpose | Ph |
|---|---|---|---|
| `POST /internal/revalidate` with `{ tags: [...] }` and a shared secret | Worker → website (private network) | Refresh website cache tags after data changes. See [caching.md](./caching.md). | 3 |
| `GET /internal/preview-check` | Proxy → API | Check a preview token for a preview-host request. See [game-pipeline.md](./game-pipeline.md). | 2 |
| `GET /internal/game-origin-check` | Proxy → API | Gate and per-game headers for HTML documents on the game domain. See [game-pipeline.md](./game-pipeline.md). | 2 |
| `POST /internal/publish-scheduled` | Worker → API | Publish the scheduled games whose time has come, every minute ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)). | 2 |
| `POST /internal/external-url-checks` and `…/{gameId}` | Worker → API | Queue and run the daily recheck of external game URLs ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)). | 2 |
| `POST /internal/purge-inactive-builds` | Worker → API | The daily build retention purge, with the rules of the admin's delete. | 2 |
| `POST /internal/purge-binned-games` | Worker → API | The daily purge of games in the bin for more than 30 days, with the rules of `delete-forever` (P7-BE-12). | 7 |
| `POST /internal/analytics/refresh-rankings` | Worker → API | Clear the cached game lists and homepage, and refresh the website, after the scores or play counts changed (P7-BE-06). | 7 |
| `POST /internal/requeue-stuck-builds` | Worker → API | Queue `process-build` again for builds left `QUEUED`, or left `SCANNING` / `PROCESSING` for 90 minutes, every 5 minutes. | 2 |
| `POST /internal/pages/publish-scheduled` and `/internal/blog/posts/publish-scheduled` | Worker → API | Publish the scheduled CMS pages and blog posts whose time has come, every minute (P4-BE-09). | 4 |
| `POST /internal/seo/reports/build` | Worker → API | Build the SEO reports, daily and when an admin asks (P4-BE-05). | 4 |
| `POST /internal/submissions/{submissionId}/scan-finished` and `/internal/submissions/requeue-stuck-scans` | Worker → API | After a submission file is scanned, and every 5 minutes for stuck scans: the API moves the submission and sends the emails (P6-BE-06, [BE-0029](./decisions/BE-0029-submission-flow-details.md)). | 6 |

The two proxy checks are built (P2-BE-19). They follow the contract in
[infrastructure/proxy/README.md](../../infrastructure/proxy/README.md):

- **Request:** `GET` with `X-Internal-Secret` (`API_INTERNAL_SECRET`, compared in constant time first) and the
  facts in `X-Zappyo-*` headers.
- **Answer:** `204` with `X-Zappyo-Content-Security-Policy`, `X-Zappyo-Permissions-Policy` and, for isolated
  games, `X-Zappyo-Cross-Origin-Isolation: on`. Anything refused, a missing secret or malformed facts
  included, gets `403`, never `400`, because any other answer makes the proxy fail closed with `503`.
- They are not in the API document, and no session, CSRF check or rate limit applies to them.

`POST /internal/publish-scheduled` (P2-BE-21), the two `/internal/external-url-checks` routes (P2-BE-22) and
`POST /internal/purge-inactive-builds` and `/internal/requeue-stuck-builds` (P2-BE-23) follow the same
rules: the secret first (`403` without it), outside `/v1/`, hidden from the API document,
`Cache-Control: no-store`. The worker's `publish-scheduled-content`, `check-external-urls`,
`check-external-url`, `purge-inactive-builds` and `requeue-stuck-builds` jobs call them, and Phase 4's page, post and SEO report routes, Phase 6's two submission routes and Phase 7's `/internal/purge-binned-games` and `/internal/analytics/refresh-rankings` follow them too ([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)).
