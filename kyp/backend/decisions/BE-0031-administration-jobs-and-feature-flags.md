# BE-0031 — Phase 7 administration: the bin purge, storage snapshots, the job list, player defaults and feature flags

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P7-BE-08 system part, P7-BE-09 to P7-BE-11, P7-BE-12 `purge-soft-deleted`) |
| **Affects** | `apps/api/src/modules/audit-logs/`, `system/`, `settings/features.ts`, `games/` (`purgeBinned`, player defaults), `game-builds/origin-check.service.ts`, `common/queues/queue-inspector.ts`, `common/cache/cached-reads.ts`, `apps/worker/src/common/settings.ts`, `apps/worker/src/maintenance/measure-storage-usage.job.ts`, `purge-soft-deleted.job.ts`, `packages/validation` (`GAME_BIN_RETENTION_DAYS`, `defaultRuntimeConfigOf`, the two job specs), migrations `20261217120000` and `20261217120100`, [../api-design.md](../api-design.md), [../database-design.md](../database-design.md), [../jobs-and-worker.md](../jobs-and-worker.md), [../caching.md](../caching.md) |

## Context

[Decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) and the Phase 7 contracts
([BE-0030](./BE-0030-phase-7-contract-details.md)) say what the admin sees. Building it left choices: what
"soft-deleted rows after retention" means when only games have a bin, where the storage numbers come from and
what a job row may show, which hardcoded values become settings, how a game with no runtime configuration of
its own plays, and which routes each feature flag closes.

## Decision

### The bin purge (`purge-soft-deleted`)

- **Only games are purged.** Games are the only rows with a bin and a restore. 30 days after `deleted_at`
  (`GAME_BIN_RETENTION_DAYS`, a constant in `@zappyo/validation`) the daily job asks the API
  (`POST /internal/purge-binned-games`, as BE-0010) to delete the game forever with the admin's own
  `deleteForever` rules (BE-0012): the files job is queued first, then the rows go. The audit entry has no
  admin. At most 50 games a run, oldest first.
- **Other soft-deleted rows stay.** Categories, tags, collections, pages, posts and media are pointed at by
  other rows (`RESTRICT`), by redirects and by old links; their row is the record of what was deleted. Admin
  users are never hard-deleted (the audit log keeps their entries); players are deleted at once (BE-0024).
- **Safe to run twice, never active data.** The API checks again under the row lock that the game is still
  in the bin and was binned before the cut-off (a game restored and binned again is kept). A game with a
  build or upload running, or whose file job cannot be queued, is skipped and named in the answer.
- **The retention is a constant, not a setting.** The bin promise is shown to admins ("deleted forever after
  30 days") and a setting could shorten it without a deploy.

### Storage usage and the job list

- `measure-storage-usage` runs in the worker, which already holds the storage keys; it lists each bucket
  (`Storage.listObjects`), reads the biggest games and the builds the retention rule will clean from
  `game_builds.total_size_bytes` (the same rule as the API's purge), measures its own temporary folder, and
  saves one row a UTC day in `storage_usage_snapshots` (a second run replaces it; rows older than 366 days
  go). It runs daily at 04:15, after the build purges. The API only reads the newest row; until there is one it
  answers `NEVER_MEASURED`.
- `BUCKETS` of `@zappyo/storage` and `STORAGE_BUCKETS` of the contract stay two lists (validation imports
  no package); a worker unit test fails when they differ.
- The API reads BullMQ with its own `QueueInspector` (connected on first use, 5-second limit, `503` past it).
  A job row is built field by field and never carries the payload. The ids a job works on are read by name
  and shown only when they are ids, never for `send-email`. The error text has email addresses and links
  replaced (`[address removed]`, `[link removed]`) before it is cut, so a one-time link in an SMTP error
  cannot reach the panel.
- Failed builds leave out builds whose files were deleted and builds of binned games, as the dashboard does.

### Settings

- **One worker reader.** `readSettings(database, group)` reads any group (stored values over the defaults;
  the defaults when they no longer fit) and `isFeatureEnabled(database, flag)` reads a flag; the per-group
  helpers are gone. Each run reads again, so a saved change applies to the next run.
- **Player defaults.** A game without its own `game_runtime_configs` row plays with
  `defaultRuntimeConfigOf(games.playerDefaults)` everywhere the API or worker used `DEFAULT_RUNTIME_CONFIG`
  (public play and game page, admin runtime read, origin and preview headers, drafts from submissions, the
  submission preview). The API caches the `games` group in `settings:games` (cleared by `settings`); saving
  `games` refreshes the `games` tag too. A game's own saved configuration is never rewritten.
  `DEFAULT_RUNTIME_CONFIG` stays the last fallback when stored header values cannot be read.
- **Kept in code** (no new setting): the 30-day cleanup of ended admin sessions and tokens (security
  records an admin with `settings.manage` should not shorten), the 6-hour age of a worker's temporary folders
  (it must outlast the longest job with its retries: a technical value, not a site choice), `NEW_BADGE_DAYS`
  (the badge rules are rebuilt with the analytics badges, P7-BE-06) and the bin retention above. Adding fields
  to shared groups now would also reset them on every save from a panel screen built before them.

### Feature flags

- A route names its flag in `config: { feature }`; an `onRequest` hook answers `403 FEATURE_DISABLED` while it
  is off, reading the cached public settings (so a save applies at once). If the settings cannot be read the
  request goes through, as maintenance mode does. An unknown flag name throws (a programming error).
- `ratings`: `GET`, `PUT` and `DELETE /v1/games/{slug}/rating` (the `GET` is the widget's own vote, so it
  closes with the widget); the rating summary in public game data stays, it is catalogue data.
  `favorites`: adding, removing and syncing; `GET /v1/me/favorites` keeps answering so a player still sees
  what was saved. `gameReports`: `POST /v1/games/{slug}/reports`; staff routes are unaffected.

### Audit log

- `audit_logs` gets the `forbid_update()` trigger (updates fail with `P0001`, deletes stay possible) and an
  `(action, created_at DESC)` index for the viewer's action filter. The date filters are UTC days.

## Consequences

- An admin can trust "deleted forever after 30 days", and nothing else soft-deleted disappears on its own.
- Storage numbers are at most a day old and cost one listing a day; the API holds no new storage rights.
- Changing a player default changes how every game without its own configuration plays, at the next read
  (10 minutes at most for the API's cached group, 10 seconds for the origin decision).
- The website must treat `403 FEATURE_DISABLED` as "hidden", and read the flags from `GET /v1/settings`.
