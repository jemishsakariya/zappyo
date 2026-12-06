# Phase 1 — Foundation · Backend

| | |
|---|---|
| **Status** | Done |
| **Area** | Backend |
| **Depends on** | Platform steps P1-PL-01 to P1-PL-06 in [../../plans/phase-1-foundation.md](../../plans/phase-1-foundation.md) (decisions confirmed, monorepo, shared config, Docker services, `.env.example`) |
| **Last updated** | 2026-12-05 |

## Goal

A running API and worker with a real database, where an admin can log in with a password and two-factor,
every admin route is protected by a permission, every change is audit-logged, and files can be stored in
Garage through one package. No game features yet. Everything later phases build on exists and is tested.

## Read first

- [../README.md](../README.md), [../folder-structure.md](../folder-structure.md), [../conventions.md](../conventions.md)
- [../auth-and-permissions.md](../auth-and-permissions.md), [../database-design.md](../database-design.md) (sections 1, 3, 11, 13, 15)
- [../storage.md](../storage.md), [../jobs-and-worker.md](../jobs-and-worker.md), [../security.md](../security.md), [../testing.md](../testing.md)
- [../../api-design.md](../../api-design.md), [../../security.md](../../security.md)

## In scope / Out of scope

- **In:** `apps/api` and `apps/worker` skeletons; config, logging, errors, validation, OpenAPI; database
  package and first migrations; Redis helpers and rate limiting; admin authentication, sessions, CSRF,
  two-factor, brute-force protection; roles and permissions; audit log writing; settings engine; storage
  package; email job for invites and password reset.
- **Out:** games, builds, uploads, categories, media (Phase 2); player accounts (Phase 3); audit-log and
  settings screens beyond the base (Phase 7); production deployment (Phase 8).

## Steps

### API skeleton

- [x] **P1-BE-01 — Create the API app**
  - **Do:** Create `@zappyo/api` with Fastify 5. `app.ts` builds the app; `main.ts` only starts it. Add
    graceful shutdown on `SIGTERM` (stop accepting, finish requests, close connections).
  - **Where:** `apps/api/src/app.ts`, `main.ts`, `package.json`, `tsconfig.json`, `vitest.config.ts`.
  - **Depends on:** P1-PL-02, P1-PL-03.
  - **Done when:** `pnpm --filter @zappyo/api dev` starts on port 4000 and stops cleanly on `SIGTERM`.
  - **Tests:** the app builds and answers an unknown route with the standard `404` error body
    (`src/app.test.ts`, through `app.inject()`, so it runs with the unit tests); integration — the real
    process starts, answers `/health/live` and exits with code 0 on `SIGTERM` (`src/main.integration.test.ts`).

- [x] **P1-BE-02 — Config module**
  - **Do:** Read and validate every environment variable once with Zod. Export a frozen, typed `config`.
    Fail at startup with the variable's name when one is missing or wrong.
  - **Where:** `apps/api/src/config/config.ts`; add each variable to `.env.example`.
  - **Depends on:** P1-BE-01.
  - **Done when:** no other file reads `process.env` (lint rule on).
  - **Tests:** unit — valid env parses; a missing required variable throws naming it; a wrong type throws.
  - **Result (2026-12-05):** `parseConfig()` (pure, used by tests) and `loadConfig()` (reads `process.env`,
    used by main.ts) return a deep-frozen config. `DATABASE_URL` is the first required variable; its missing
    test passes.

- [x] **P1-BE-03 — Logger and request ids**
  - **Do:** Set up Pino with the redaction list. Give every request a `requestId` (reuse the proxy's
    `X-Request-Id` when trusted), return it in the response header, attach it to `request.log`.
  - **Where:** `apps/api/src/common/logger/`, `common/http/request-id.ts`, `common/http/trusted-proxies.ts`
    (trusted proxies come from `API_TRUSTED_PROXIES`).
  - **Depends on:** P1-BE-02.
  - **Done when:** every log line of a request carries the same id.
  - **Tests:** unit — redaction hides `password`, `cookie`, `authorization`, `token`. Integration — the
    response has `X-Request-Id`; an incoming id from a trusted proxy is reused.

- [x] **P1-BE-04 — Typed errors, error handler, response helpers**
  - **Do:** Create the error classes and the central handler from [../conventions.md](../conventions.md)
    section 3. Add `dataOf()` / `listOf()` response helpers and the `paginate()` helper. Also set the API
    response headers from [../security.md](../security.md) section 6 on every response.
  - **Where:** `apps/api/src/common/errors/`, `common/http/` (`paginate.ts`, `security-headers.ts`).
    `dataOf()` / `listOf()` are Zod schema builders, so they live in `packages/validation/src/common/` where
    the website and admin panel can use them too.
  - **Depends on:** P1-BE-03.
  - **Done when:** any thrown error becomes the documented error body; unknown errors become a generic `500`.
  - **Tests:** unit — each error class maps to its status and code; a Zod failure becomes `VALIDATION_ERROR`
    with `details`; an unknown error hides its message; known Prisma errors map to `409` and `404`. Unit —
    `paginate()` meta for first, middle, last and empty pages; page size above the maximum is refused.

- [x] **P1-BE-05 — Validation package base and OpenAPI**
  - **Do:** Create `@zappyo/validation` with `common/` schemas (pagination query, id params, slug, error
    body, error codes, glossary enums). Wire `fastify-type-provider-zod` and `@fastify/swagger`. Serve
    Swagger UI outside production only.
  - **Where:** `packages/validation/src/common/`, `apps/api/src/common/openapi/`.
  - **Depends on:** P1-BE-04.
  - **Done when:** a sample route's schema appears in the generated OpenAPI document. The sample route is
    `GET /health/live` (the process-only half of P1-BE-08).
  - **Tests:** unit — slug, id and pagination schemas accept and refuse the right values. Integration — the
    OpenAPI JSON is produced and lists the sample route; Swagger UI is absent when `NODE_ENV=production`.

### Database

