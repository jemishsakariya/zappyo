# BE-0038 — Body limits per route group, server timeouts, and a database that cannot answer is a 503

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | Team (P8-BE-07) |
| **Affects** | `apps/api/src/common/http/request-limits.ts`, `apps/api/src/app.ts`, `apps/api/src/common/errors/error-handler.ts`, `packages/database/src/errors.ts`, `apps/worker/src/email/transport.ts`, `apps/worker/src/common/services.ts`, `apps/worker/src/main.ts`, [../security.md](../security.md) section 15 |

## Context

`Fastify()` was created with no `bodyLimit` or `requestTimeout`, so Fastify's defaults applied: 1 MiB for
every body and no limit on how long a request may take to arrive. Two valid admin requests can pass 1 MiB:
a long blog post (400,000 characters of editor JSON plus 200,000 of HTML, up to 3 bytes each) and the
manifest of a folder upload (up to 20,000 entries by default). A query cancelled by PostgreSQL's 30-second
statement timeout, or a full connection pool, ended as a `500 INTERNAL_ERROR`, which says "our bug" when it
means "busy, try again". Nodemailer waits up to 10 minutes for an answer by default, and the worker's own
Redis connections had no command timeout.

## Decision

1. **Body limits by route group**, set by one `onRoute` hook (`registerBodyLimits`) unless a route sets its
   own: public and internal routes 1 MiB (also the server's `bodyLimit`), `/v1/admin/…` 4 MiB,
   `POST /v1/admin/upload-sessions` 16 MiB. The analytics events route keeps its own 64 KiB.
2. **Server timeouts:** `requestTimeout` 30 s, `connectionTimeout` 2 minutes, `keepAliveTimeout` 72 s.
   Handlers get no overall timeout; every query, Redis command and outbound call they make has its own.
3. **A database that cannot answer is `503 SERVICE_UNAVAILABLE` with `Retry-After: 5`**, logged at `warn`
   with the cause: `isDatabaseUnavailableError()` in `@zappyo/database` recognises Prisma's connection and
   timeout codes (P1001, P1002, P1008, P1017, P2024), the driver's PostgreSQL codes (class 08, 53300, 57014,
   57P01–57P03, "database not reachable") and the pool's own timeout.
4. **The worker's outbound waits are bounded:** SMTP 10 s to connect, 10 s to greet, 60 s for each answer;
   the worker's own Redis connections (analytics buffer, health) 5 s to connect and per command. BullMQ's
   queue connections keep no command timeout: they wait on blocking commands by design.
5. **Database connections are budgeted:** 10 per API or worker process against PostgreSQL's default 100;
   stay under 80 in total and raise `max_connections` first to go beyond.

## Why

- Limits per group keep the public surface at 1 MiB, where a large body can only be an attack, while the
  admin panel's largest real requests still fit. The numbers come from the schemas' own caps; a folder too
  large for 16 MiB can be uploaded as a ZIP, which never passes through the API.
- A whole request in 30 s is generous for 16 MiB from our own proxy, and stops a client that sends a byte a
  second from holding a connection. Timeouts on each dependency are tighter and say which one was slow.
- `503` tells the client the truth and lets it retry; the logged cause keeps the slow query visible. Only
  failures of the database itself map to it: an error in the query (a syntax error, a constraint) stays a
  `500` or its own code.
- A mail server that hangs must not hold one of the email queue's five slots for 10 minutes; a retry later
  costs nothing.

## Consequences

- An admin request over 4 MiB, or a folder manifest over 16 MiB, gets `413 PAYLOAD_TOO_LARGE`.
- Tests: `request-limits.test.ts`, two limit tests in `uploads.routes.integration.test.ts`,
  `database-unavailable.integration.test.ts`, `errors.test.ts` (database), the timeout tests in
  `safe-fetch.integration.test.ts`, the worker's `website.test.ts` and `transport.test.ts`.
