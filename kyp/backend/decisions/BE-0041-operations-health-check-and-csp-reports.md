# BE-0041 — The operations health check and the CSP report route

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team, while building P8-PL-08, P8-BE-12 and the collecting part of P8-FE-07 |
| **Affects** | `apps/worker/src/operations/`, `apps/worker/src/security-scanning/clamav-client.ts` (`version()`), `apps/worker/src/config/config.ts` (`OPERATIONS_*`), `packages/validation` (`CHECK_OPERATIONS_HEALTH`, the CSP report contract), `apps/api/src/modules/security/`, `apps/api/src/common/auth/csrf.ts`, `apps/api/src/common/rate-limit/buckets.ts`, [../jobs-and-worker.md](../jobs-and-worker.md), [../api-design.md](../api-design.md), [../security.md](../security.md), [../../deployment.md](../../deployment.md) section 10; refines [decision 0031](../../decisions/0031-phase-8-production-rules.md) section 3 |

## Context

Decision 0031 settled that alerts come from a worker job, `check-operations-health`, that reports each
breach to Sentry under a fixed name, and that the website's CSP reports go to our own
`POST /v1/security/csp-reports`, keeping only the directive, the blocked host and the page path. Left open:
what exactly each check reads, its thresholds, what happens when a check itself fails, and how a route that
browsers call on their own fits the API's CSRF, rate-limit and body rules.

## Decision

### The health check

1. **Every 5 minutes on the `maintenance` queue, one attempt.** A failed run is not retried: the next one is
   five minutes away. It can be run by hand: `pnpm --filter @zappyo/worker run-job check-operations-health`.
2. **The checks, each with a fixed event name** (Sentry's alert rules match the names):

   | Check | Reads | Problem when (default) | Event |
   |---|---|---|---|
   | `queues` | each queue's waiting and prioritised count, its oldest waiting job, and its newest failed jobs (BullMQ, the lists the System routes read) | more than 500 waiting; a job waiting over 15 minutes; 5 or more jobs failed for good in the last hour. A paused queue's waiting jobs are left alone | `operations.queue-backlog`, `operations.queue-stalled`, `operations.failed-jobs` (one issue per queue) |
   | `failed-builds` | `game_builds` with status `FAILED` changed in the last hour (the System route's table; `REJECTED` is the expected answer to a bad upload, so it is not counted) | 3 or more | `operations.failed-builds` |
   | `disk-temp`, `disk-data` | `statfs` of the worker's temporary folder and of `OPERATIONS_DATA_VOLUME_PATH` (nearest existing folder) | under 10 % free | `operations.disk-space-low` (one issue per volume) |
   | `backup` | the change time of `OPERATIONS_BACKUP_MARKER_PATH`, a file the backup job touches after each good backup | older than 26 hours, or missing | `operations.backup-stale` |
   | `certificate` | the PEM file at `OPERATIONS_TLS_CERTIFICATE_PATH` (its first certificate) | expires within 14 days | `operations.certificate-expiring` |
   | `clamav-signatures` | clamd's `VERSION` answer (`ClamAV 1.5.5/27482/<date>`), the date read as UTC | built over 48 hours ago, or none loaded | `operations.clamav-signatures-stale` |

   Every threshold is an `OPERATIONS_*` variable with the default above. A check whose path is not set is
   skipped with an `info` log line and sends nothing.
3. **Each problem is logged at `warn` and sent with `captureEvent`** at level `warning`, tagged with the check
   and its numbers (queue, waiting count, minutes, free percent, hours, days left). Events with the same
   name and group (queue or volume) are one issue in Sentry, whose count rises every 5 minutes while the
   problem lasts.
4. **A check that throws is reported as `operations.check-failed`** (level `error`, grouped by check, its
   reason scrubbed) and the other checks still run. The job itself then finishes; only a broken job
   (no probes) fails.
5. **The probes are separate from the rules** (`operations-probes.ts` reads; `operations-checks.ts` decides),
   so every rule is tested with fakes and the probes against the real Redis, database, ClamAV and files.

### The CSP report route

6. **`POST /v1/security/csp-reports` takes both report shapes**: `application/csp-report` (the `report-uri`
   body) and `application/reports+json` (a Reporting API delivery, up to 20 reports). The two content types
   are parsed as JSON only inside the route's own Fastify scope, so no other route accepts them. Body limit
   16 KB; the `csp-report` rate-limit bucket (30 a minute per address, fails open). It always answers `204`
   with `no-store` once the body has a known shape (`400` otherwise, `413` over the limit).
7. **It needs no `Origin` header.** Browsers send reports by themselves, often without one, so the route is
   marked `config: { browserReport: true }` and the CSRF origin check skips it. It changes no data and
   returns nothing, so a forged report can only add a count.
8. **Of a report the API keeps the directive, the blocked host and the page path**, and only for a page of
   our website (`WEB_ORIGIN`): the effective directive (or the first word of the violated one), the blocked
   resource's host with its port, or its scheme for `data:`/`blob:`, or the browser's keyword (`inline`,
   `eval`); the page's path without query or fragment. Script samples, referrers, the full addresses and
   the visitor's address are dropped. Each kept violation is logged at `info` and counted with
   `captureEvent('csp-violation')`, grouped by directive and blocked host.

## Why

- Fixed names and groups make Sentry's alert rules simple ("an event named `operations.backup-stale`") and
  keep one issue per real problem instead of one per run.
- Paths, not service addresses, keep the check honest about what the worker can see: the server's operator
  mounts the data volume, the backup marker and the certificate read-only into the worker (P8-PL-04).
- Keeping only three fields makes the reports useful for fixing the policy without collecting anything
  about the visitor.

## Alternatives considered

- **A metrics server (Prometheus, OpenTelemetry).** Decided against for launch in decision 0031.
- **Counting `REJECTED` builds as failures.** A rejected build is the system working; it would alert on
  every bad upload.
- **Sending CSP reports straight to Sentry's report endpoint.** Visitors' browsers would talk to a third
  party, which decision 0031 rules out.

## Consequences

- The production stack must give the worker the data volume, the backup marker and the certificate, and
  the backup job must touch the marker (P8-PL-04, P8-PL-06).
- Alert rules are made in the owner's Sentry project once it exists (Blocked row).

## When to revisit

When real traffic shows the defaults are too noisy or too quiet, or when a metrics stack is added.