- [x] **P1-BE-06 — Database package and baseline migration**
  - **Do:** Create `@zappyo/database` with Prisma (check Prisma 8 vs 7 as [../../tech-stack.md](../../tech-stack.md)
    says and record the result there). Add the client with pool settings, `runInTransaction()`, and a
    baseline migration that enables the `pg_trgm` extension. Add `db:migrate`, `db:deploy`, `db:seed` scripts.
  - **Where:** `packages/database/`.
  - **Depends on:** P1-PL-06.
  - **Done when:** migrations apply to a fresh local database with one command (`pnpm db:deploy`).
  - **Result (2026-12-05):** Prisma 8 is still a release candidate, so Prisma 7.10.1 (recorded in
    tech-stack.md). The client uses the `pg` driver adapter; Prisma error checks are exported so apps never
    import Prisma.
  - **Tests:** integration — migrations apply to an empty database; `runInTransaction()` rolls back when the
    callback throws.

- [x] **P1-BE-07 — Backend test setup**
  - **Do:** Build the test infrastructure from [../testing.md](../testing.md) section 2: Docker `test`
    profile use, fresh migrated database, per-file isolation, `buildTestApp()`, factory pattern.
  - **Where:** `apps/api/test/setup.ts`, `test/helpers/`.
  - **Depends on:** P1-BE-06.
  - **Done when:** `pnpm --filter @zappyo/api test` (unit) and `test:integration` run their files in parallel,
    in any order.
  - **Result (2026-12-05):** a template database per suite, copied into a private database per test file
    (`useTestDatabase()`), `buildTestApp()` with readable log lines, and the `#test/…` import alias. Test-data
    factories need tables, so the first ones are written with P1-BE-11.
  - **Tests:** a sample integration test proves two test files do not see each other's rows.

- [x] **P1-BE-08 — Health endpoints**
  - **Do:** `/health/live` (process only) and `/health/ready` (database, Redis, storage). Not exposed through
    the public proxy.
  - **Where:** `apps/api/src/modules/health/`.
  - **Depends on:** P1-BE-06, P1-BE-09, P1-BE-22 (ready check grows as each dependency arrives).
  - **Done when:** `ready` is `503` with the failing dependency named when one is down.
  - **Tests:** integration — live is `200`; ready is `200` with all up and `503` when the database check fails.
  - **Built (2026-12-05):** live and ready; ready checks the database, Redis and storage (all three buckets).
    Tests: live `200`; ready `200` with all up; `503` naming the database, Redis or storage when each one is
    down.

### Redis, limits, crypto

- [x] **P1-BE-09 — Redis client, cache helper, rate limiting**
  - **Do:** One Redis client with the key prefix rule. Cache helper with TTL and safe fallback. Rate-limit
    plugin with named buckets from [../security.md](../security.md) section 2; `429` with `Retry-After`.
  - **Where:** `apps/api/src/common/cache/`, `common/rate-limit/`.
  - **Depends on:** P1-BE-04.
  - **Done when:** a route can opt into a bucket with one line of config.
  - **Tests:** unit — key builder. Integration — the limit triggers at the right count and resets; cache
    read falls back when Redis errors.
  - **Built (2026-12-05):** `cache/redis.ts` (client that fails fast while Redis is down, key builder with an
    optional per-test scope), `cache/cache.ts` (`getOrLoad` with a Zod schema and TTL, `invalidate`),
    `rate-limit/` (fixed-window counters, subjects hashed with SHA-256, `config: { rateLimit: 'bucket' }` on a
    route, global buckets by path). Fail-closed buckets answer `503 SERVICE_UNAVAILABLE` when Redis is down.
    Tests: key builder, cache fallback and fail-open/closed with Redis down (unit); limit count, `429` with
    `Retry-After`, window reset, per-subject counting, cache hit/TTL/invalidate/wrong shape (integration).

- [x] **P1-BE-10 — Crypto helpers**
  - **Do:** argon2id hash and verify with re-hash on old parameters; random token generation; SHA-256 token
    hashing; AES-256-GCM `encryptSecret` / `decryptSecret` with key version; HMAC token signing helper.
  - **Where:** `apps/api/src/common/crypto/`.
  - **Depends on:** P1-BE-02.
  - **Done when:** no other file imports a crypto library directly.
  - **Tests:** unit — hash verifies, wrong password fails, old-parameter hash triggers re-hash; encrypt then
    decrypt round-trips; tampered ciphertext fails; signed token rejects a changed payload and an expired time.
  - **Built (2026-12-05):** `common/crypto/` — `password.ts` (argon2id, 19 MiB, t=2, p=1; `verifyPassword`
    returns `{ valid, needsRehash }`), `tokens.ts` (`generateToken`, `randomHex`, `sha256Hex`, `safeEqual`),
    `secret-box.ts` (`createSecretBox(current, previous)` with `encryptSecret`, `decryptSecret`,
    `usesOldKey`), `signed-token.ts` (`createTokenSigner({ purpose, secret })`). Config reads
    `ENCRYPTION_KEY`, `ENCRYPTION_KEY_VERSION` and `ENCRYPTION_KEYS_PREVIOUS`. The API's lint config refuses
    `node:crypto` and `argon2` anywhere in `src/` outside `common/crypto/` (tests excepted); the request id
    and rate-limit code now use the helpers. Tests: all listed above, plus wrong purpose, wrong secret,
    malformed tokens, unknown key version, rotation, and config validation.

### Admin authentication

- [x] **P1-BE-11 — Account tables and seed**
  - **Do:** Migration for `admin_users`, `admin_sessions`, `admin_recovery_codes`, `admin_auth_tokens`,
    `roles`, `permissions`, `admin_user_roles`, `role_permissions`. Seed the permission list, the eight
    system roles and the first Super Admin (invite link printed, no password in code). Add the first test-data
    factories (`createAdminUser()`, `createRole()`) in `apps/api/test/helpers/factories/` (from P1-BE-07).
  - **Where:** `packages/database/prisma/`, `prisma/seed/permissions.ts`.
  - **Depends on:** P1-BE-06.
  - **Done when:** the seed is safe to run twice and the role table matches [../auth-and-permissions.md](../auth-and-permissions.md).
  - **Tests:** integration — seed twice gives the same rows; every permission in code exists in the table;
    email uniqueness is case-insensitive.
  - **Built (2026-12-05):** migration `add_admin_accounts`; the permission list and roles in
    `@zappyo/validation` (`permissions/permissions.ts`, used by the seed, the API guard and the admin panel);
    seed functions in `packages/database/src/seed/` (exported as `@zappyo/database/seed`, also run on every
    test template) with `prisma/seed/seed.ts` as the entry; invite link to `ADMIN_ORIGIN/reset-password`.
    Emails are stored lowercase with a check constraint and a partial unique index (BE-0008). Factories
    `createAdminUser()` and `createRole()`. Tests: the three above, plus owner edits kept on re-seed, new
    permission added to its roles, removed permission reported, soft-deleted email reusable, invite stored
    hashed and replaced on re-run, nothing changed once a password is set, factories.

