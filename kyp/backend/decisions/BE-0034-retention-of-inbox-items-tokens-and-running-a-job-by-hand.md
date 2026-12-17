# BE-0034 — Closed inbox items go after 2 years, every session and token after 30 days, and a repeatable job can be run by hand

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P7-BE-12 the rest, P7-FE-07's browser test) |
| **Affects** | `apps/worker/src/maintenance/cleanup-expired-sessions.job.ts`, `purge-old-inbox-items.job.ts`, `apps/worker/src/run-job.ts`, `common/services.ts`, `jobs.ts`, `packages/validation` (`INBOX_RETENTION_DAYS`, `PURGE_OLD_INBOX_ITEMS`), `apps/web/tests/site-wide/rankings.spec.ts`, [../database-design.md](../database-design.md) section 14, [../jobs-and-worker.md](../jobs-and-worker.md) |

## Context

The data-retention table (database-design.md section 14) still had rows no job implemented: contact
messages and game reports ("2 years, delete"), and the sessions and tokens of players and developers
(`cleanup-expired-sessions` only knew admin sessions and tokens). Its token row said "7 days after expiry",
but the job built in Phase 1 deletes admin tokens 30 days after use or expiry, and BE-0031 kept that period
in code. Separately, the website's browser test of the calculated lists (P7-FE-07) needs the worker's
`compute-trending` to turn its seeded statistics into scores, and the website's tests run no worker.

## Decision

1. **Closed inbox items are deleted 2 years after they were received and closed.** A new daily worker job,
   `purge-old-inbox-items` (04:45 UTC), deletes contact messages and game reports that are `RESOLVED` or
   `DISMISSED`, were created more than `INBOX_RETENTION_DAYS` (730, a constant in `@zappyo/validation`) ago
   and were closed more than that long ago too (`resolved_at`, or the last change when it is empty). An open
   item (`NEW`, `IN_PROGRESS`) is never deleted, however old. Their history rows go by `ON DELETE CASCADE`.
   No audit entry: inbox work stays out of the audit log (BE-0028); the job logs its counts.
2. **One 30-day period for every session and token.** `cleanup-expired-sessions` also deletes player
   sessions that ended or expired, and player and submission (developer) tokens that were used or expired,
   more than 30 days ago. The retention table's token row now says 30 days, as the code always did.
3. **A repeatable job can be run once by hand.** `pnpm --filter @zappyo/worker run-job <name>` (or
   `node dist/run-job.js <name>`) runs one job of the repeatable schedule now, outside the queue, with the
   same services the worker builds (`common/services.ts`, shared with `main.ts`), and exits 0, 1 (the job
   failed) or 2 (not a repeatable job). Jobs with a payload of their own are refused: they are only ever
   queued. The website's `site-wide/rankings.spec.ts` runs `compute-trending` this way.

## Why

- The inbox rule is a plain delete with no API rule behind it, so it belongs in the worker (BE-0031 puts
  only rows with API rules, such as a game's delete forever, behind an `/internal/*` route).
- Counting from both dates keeps the promise for an item reopened or closed late: the staff who closed it
  always have two years with it. An open item still needs someone, so deleting it would lose work.
- The 2 years and the 30 days are records an admin with `settings.manage` should not shorten without a
  deploy, as BE-0031 decided for the admin sessions and the bin: constants, not settings.
- A token is useless once used or expired; deleting it after 7 or 30 days changes nothing for anyone. One
  period for every kind keeps one rule in one job, and it was already the built and tested one.
- Every repeatable job is safe to run late, twice or beside the scheduled run (jobs-and-worker.md section
  5), so running one by hand is safe. It lets an operator score again at once after changing the
  `analytics` settings, and lets a browser test run the real job without starting a worker that would also
  roll up and flush the test traffic of every other test on its schedule.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Inbox purge through an API `/internal/*` route | Same path as the bin purge | No API rule to reuse; one more route for a plain delete |
| Count the 2 years from `created_at` only | Simplest | An item closed last week but received 2 years ago would vanish at once |
| Delete old open items too | The table said only "2 years" | Loses a report nobody has handled yet |
| Tokens after 7 days, as the table said | Matches the old text | Changes Phase 1 behaviour BE-0031 kept, for no gain |
| Start the worker in the website's browser tests and queue the job | No new entry point | Its schedules would flush and roll up every test's analytics traffic and rescore games mid-run |
| Recompute the scores inside the browser test | No worker code | Tests a copy of the formula, not the job |

## Consequences

- Every row of the retention table has a job or a "kept" rule.
- An operator can run any repeatable job once from the worker's container; the scheduled run still comes.
- `run-job` and `main.ts` share how services are built, so a new service is added in one place.
- If the inbox ever gets an "archive" state, the purge's status list must be revisited.

## When to revisit

If the owner wants a different inbox period, or a legal request needs inbox items deleted sooner: then the
period becomes a setting.
