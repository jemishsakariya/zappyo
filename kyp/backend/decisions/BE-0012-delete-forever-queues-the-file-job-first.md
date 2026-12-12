# BE-0012 — "Delete forever" queues the file job first, then deletes the row

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-12 |
| **Decided by** | The team, at P2-AD-22 (the bin's "Delete forever" had no endpoint; P2-BE-29 adds it) |
| **Affects** | `apps/api/src/modules/games/games.service.ts` (`deleteForever`), `apps/api/src/common/queues/job-producer.ts` (`delayMs`), `apps/worker/src/game-processing/delete-game-files.job.ts`, `packages/validation/src/jobs/game-processing.jobs.ts`, [../jobs-and-worker.md](../jobs-and-worker.md), [../api-design.md](../api-design.md), [../plans/phase-2-game-management.md](../plans/phase-2-game-management.md) (P2-BE-29), [../plans/phase-7-analytics-admin.md](../plans/phase-7-analytics-admin.md) (P7-BE-12) |

## Context

Deleting a game forever removes its row, and with it (by `ON DELETE CASCADE`) its builds, runtime
configuration, media and catalogue links and upload sessions. Its files live in storage: every build under
`games/{gameKey}/`, a manifest per build under `manifests/`, and uploads in quarantine. Storage is not part
of the database transaction, so one of the two can succeed while the other fails.

`delete-build-files` (P2-BE-23) cannot help: it reads the build row, which is gone once the game is.

## Decision

- **The job is added inside the transaction, before the row is deleted.** If Redis cannot take it, the
  request ends with `503 SERVICE_UNAVAILABLE` and the transaction rolls back: nothing is deleted.
- **The job carries what it needs:** the game id, its game key and the build ids. The key is checked
  against the game-key pattern, so the job can never name a folder outside `games/`.
- **The job waits for the commit.** It is added with a 15-second delay (a new `delayMs` option of the job
  producer). If it still finds the game row it deletes nothing and throws, so BullMQ tries again (8
  attempts, exponential from 1 minute). A rolled-back delete therefore ends as a failed job with every file
  kept.
- **A game key that another game now holds is never cleaned:** the files are that game's own. Keys are
  random, so this is a guard, not an expected case.
- **Upload folders are left to `cleanup-upload-sessions`**, which already deletes the quarantine folder of a
  session that no longer exists.
- **Only a game in the bin, with no build waiting or being processed and no upload still open**, can be
  deleted forever (`409 INVALID_STATE_TRANSITION`). The worker could otherwise write files after the job
  ran, and an open multipart upload is aborted only by the upload cleanup, which needs the session row.

## Why

- Queue first, then delete, means the only failure left is "files kept for a while", never "files kept
  with nothing to remove them".
- Deleting files first and then the row could lose a game's files while its row stays (a failed commit).

## Other options

- **Delete the files in the request, then the row.** Slow for big games, and a failed commit leaves a game
  without its files.
- **Mark the game "deleting" and let a sweeper job delete row and files.** One more status in every query
  for no real gain at this size.
- **A transactional outbox table.** The right tool if more jobs need this; one job does not justify it yet.

## Consequences

- P7-BE-12's `purge-soft-deleted` deletes binned games past retention through the same service call, so it
  gets the same order and the same job.
- A delete that rolls back leaves one failed `delete-game-files` job in BullMQ's failed list (kept 14
  days). A later delete of the same game replaces it (`replaceFinished`).