- [x] **P1-BE-12 — Login, sessions and the session plugin**
  - **Do:** `POST /v1/admin/auth/login`, `GET …/session`, `POST …/logout`, session list and revoke. Hashed
    token in Postgres, short Redis copy, `__Host-zappyo_admin` cookie (dev variant without prefix), idle and
    absolute timeouts, `adminSession` plugin that loads the admin and permission set.
  - **Where:** `apps/api/src/modules/admin-auth/`, `common/auth/`, `packages/validation/src/admin-auth/`.
  - **Depends on:** P1-BE-09, P1-BE-10, P1-BE-11.
  - **Done when:** a seeded admin can log in and read their session; logout ends it at once.
  - **Tests:** integration — correct and wrong password; same body for unknown email and wrong password;
    cookie flags; idle expiry and absolute expiry (fake clock); revoked session refused immediately; Redis
    down still authenticates from Postgres; raw token is not in the database.
  - **Built (2026-12-05):** `modules/admin-auth/` (sessions repository and service with a 60-second Redis
    copy, login with a dummy hash for unknown emails and re-hash on old parameters, routes),
    `common/auth/` (cookie helper, CSRF token derivation, the route guard with `public`, `any-session`,
    `authenticated` and permission values — the permission check itself is tested with P1-BE-16),
    `common/time/clock.ts` (manual clock for tests), `@zappyo/validation` admin-auth schemas and the error
    code `INVALID_CREDENTIALS`. New API variables `WEB_ORIGIN` and `ADMIN_ORIGIN` (https required in
    production; http gives the dev cookie). `global-admin` now counts per session. Tests: all listed above,
    plus pending lifetime (10 minutes), another admin's session (404), disabled admin refused, pending
    session gets `TOTP_REQUIRED`, cookie without the prefix ignored, factory `createAdminSession()`.

- [x] **P1-BE-13 — CSRF protection**
  - **Do:** `Origin` check and `X-CSRF-Token` check on every state-changing request with a session. Token
    returned by the session endpoint, stored hashed.
  - **Where:** `apps/api/src/common/auth/csrf.ts`.
  - **Depends on:** P1-BE-12.
  - **Done when:** the check applies automatically; a route cannot forget it.
  - **Tests:** integration — missing token, wrong token, wrong origin and missing origin each give
    `403 CSRF_FAILED`; a valid session cookie and token with a game-host `Origin`
    (`https://{gameKey}.<GAME_DOMAIN>`) gives `403 CSRF_FAILED`; a cookie with our cookie name but without
    the `__Host-` prefix is ignored; `GET` is unaffected.
  - **Built (2026-12-05):** `common/auth/csrf.ts`, one `onRequest` hook after the admin guard. The origin
    check applies to every state-changing `/v1/` request (admin origin for admin routes, website origin for
    the rest); the token check to requests with an admin session on non-public routes. The CSRF token is
    derived from the session token (`common/auth/csrf-token.ts`, from P1-BE-12). Tests: all listed above,
    plus the website origin refused on admin routes, the admin origin refused on public routes, and the
    login route checked by origin only. Test helper `adminWriteHeaders(token)`.

- [x] **P1-BE-14 — Two-factor (TOTP)**
  - **Changed by P1-BE-24 (2026-12-05):** two-factor is optional and off by default (decision 0019); enrol
    and confirm need a full session, and confirm no longer activates a session.
  - **Do:** Enrol, confirm, verify, recovery codes and regenerate. Pending session states that can reach
    only two-factor routes. Token rotation when the session becomes `ACTIVE`. Secret stored encrypted. Code
    replay blocked.
  - **Where:** `apps/api/src/modules/admin-auth/totp.*`.
  - **Depends on:** P1-BE-12.
  - **Done when:** no admin route answers a session that has not passed two-factor.
  - **Tests:** unit — code check with the allowed window. Integration — enrol and confirm; verify with a
    valid code; the same code twice is refused; recovery code works once; pending session gets
    `401 TOTP_REQUIRED` elsewhere; token changes after verification.
  - **Built (2026-12-05):** primitives in `common/crypto/totp.ts` (otpauth, kept with the other crypto and
    behind the same lint rule) and the flows in `modules/admin-auth/totp.service.ts` and
    `totp.admin-routes.ts`. Migration `add_admin_totp_state` adds `totp_pending_secret_encrypted` and
    `totp_last_used_step`: replay protection lives in PostgreSQL (conditional update) instead of Redis, so it
    survives a Redis flush and two requests at once. Enrol returns the secret and `otpauth://` link; the admin
    panel draws the QR code. Re-enrolling from a full session ends other sessions. Tests: all listed above,
    plus wrong first code, a `PENDING_TOTP` session cannot enrol a new secret, re-enrolment ends other
    sessions, recovery code regeneration needs the password. Test helpers `loginAsAdmin()` and
    `encryptForTest()`.

