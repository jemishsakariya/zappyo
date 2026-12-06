# BE-0010 — The worker starts the scheduled publish; the API does it

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | Team (P2-BE-21 asks for "the same service function" in the API and in a worker job) |
| **Affects** | `apps/api` (`modules/games`, `POST /internal/publish-scheduled`, `/internal/external-url-checks`), `apps/worker` (`common/internal-api.ts`, `maintenance/publish-scheduled-content.job.ts`, `maintenance/check-external-urls.job.ts`, `game-processing/check-external-url.job.ts`, `maintenance/purge-inactive-builds.job.ts`, `maintenance/requeue-stuck-builds.job.ts`, config), [../jobs-and-worker.md](../jobs-and-worker.md), [../api-design.md](../api-design.md), [../security.md](../security.md), [../../deployment.md](../../deployment.md) |

## Context

A game can be scheduled to publish at a set time. The `publish-scheduled-content` job runs every minute in
the worker, because the worker owns all scheduled work ([../jobs-and-worker.md](../jobs-and-worker.md)).
The plan asks that it publishes "with the same service function and rules as a manual publish".

Publishing is more than a status change. Under a lock on the game row, it checks the publish requirements
and the disable switch, sets the status and publish time, recounts the categories and tags, writes the
audit entry, and after the commit clears the game's cached game-origin answer in Redis. All of that lives in
the API's games service. The worker does not import API code ([../jobs-and-worker.md](../jobs-and-worker.md)
section 6), and pages and posts will be scheduled the same way in Phase 4.

## Decision

The worker job only says "now". It calls `POST /internal/publish-scheduled` on the API with
`API_INTERNAL_SECRET` in `X-Internal-Secret`, the same secret and header the proxy already uses for its
checks ([BE-0007](./BE-0007-proxy-served-game-files-and-preview-token.md)). The API runs
`gamesService.publishScheduled`, which publishes each due game with the same functions as the publish
button (`applyStatus`, the requirement check of `games.publish-rules.ts`), and answers with the games it
published and the games it sent back to `DRAFT` because they were no longer ready or were disabled.

The worker reads two more variables: `API_INTERNAL_URL` (already used by the website and the admin panel)
and `API_INTERNAL_SECRET`. Both are required.

## Why

- **One implementation.** The rules, locking, catalogue counts, audit entries and cache invalidation exist
  once, in the API. A second copy in the worker would drift, and the plan's "same function" would only be
  true on the day it was written.
- **No new shared package.** Moving the games service into a package both apps import would drag the audit
  log, the cache and the games queries out of the API for one job.
- **Already the pattern.** The proxy asks the API in the same way; the secret, its constant-time check and
  the `/internal/*` rules (outside `/v1/`, hidden from OpenAPI) are in place.
- **Moves with the worker.** It is a plain HTTP call, so the worker can still move to its own server
  ([../jobs-and-worker.md](../jobs-and-worker.md) section 1) as long as it can reach the API privately.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Worker calls an internal API route (chosen) | One implementation; existing secret and pattern | The job needs the API to be up; one more variable for the worker |
| Worker publishes in the database itself, with shared pure rules | No HTTP call | Locking, counts, audit and cache clearing copied into the worker |
| Move the games service into a shared package | One implementation, no HTTP | Large move of API internals for one job; the worker gains API dependencies |
| A timer inside the API process | No worker involved | Every API instance would run it; scheduled work belongs in the worker |

## Consequences

- If the API is down, the job fails and BullMQ retries it; the next minute's run publishes whatever is due
  anyway. A scheduled game is late by at most the API's downtime, never published twice: each game is
  handled under its row lock, and a game no longer `SCHEDULED` or not yet due is skipped.
- A scheduled game that no longer meets the requirements, or was disabled, goes back to `DRAFT` with an
  audit entry (`games.schedule_cancelled`, no admin) listing what is missing, so it does not stay
  "scheduled" with a time in the past.
- `API_INTERNAL_SECRET` is now known to three services (API, proxy, worker). It is rotated on all three
  together ([../../deployment.md](../../deployment.md)).
- Phase 4 adds pages and posts to the same route and job.

## Used again: the external URL recheck (P2-BE-22)

The daily recheck of external game URLs follows the same decision. Checking a URL means the safe fetch
(security.md section 10), the trusted domains setting, saving the result only if the address did not
change meanwhile, and an audit entry when the status changes; all of that is in the API, next to the admin's
own **Save**. So the worker's `check-external-urls` calls `POST /internal/external-url-checks`, where the API
queues one `check-external-url` job per published external game, and each of those jobs calls
`POST /internal/external-url-checks/{gameId}`. Outbound requests to admin-typed addresses stay in one place,
the API's `safe-fetch.ts`; the worker makes none.

## Used again: build retention and the stuck-build sweep (P2-BE-23)

Deleting a build's files has rules: never the live build, never one being processed, under the game's row
lock so an activation cannot run at the same time, `files_deleted_at` set in the same transaction, and an
audit entry. The daily retention purge must keep exactly those rules, so the worker's
`purge-inactive-builds` calls `POST /internal/purge-inactive-builds`, where the API runs the admin's own
delete for each build beyond the retention settings and queues `delete-build-files`. Queuing
`process-build` again for a build left `QUEUED` uses the API's job producer and its stable-id rule, so
`requeue-stuck-builds` calls `POST /internal/requeue-stuck-builds`.

What the API does not have to decide stays in the worker: `delete-build-files` (it checks the rules again
and deletes), `apply-build-headers`, `cleanup-upload-sessions` and `cleanup-temp-files` read and change
the database and storage directly. That is the line this decision draws: rules in the API, plain
housekeeping in the worker.

## When to revisit

If the worker needs many API operations, a small typed internal client generated from the API's schemas
may be worth it. If the worker moves to a network that cannot reach the API, this needs a queue in the
other direction instead.