- [x] **P1-BE-15 — Brute-force protection**
  - **Do:** Per-IP limit and per-account lockout with growing lock time, shared by password and two-factor
    failures. Counters in Redis, lock also saved on the account. Same response for every failure reason.
  - **Where:** `apps/api/src/modules/admin-auth/lockout.ts`.
  - **Depends on:** P1-BE-12, P1-BE-14.
  - **Done when:** defaults match [../auth-and-permissions.md](../auth-and-permissions.md) section 8 and are configurable.
  - **Tests:** integration — account locks after the limit and unlocks after the time (fake clock); lock time
    doubles; a correct password during lock is still refused; lock survives a Redis flush.
  - **Built (2026-12-05):** `lockout.ts` with `DEFAULT_LOCKOUT_POLICY` (passed through `buildApp`), used
    by login, two-factor confirm and verify, and recovery-code regeneration. Change from the plan: the
    account counter is not in Redis. It is `failed_login_count`, raised with a conditional update, so the
    database is the one source and a Redis flush cannot reset it; the per-IP part is the `admin-login`
    rate-limit bucket. Migration `add_admin_lock_count` adds `lock_count` for the doubling. A full sign-in
    resets everything. Tests: all listed above, plus attempts during a lock do not count, wrong two-factor
    codes count toward the same lock, a full sign-in resets the count, a smaller policy is obeyed; unit
    tests for the lock length.

- [x] **P1-BE-16 — Permission guard**
  - **Do:** Guard that reads `config.permission` on each route. `authenticated` marker for own-account
    routes. Startup check that every `/v1/admin/` route declares a permission. (The guard itself was built
    with P1-BE-12, because the session routes need it; this step adds the startup check and its tests.)
  - **Where:** `apps/api/src/common/auth/permission-guard.ts`.
  - **Depends on:** P1-BE-12.
  - **Done when:** the API refuses to start if an admin route has no permission.
  - **Tests:** unit — startup check throws for an undeclared route. Integration — no session `401`; missing
    permission `403`; right permission `200`; one generic test walks every registered admin route and
    asserts both refusals.
  - **Built (2026-12-05):** an `onRoute` hook in `registerAdminGuard` throws on an admin route without a
    valid `config.permission`, and records every admin route in `app.adminRoutes`. Tests: unit — undeclared
    and misspelt permissions throw, declared routes are listed, other routes are left alone; integration —
    the generic walk (no session `401`, pending two-factor `401 TOTP_REQUIRED`, missing permission `403`) and
    a test route with `games.view` (`401`, `403`, `200` directly and through the Super Admin role). Until
    P1-BE-18 no app route uses a permission key, so the walk's `403` part starts checking routes then.

- [x] **P1-BE-17 — Audit log base**
  - **Do:** `audit_logs` table and `recordAuditLog(tx, entry)` that writes inside the caller's transaction
    and strips secrets from details. Log the auth events listed in [../security.md](../security.md) section 8.
  - **Where:** `packages/database/prisma/`, `apps/api/src/common/audit/`, `modules/audit-logs/` (write side only).
  - **Depends on:** P1-BE-11.
  - **Done when:** login, logout, failed login and two-factor events create entries.
  - **Tests:** integration — entry is written with the change and rolled back with it; `password`, `token`
    and `secret` keys never reach `details`.
  - **Built (2026-12-05):** `audit_logs` table (migration `add_audit_logs`); `common/audit/` with
    `createAuditLog({ database, hashIp })`, whose `record(entry, transaction?)` replaces the planned
    `recordAuditLog(tx, entry)` (services without a transaction, like a failed sign-in, still need to
    write), `removeSecrets()` and the `AUDIT_ACTIONS` list. The read side (`modules/audit-logs/`) comes with
    its list endpoint. New: `common/http/request-context.ts` (ip, user agent, request id, passed from routes
    to services) and a keyed IP hash (`common/crypto/ip-hash.ts`), now also used for `admin_sessions.ip_hash`.
    Auth events are written right after the event, not in a transaction (documented in ../security.md §8).
    Tests: integration — saved with the change and undone with it; secrets never stored; system entries
    have no request fields; sign-in, wrong code, sign-out, failed sign-in (reason, no typed email or
    password), lockout, enrolment and recovery-code events; unit — `removeSecrets`, IP hash.

- [x] **P1-BE-18 — Admin users and roles**
  - **Do:** The `admin-users` endpoints in [../api-design.md](../api-design.md): list, invite, edit, disable,
    enable, reset two-factor, roles CRUD, permission list. Role or status changes end that admin's sessions.
    The last Super Admin is protected.
  - **Where:** `apps/api/src/modules/admin-users/`, `packages/validation/src/admin-users/`.
  - **Depends on:** P1-BE-16, P1-BE-17.
  - **Done when:** an admin with `admin-users.manage` can run the full account lifecycle.
  - **Tests:** integration — each route's happy path and refusals; changing roles clears the cached session;
    disabling ends sessions; last Super Admin cannot be disabled or demoted; system roles cannot be deleted.
  - **Built (2026-12-05):** `modules/admin-users/` (accounts and roles split into `admin-users.*` and
    `roles.*` files; pure rules in `admin-users.rules.ts`). Added beyond the plan: an admin cannot give,
    take away or manage permissions they do not hold (else `admin-users.manage` alone could reach Super
    Admin); the Super Admin role cannot be changed; nobody disables themselves or resets their own
    two-factor; a role permission change refreshes holders' cached sessions instead of ending them. New
    error codes `LAST_SUPER_ADMIN`, `SYSTEM_ROLE`, `ROLE_IN_USE`. The invite link goes to an
    `InviteSender` that logs it outside production until P1-BE-20 queues the email. Tests: all listed
    above, plus stale edits, email taken, unknown role, escalation refused for invite, role create and
    account management, self-disable and self-reset refused, two-factor reset clears codes and sessions,
    audit entries; the generic route walk now checks the `403` of all 13 new routes.

### Worker, email, settings, storage

- [x] **P1-BE-19 — Worker skeleton and queue producers**
  - **Do:** Create `@zappyo/worker` with the five queues, `defineJob()`, the scheduler for repeatable jobs,
    structured logging and graceful shutdown. Add typed producers in the API.
  - **Where:** `apps/worker/src/main.ts`, `common/`, `apps/api/src/common/queues/`, `packages/validation/src/jobs/`.
  - **Depends on:** P1-BE-02, P1-BE-09.
  - **Done when:** a sample job added by the API runs in the worker and its request id appears in the log.
  - **Tests:** unit — `defineJob()` refuses a bad payload. Integration — job runs through a real queue; a
    thrown error is retried with backoff; a job past its attempts lands in the failed set; shutdown waits
    for a running job; registering the schedule twice creates one repeatable job.
  - **Built (2026-12-05):** `@zappyo/worker` (config, logger, `defineJob`, runtime, scheduler, `main.ts`),
    job specs in `packages/validation/src/jobs/`, producer `apps/api/src/common/queues/job-producer.ts`.
    The sample job is a real one, `cleanup-expired-sessions` (daily 03:00 UTC). Change from the docs: job
    ids use `.` instead of `:` (BullMQ refuses `:`). The API producer is not yet wired into `buildApp`:
    P1-BE-20 is its first user. Tests: unit — bad payload refused without retry, logger bindings, timeout,
    config; integration — a job added like the API adds it runs and its request id is logged, retry with
    backoff, failed set and `error` log after the last attempt, no retry for a bad payload, shutdown waits
    for a running job, one schedule after two registrations, the cleanup job (twice), and the producer
    (payload and settings stored, stable id dedupes, bad payload refused, `503` when Redis is down).
    Checked by hand: the worker starts, registers its schedule and stops cleanly on SIGTERM.

- [x] **P1-BE-20 — Email job, invites and password reset**
  - **Do:** `send-email` job with Nodemailer over SMTP and a `dedupeKey`. Templates: admin invite, admin
    password reset. Endpoints: forgot, reset, change password. In development without SMTP, log the link.
  - **Where:** `apps/worker/src/email/`, `apps/api/src/modules/admin-auth/password.*`.
  - **Depends on:** P1-BE-18, P1-BE-19.
  - **Done when:** an invited admin can set a password and is then forced to enrol two-factor.
  - **Tests:** integration (capture transport) — invite email sent once per `dedupeKey`; reset token is
    single-use and expires; forgot answers the same for unknown emails; reset ends all sessions; reset does
    not skip two-factor.
  - **Built (2026-12-05):** worker `src/email/` (`send-email` job, SMTP or log transport, templates) with
    `SMTP_*` and `EMAIL_FROM` config (production requires `SMTP_HOST` and `EMAIL_FROM`); API
    `common/email/` (`EmailOutbox` over the job producer, which `buildApp` now creates and closes) and
    `modules/admin-auth/password.*` (forgot, reset, change). The `InviteSender` is gone: invites go through
    the outbox with `dedupeKey` `admin-invite:{tokenId}`. Added beyond the plan: `POST
    /v1/admin/admin-users/{id}/resend-invite`; forgot is also limited per email; a new password clears the
    lockout and removes other unused links; change keeps the session's expiry but gives it a new token;
    neither the logs nor SMTP error texts hold email addresses. Shared: `AdminNewPasswordSchema` (12+
    characters, not common or patterned), error code `INVALID_TOKEN`. Tests: worker — templates (escaping,
    UTC time, links), log transport leaves out the address, one email per `dedupeKey` through a real queue,
    reset email; API — outbox queues one job per key; forgot gives one answer for unknown, invited,
    disabled and active accounts and emails only the active one; only the newest link works; per-email
    limit across IPs; forgot still answers when the queue is down; reset is single-use, expires, ends every
    session, clears the lockout, sets no cookie and the next sign-in asks for two-factor; weak password and
    disabled account refused; an invited admin sets a password and must then enrol two-factor; change
    renews the token and ends other sessions, a wrong current password counts toward the lockout, the same
    password and a pending session are refused; resend invite replaces the link, refuses active and
    disabled admins; an invite whose email cannot be queued still creates the account. Checked by hand
    with the real API, worker and queue: seed link → reset `204`, reuse `400`, sign-in asks to enrol
    two-factor, forgot answers the same for a known and an unknown email and the worker logs the link.

- [x] **P1-BE-21 — Settings engine**
  - **Do:** `site_settings` table, one Zod schema per group, encrypted secret values, groups `general`,
    `branding`, `maintenance`. Endpoints: public settings (allowlist), admin read and save per group.
    Maintenance mode makes public routes answer `503 MAINTENANCE_MODE`.
  - **Where:** `apps/api/src/modules/settings/`, `packages/validation/src/settings/`, seed defaults.
  - **Depends on:** P1-BE-16, P1-BE-17, P1-BE-10.
  - **Done when:** adding a new settings group later means adding one schema and one seed entry.
  - **Tests:** unit — each group schema. Integration — invalid value refused; secret is never returned;
    public endpoint exposes only allowlisted keys; save is audit-logged; maintenance mode blocks public
    routes but not admin routes.
  - **Built (2026-12-05):** `site_settings` (migration `add_site_settings`; secrets of a group are one
    encrypted JSON object). `packages/validation/src/settings/`: one strict schema per group, `SETTINGS_DEFAULTS`,
    `SETTINGS_SECRET_FIELDS` (none in Phase 1), admin and public shapes. The seed (`seedSettings`) creates
    missing groups and never overwrites; the test template database is seeded the same way.
    `apps/api/src/modules/settings/`: a group registry read from `@zappyo/validation` (a new group = schema,
    defaults, secret names there; nothing in the API), repository, service, `GET /v1/settings`
    (`public, max-age=300`, cached in Redis for 10 minutes, dropped on every save), `GET/PUT
    /v1/admin/settings[/{group}]` with `STALE_UPDATE` on an old `updatedAt`, audit action
    `settings.updated` (before/after values; secrets only as the names that changed, in
    `encryptedFieldsChanged`), and the maintenance-mode hook. Groups: `general` (site name, tagline, default
    theme), `branding` (logo, icon and favicon media keys; one logo serves both themes), `maintenance`
    (on/off, message, `Retry-After` seconds). Added beyond the plan: `ServiceUnavailableError` can carry
    `retryAfterSeconds`; when the settings cannot be read the maintenance check lets requests through.
    **Open item:** the default brand logo is not seeded into storage yet — the proxy never serves
    `original.*` and the media table and variants come in Phase 2, so `branding` starts with `null` keys and
    the website falls back to its built-in logo; P2 media work seeds it. Tests: unit — each group schema,
    the maintenance path rule, `Retry-After` on a 503. Integration — list and read defaults, never-saved
    group reads defaults and can be saved, valid save trims text, invalid values refused with field paths
    (and nothing saved), media keys outside `media/` refused, unknown secret name refused, stale save
    refused, save audit-logged with before/after, public endpoint shows only the allowlist with media URLs
    built from keys, public cache dropped on save, maintenance on gives `503 MAINTENANCE_MODE` with
    `Retry-After` for visitor routes while admin routes, `/v1/settings` and `/health/live` keep working,
    turning it off reopens them; secrets (service, with a test group) stored encrypted, returned only as
    `isSet`, kept/replaced/cleared, only names in the audit log, never in public settings. The route-guard
    walk covers the three admin routes. Checked by hand against the running API.

- [x] **P1-BE-22 — Storage package**
  - **Do:** Build `@zappyo/storage` with every function in [../storage.md](../storage.md) section 4, the key
    builders, typed `StorageError`, streaming reads and writes. Follow the storage architecture note at the
    top of `storage.md`: endpoint, credentials, bucket names and public base URLs come only from
    environment variables; the `publicUrls.*` functions build every URL from a key plus that configuration;
    only standard S3 operations are used. Confirm which headers Garage keeps on put and on copy and record
    any gap in `storage.md`.
  - **Where:** `packages/storage/`, bucket setup in `infrastructure/garage/` (with P1-PL-06).
  - **Depends on:** P1-PL-06.
  - **Done when:** the API and worker can use Garage only through this package (lint rule on).
  - **Tests:** integration against real Garage — put/get/head/copy/delete/list/deletePrefix; headers
    round-trip (`Content-Type`, `Content-Encoding`, `Cache-Control`); multipart start, sign, list parts,
    complete and abort; a signed part URL cannot read or write another key; missing object gives `NOT_FOUND`.
    Unit — key builders reject path tricks; `publicUrls.*` return a different URL for the same key when only
    the environment base URL changes; the package refuses to start when a `STORAGE_*` variable is missing.
    Guard — a test scans the Prisma schema and fails if a column that refers to a stored file is named or
    typed as a URL; a lint rule fails on `@aws-sdk/client-s3` imported outside `packages/storage`.
  - **Built (2026-12-05), before P1-BE-21:** the settings engine's logo and icon URLs need `publicUrls.media`,
    so this step came first. `packages/storage/` (`config.ts`, `errors.ts`, `keys.ts`, `public-urls.ts`,
    `storage.ts`). The API reads `STORAGE_*` through `checkStorageConfig` (they are now required by the API)
    and uses `checkStorageHealth()` in `/health/ready`; the worker gets storage with its first file job
    (Phase 2). The lint rule (`@aws-sdk/*` only in the `storage-package` kind) already existed with its
    test. Added beyond the plan: an `INVALID_KEY` error code; `deletePrefix` refuses a prefix without a
    trailing `/`. Garage findings are in `storage.md` section 5 (a copy with new headers replaces all of
    them; isolation headers cannot be stored and are set by the proxy). Tests: unit — config (each missing
    variable named, no secret in the error), 13 path tricks refused, ids and game keys checked, public URLs
    change with the environment only, path parts encoded, non-media keys refused, error mapping, schema
    guard (finds URL-looking columns in a sample; none in the real schema). Integration (Garage) —
    put/get/head/delete with headers, a 9 MiB stream, copy keeping and replacing headers, list and
    deletePrefix of only that prefix, missing object, multipart start/sign/list/complete/abort, a signed part
    URL refused for another key and for reading, signed put refused with another content type, signed get,
    health ok / `UNAVAILABLE` / `ACCESS_DENIED`. API — ready check with storage up and down; config names
    storage and app problems together.

- [x] **P1-BE-23 — Session cleanup job**
  - **Do:** `cleanup-expired-sessions` repeatable job: delete long-expired sessions and used or expired
    tokens.
  - **Where:** `apps/worker/src/maintenance/`.
  - **Depends on:** P1-BE-12, P1-BE-19.
  - **Done when:** the job is scheduled daily and is safe to run at any time.
  - **Tests:** integration — only rows past retention are deleted; running twice changes nothing more.
  - **Built (2026-12-05, with P1-BE-19):** `apps/worker/src/maintenance/cleanup-expired-sessions.job.ts`,
    scheduled daily at 03:00 in `apps/worker/src/jobs.ts` (BullMQ job scheduler, registered once however
    often the worker starts). Retention 30 days; deletes in batches of 1,000, at most 20 batches a run, and
    stops when the worker shuts down. Tests: integration — sessions expired or revoked over 30 days ago and
    tokens used or expired over 30 days ago are deleted; open, recently expired, revoked 29 days ago,
    still-valid and recently used rows are kept; the first run reports 2 sessions and 2 tokens, the second
    run 0 and 0. Unit — every schedule has a job, and the cleanup runs once a day.

### Owner change

- [x] **P1-BE-24 — Optional two-factor (owner change, 2026-12-05)**
  - **Do:** Make admin two-factor optional and off by default ([decision 0019](../../decisions/0019-optional-admin-two-factor.md)):
    a right password gives a full session when two-factor is off; add `GET /v1/admin/auth/totp` (status)
    and `POST /v1/admin/auth/totp/disable` (with the password); enrol and confirm only from a full session;
    remove the `PENDING_ENROLMENT` session state.
  - **Where:** `apps/api/src/modules/admin-auth/`, `packages/validation/src/admin-auth/`,
    `packages/database/prisma/` (migration `20261205120000_remove_pending_enrolment_state`).
  - **Depends on:** P1-BE-12, P1-BE-14, P1-BE-15, P1-BE-17.
  - **Done when:** an admin without two-factor signs in with the password alone; turning it on makes the
    next sign-in ask for the code; turning it off (password checked) removes the secret and the codes.
  - **Tests:** integration — login answers `SIGNED_IN` with an `ACTIVE` session and records the sign-in;
    an admin with two-factor still gets `VERIFY_TOTP`; turning it on from a full session returns ten
    recovery codes, keeps this session and ends the others, the status shows it on, and the next sign-in is
    `PENDING_TOTP`; a wrong first code leaves it off; turning it off refuses a wrong password, then deletes
    secret and codes, is audit-logged, and the next sign-in is `ACTIVE`; a session waiting for the code
    cannot turn it off or enrol (`401 TOTP_REQUIRED`); new recovery codes are refused while it is off; the
    audit trail of password sign-in, on, new codes and off; an invited admin signs in after choosing a
    password; lockout and pending-lifetime tests use an admin with two-factor on.
  - **Built (2026-12-05):** `next` is `VERIFY_TOTP` or `SIGNED_IN` (`AdminLoginNextStepSchema`); session
    states are `PENDING_TOTP` and `ACTIVE`; `TwoFactorStatusSchema` and `DisableTwoFactorBodySchema` are new.
    A password-only sign-in calls `recordLogin` and writes `auth.login.succeeded` with `method: password`.
    Confirm writes "Turned on two-factor" or "Moved two-factor to a new device". The migration deletes
    sessions still waiting for enrolment, then recreates the enum without that value (SQL from `prisma
    migrate diff`, as `migrate dev` cannot run without a terminal). The manager's `reset-totp` keeps its
    code and now means "turn it off for this admin".

### Found while building the admin panel

- [x] **P1-BE-25 — Sign an admin out everywhere, send a reset link (for P1-AD-17, 2026-12-05)**
  - **Do:** Add the two account actions the admin users screen lists
    ([screens.md](../../adminpanel/screens.md)) but the API did not have: `POST
    /v1/admin/admin-users/{adminUserId}/end-sessions` and `POST
    /v1/admin/admin-users/{adminUserId}/send-password-reset`.
  - **Where:** `apps/api/src/modules/admin-users/`, `apps/api/src/common/audit/audit-log.ts`.
  - **Depends on:** P1-BE-13, P1-BE-17, P1-BE-18.
  - **Done when:** a manager can end every session of another admin, and email them the same 30-minute
    link "Forgot password" sends.
  - **Tests:** integration — end-sessions ends every session of that admin and not the actor's, and is
    audit-logged; it refuses your own account (`422`) and an admin with more permissions (`403`); the reset
    link is emailed to the admin, stored hashed with a 30-minute expiry and sets a new password; it is
    refused for your own account, an invited admin and a disabled one (`422 BUSINESS_RULE_FAILED`), and a
    queue failure is `503`.
  - **Built (2026-12-05):** `endSessions` and `sendPasswordReset` in `admin-users.service.ts`, under
    `admin-users.manage` and the same "only admins whose permissions you hold" rule. Both answer `200`
    with the account. The repository's `replaceInvite` became `replaceToken(…, purpose)`, used for invites
    and resets; `RESET_LINK_LIFETIME_MS` is exported from admin-auth. New audit actions
    `admin_users.sessions_ended` and `admin_users.password_reset_sent`. The email is awaited, as for
    "Resend invite": the admin asked for it, so a queue failure is their answer.

- [x] **P1-BE-26 — My name and "sign out other sessions" (for P1-AD-19, 2026-12-05)**
  - **Do:** Add the two My account actions the screen lists ([screens.md](../../adminpanel/screens.md))
    but the API did not have: `PATCH /v1/admin/auth/profile` (change my name) and `POST
    /v1/admin/auth/sessions/end-others` (end every session of mine except this one).
  - **Where:** `apps/api/src/modules/admin-auth/`, `packages/validation/src/admin-auth/`,
    `apps/api/src/common/audit/audit-log.ts`.
  - **Depends on:** P1-BE-12, P1-BE-13, P1-BE-17.
  - **Done when:** an admin can change their own name and sign out their other devices in one request.
  - **Tests:** unit — the name is trimmed, empty and over 100 characters are refused; integration —
    end-others ends every other session of mine (also cached ones) and keeps this one and other admins'
    sessions, and is audit-logged; a name change is stored, every session of mine shows it at once and it is
    audit-logged with before and after; an empty or too long name is `400` and changes nothing; a change
    without the CSRF token is `403`.
  - **Built (2026-12-05):** `endOtherSessions` and `updateProfile` in `admin-auth.service.ts` (the service
    now takes `database` for the name change and its audit row in one transaction). The name change makes
    every open session of the admin reload from the database, as a role change does, so the cached copies
    do not keep the old name. `DisplayNameSchema` moved to `packages/validation/src/common/display-name.ts`
    and is shared with the admin account schemas. New audit actions `auth.session.others_ended` and
    `auth.profile.updated`. `end-others` answers `204`; `profile` answers `200` with `{ displayName }`.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Config, redaction, errors, pagination, schemas, crypto, TOTP codes, key builders, job definition | Vitest |
| Integration | App boot, health, rate limits, login, sessions, CSRF, two-factor, lockout, permission guard on every admin route, audit log, admin users, email job, settings, storage package against Garage, worker queues | Vitest + real Postgres/Redis/Garage |
| End-to-end | Scenario 1 "Admin logs in" is owned by P1-PL-10 and uses these endpoints | Playwright |
| Manual checks | Log in with a real authenticator app; read one full request's log lines; open Swagger UI in development | — |

## Definition of done

- [x] All steps ticked (2026-12-05).
- [x] All tests listed above pass in CI (2026-12-05): unit tests in the checks job, integration tests
  and the coverage floors in the integration job (P1-PL-08).
- [x] Lint and type-check pass (`pnpm check`).
- [x] Security-critical code (auth, guard, crypto) meets the coverage target in [../testing.md](../testing.md):
  95% lines enforced by `pnpm --filter @zappyo/api test:coverage`, which CI runs (P1-PL-08). Measured
  2026-12-05: auth 97.0%, crypto 97.9%, admin sign-in 96.2%; the API as a whole 96.9%.
- [x] kyp docs updated (list below), each with the step that changed it; the README's current state at the
  phase review (P1-PL-11).

## Docs to update when this plan is finished

- [../README.md](../README.md) — current state line.
- [../api-design.md](../api-design.md) — any route that differs from the plan.
- [../database-design.md](../database-design.md) — tables as built.
- [../auth-and-permissions.md](../auth-and-permissions.md) — final timeouts, argon2id parameters, lockout numbers.
- [../storage.md](../storage.md) — Garage header findings.
- [../testing.md](../testing.md) and [../../getting-started.md](../../getting-started.md) — real script names.
- [../../tech-stack.md](../../tech-stack.md) — installed versions, the Prisma 7 or 8 result.
- [../decisions/README.md](../decisions/README.md) — move confirmed decisions from `Proposed` to `Accepted`.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P1-BE-20 (real delivery only) | The owner's Gmail address and app password (Gmail is the chosen SMTP server), set as `SMTP_USER` and `SMTP_PASSWORD` in the environment. The step is built and tested with a capture transport; only real sending waits. | 2026-12-04 |
| P1-BE-12 (production cookie config only) | Final domain names. Development and tests use localhost values. | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-06 | Fix after Phase 1: the 14 Phase 1 request bodies (admin auth, admin users and roles, settings) dropped unknown keys instead of refusing them, against [../security.md](../security.md) section 1. They are now strict objects; `phase-1-strict-bodies.test.ts` in `@zappyo/validation` and a roles route test check the `400`. |
| 2026-12-05 | Definition of done complete: every test passes in CI (P1-PL-08). **Phase 1 backend is done.** Real email and the production cookie settings wait for the owner (Blocked items). |
| 2026-12-05 | P1-BE-26 added and done for P1-AD-19: `PATCH auth/profile` (my name) and `POST auth/sessions/end-others`. My account listed both, the API did not have them. |
| 2026-12-05 | P1-BE-25 added and done for P1-AD-17: `end-sessions` and `send-password-reset` on an admin account. The admin users screen listed both, the API did not have them. |
| 2026-12-05 | P1-BE-24 done (owner change): admin two-factor is optional and off by default ([0019](../../decisions/0019-optional-admin-two-factor.md)). New `GET …/auth/totp` and `POST …/auth/totp/disable`; `PENDING_ENROLMENT` removed by a migration. |
| 2026-12-05 | For P1-AD-09: `GET /v1/admin/auth/session` also returns `idleTimeoutSeconds` (from the session policy), so the admin panel can warn before the idle limit. Integration test updated. |
| 2026-12-05 | For P1-AD-06: `POST /v1/admin/auth/totp/verify` answers `200` with `{ method, recoveryCodesLeft }` (`TotpVerifyResultSchema`) instead of `204`, so the sign-in screen can say how many recovery codes are left. Integration tests updated. |
| 2026-12-04 | P1-BE-22: added the owner's storage architecture note (env-only configuration, keys only in the database, URLs built at read time) and the tests that prove it. |
| 2026-12-05 | Recorded decision 0016 (game hosts under `play.zappyo.games`): P1-BE-13 also tests a game-host `Origin` and a look-alike cookie. |
| 2026-12-05 | Development started. P1-BE-01, 03, 04 and 05 done: Fastify app and graceful shutdown, Pino with redaction, trusted-proxy request ids, typed errors and the central handler, security headers, `paginate()`, `@zappyo/validation` common schemas, OpenAPI with Swagger UI outside production, `GET /health/live`. P1-BE-02 in progress (see its note). Tests that only need `app.inject()` are unit tests; integration tests are named `*.integration.test.ts`. |
| 2026-12-05 | P1-BE-23 ticked (built with P1-BE-19; test now checks the 30-day boundary and that a second run deletes nothing). Every backend step is done; the definition of done waits for CI and coverage (P1-PL-08). |
| 2026-12-05 | P1-BE-21 done: settings engine (`general`, `branding`, `maintenance`), public and admin settings endpoints, maintenance mode. Open item: seed the default brand logo once the Phase 2 media flow exists. |
| 2026-12-05 | P1-BE-22 done (before P1-BE-21, whose public logo URLs need it) and P1-BE-08 ticked: storage package, storage ready check. |
| 2026-12-05 | P1-BE-20 done: `send-email` job (Nodemailer, log transport in development), email outbox in the API, forgot/reset/change password, resend invite. Real Gmail delivery still waits for the owner's app password. |
| 2026-12-05 | P1-BE-19 done: worker skeleton, job specs, scheduler, graceful shutdown, API job producer, cleanup job. |
| 2026-12-05 | P1-BE-18 done: admin users and roles endpoints with no-escalation and last-Super-Admin rules. |
| 2026-12-05 | P1-BE-17 done: audit log table and writer, secrets removed from details, auth events logged, keyed IP hash. |
| 2026-12-05 | P1-BE-16 done: startup check for admin route permissions; generic route-walking test. |
| 2026-12-05 | P1-BE-15 done: account lockout with doubling lock time, saved on the account; wrong codes count. |
| 2026-12-05 | P1-BE-14 done: TOTP enrolment, confirm, verify, recovery codes; token rotation on activation; replay guard in PostgreSQL. |
| 2026-12-05 | P1-BE-13 done: CSRF origin and token checks for every state-changing `/v1/` request. |
| 2026-12-05 | P1-BE-12 done: admin login, sessions, cookie, logout, my sessions, the route guard; `global-admin` per session. |
| 2026-12-05 | P1-BE-11 done: admin account tables, permission and role seed, first Super Admin invite, factories. Decision BE-0008. New variables `WEB_ORIGIN`, `ADMIN_ORIGIN`, `SEED_ADMIN_EMAIL`. The permission list lives in `@zappyo/validation` instead of `prisma/seed/permissions.ts`, so the API and admin panel share it. |
| 2026-12-05 | P1-BE-10 done: crypto helpers in `common/crypto/` and a lint rule that keeps crypto there. New required variable `ENCRYPTION_KEY`. |
| 2026-12-05 | P1-BE-09 done: Redis client and key builder, cache helper, rate limiting with named buckets. Ready check now includes Redis. `REDIS_URL` is required by the API config. |
| 2026-12-05 | P1-BE-02, 06 and 07 done; P1-BE-08 in progress (database check). Prisma 7.10.1 with the `pg` adapter, `prisma.config.ts`, baseline migration with `pg_trgm`, per-file test databases copied from a template. |
