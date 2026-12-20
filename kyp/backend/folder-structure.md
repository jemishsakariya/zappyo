# Backend Folder Structure

Where every backend file lives. This adds detail to [../folder-structure.md](../folder-structure.md) and never
contradicts it.

> **Status:** the structure as built, checked against the code at the final docs pass (P8-BE-14,
> 2026-12-17). Update this file whenever a backend folder, module or package is added, renamed or removed.

## `apps/api` — the API

```text
apps/api/
├── src/
│   ├── main.ts                    Starts the server. Nothing else.
│   ├── reencrypt-secrets.ts       Moves every encrypted value to the current ENCRYPTION_KEY, then exits (`pnpm reencrypt-secrets`, P8-BE-04)
│   ├── app.ts                     Builds the Fastify app: plugins, modules, error handler. Used by main.ts and by tests.
│   ├── app.test.ts, main.integration.test.ts   The app's own wiring, and main.ts started and stopped for real
│   ├── route-catalogue.test.ts    Registered routes = OpenAPI document = api-design.md rows; permissions, buckets, error codes (P8-BE-01)
│   ├── route-contracts.test.ts    Every route's schemas: strict bodies, no secret or internal field in any answer (P8-BE-01)
│   ├── runbooks.test.ts           Every API route kyp/runbooks.md names is registered (P8-BE-13)
│   │
│   ├── secret-rotation/           reencrypt-secrets.ts: the re-encryption itself, every encrypted column (ENCRYPTED_COLUMNS), check-then-write
│   │
│   ├── config/
│   │   ├── config.ts              Reads and validates every environment variable once (Zod)
│   │   └── config.test.ts
│   │
│   ├── common/                    Code shared by all modules. No business rules here.
│   │   ├── errors/                Typed errors (NotFoundError, …) and the central error handler, which sends
│   │   │                          every 5xx to the error monitor (@zappyo/monitoring, BE-0040); a database that cannot answer is `503` (P8-BE-07)
│   │   ├── http/                  Pagination helper, request ids, request context, trusted proxies, response and security headers, the ZappyoApp type, the internal-caller check, safe-fetch.ts (the only way to request an admin-typed URL), idempotency.ts (the `Idempotency-Key` hook of public forms), route-list.ts (`app.registeredRoutes`, every route with its schemas, for the generic route tests), request-limits.ts (body limits per route group and the server timeouts, P8-BE-07)
│   │   ├── auth/                  Session cookies, the admin permission guard, the player guard
│   │   │                          (player-session.ts, `config.player`), the CSRF check
│   │   ├── rate-limit/            The named limit buckets (buckets.ts), the Redis limiter and the per-route hook
│   │   ├── bot-check/             The bot check of public forms (decision 0029): turnstile.ts (Cloudflare's
│   │   │                          siteverify answer), bot-check.ts (fails closed, test mode, the
│   │   │                          `config: { botCheck: true }` route switch)
│   │   ├── cache/                 Redis client, cache helper (groups with version counters),
│   │   │                          cached-reads.ts (what is cached, for how long, cleared by which tags),
│   │   │                          cache-invalidator.ts (invalidate and combine: the Redis reads and the
│   │   │                          website refresh after a commit, caching.md sections 4 and 7)
│   │   ├── queues/                BullMQ queue producers (typed "add job" functions); queue-inspector.ts reads the
│   │   │                          queues for the system views, never a payload (P7-BE-08)
│   │   ├── email/                 EmailOutbox: queues `send-email` jobs (the API never talks to SMTP);
│   │   │                          email-notifier.ts: emails after a commit, never throwing, one job per staff
│   │   │                          address, sender name and reply-to from the `email` settings (P6-BE-15)
│   │   ├── audit/                 createAuditLog() → audit.record(entry, transaction); removeSecrets(); AUDIT_ACTIONS
│   │   ├── inbox/                 inbox-update.ts: what the contact and game report inboxes share (a `PATCH`
│   │   │                          as a row change and its events, the `OPEN` filter, the event row) (BE-0028)
│   │   ├── crypto/                Passwords, tokens, signed tokens, TOTP, encryption of secrets (secret-box.ts, derived-key.ts); keyed-hash.ts (HMAC keyed with HASH_KEY, for IP, voter and rate-limit hashes, P8-BE-04)
│   │   ├── content/               Shared by CMS pages and blog posts: preview tokens and the check that their admin still may preview (P4-BE-07); revisions.ts, the revision store over `content_revisions` (P4-BE-08)
│   │   ├── html/                  The rich-text sanitiser (sanitize.ts): one allowlist for every HTML field,
│   │   │                          from @zappyo/validation's rich-text rules (shared with the admin panel)
│   │   ├── media/                 Media variant keys to URLs on the assets host, for every module that shows media
│   │   ├── catalogue/             public-games.ts: the query filters for what the public sees (a public game, a
│   │   │                          visible category or tag), as Prisma `where` objects and an SQL fragment,
│   │   │                          shared by the games, categories, tags, search and collections
│   │   │                          repositories (BE-0014); game-cache-tags.ts: the game refresh rules and
│   │   │                          runGameChange (BE-0018); public-game-slugs.ts: the public games of some
│   │   │                          categories or tags
│   │   ├── time/                  Clock (tests pass a manual clock to move time)
│   │   ├── logger/                Pino logger setup and redaction list; request-log.ts (the request log without client address or query string, P8-BE-04)
│   │   └── openapi/               The OpenAPI document from the route schemas, and Swagger UI (off in production)
│   │
│   └── modules/                   One folder per module (see below)
│       ├── health/
│       ├── admin-auth/
│       ├── admin-users/
│       ├── audit-logs/            The read-only audit log viewer (P7-BE-09)
│       ├── uploads/
│       ├── games/
│       ├── game-builds/
│       ├── categories/
│       ├── tags/
│       ├── media/
│       ├── collections/
│       ├── homepage/
│       ├── search/
│       ├── player-auth/           Player sessions, register, email confirmation, login, passwords (P3-BE-09); account (P3-BE-14)
│       ├── player-library/        Favorites, recently played, ratings, saved progress (P3-BE-10 to P3-BE-13)
│       ├── seo/                   SEO settings and overrides (`seo.*`), redirects (`redirects.*`), sitemap and robots (`sitemap.*`), the SEO reports (`reports.*`, P4-BE-05)
│       ├── pages/
│       ├── blogs/                 Posts (blogs.*), categories, tags and authors (blog-taxonomy.*), the draft preview (preview.*) (P4-BE-08)
│       ├── faqs/                  FAQ groups and questions, `GET /v1/faqs`, the game and category pages' groups, category merge and delete hooks (P4-BE-10)
│       ├── navigation/            Menus and ordered items (admin), `GET /v1/navigation` with each link resolved to its current path (`navigation.links.ts`) (P4-BE-11)
│       ├── advertisements/
│       ├── developers/            Developer list, history and edit, no delete (P6-BE-12)
│       ├── submissions/
│       ├── contact/               `GET /v1/contact/config`, `POST /v1/contact` and the contact inbox (P6-BE-13)
│       ├── game-reports/          `POST /v1/games/{slug}/reports` and the game reports inbox (P6-BE-14)
│       ├── inbox/                 `GET /v1/admin/inbox-counts`: the counts the caller may see
│       ├── analytics/             Admin dashboard (`dashboard.*`, P2-BE-25 and P7-BE-08, registered last by
│       │                          `dashboardModule`; BE-0033); event ingestion (`events.*`,
│       │                          enrichment, bot rules, visitor hash, Redis buffer), the reports (`reports.*`) and
│       │                          the internal rankings refresh (`rankings.internal-routes.ts`) (Phase 7)
│       ├── system/                Queues, jobs, failed builds and storage usage for admins (P7-BE-08)
│       ├── security/              `POST /v1/security/csp-reports`: the website's CSP reports (BE-0041)
│       └── settings/              Settings engine: group registry, public + admin routes, maintenance-mode hook (P1-BE-21);
│                                  settings.test-email.ts, the test email of the `email` group (P6-BE-15);
│                                  features.ts, the feature flags and their `403 FEATURE_DISABLED` hook (P7-BE-11)
│                                  settings.branding*.ts, the admin branding settings with media ids (decision 0026's pattern)
│
├── test/
│   ├── global-setup.ts            Builds the template test database and hands the services' settings to the tests
│   ├── helpers/                   buildTestApp() (real app, test config, readable log lines), loginAsAdmin(), factories,
│   │                              api-design-doc.ts (reads the route rows of kyp/backend/api-design.md)
│   └── integration/               Tests that cross several modules: the admin route guard, the failure drills
│                                  (P8-BE-10), the large catalogue (P8-BE-06), scheduled content, test isolation
├── package.json
├── tsconfig.json                  Type-checks src and test; tsconfig.build.json compiles src to dist
├── vitest.config.ts               Unit tests
└── vitest.integration.config.ts   Integration tests (*.integration.test.ts)
```

## The standard files of one module

Every module has the same file set. Small modules may leave out files they do not need, but never rename them.

```text
modules/games/
├── index.ts                    The Fastify plugin. Wires repository → service → routes. The only export other code uses.
├── games.routes.ts             Public routes  (/v1/games…)
├── games.admin-routes.ts       Admin routes   (/v1/admin/games…), each with its permission
├── games.service.ts            Business rules. No HTTP, no Prisma calls.
├── games.repository.ts         Database queries. The only file in the module that uses Prisma.
├── games.mapper.ts             Turns database rows into public or admin response shapes
├── games.publish-rules.ts      A focused piece of logic that deserves its own file and tests
├── games.service.test.ts       Unit tests (repository is replaced by a fake)
├── games.routes.integration.test.ts  Integration tests (real database, real HTTP through app.inject)
└── games.publish-rules.test.ts
```

| File | Job | May call |
|---|---|---|
| `*.routes.ts` / `*.admin-routes.ts` | HTTP only: path, method, schemas, permission, status code | The module's service |
| `*.internal-routes.ts` | Routes only our own containers call (`/internal/*`), each checking the shared secret first with `isInternalCaller` (`common/http/internal-caller.ts`); hidden from the API document (`origin-check.internal-routes.ts`, P2-BE-19; `games.internal-routes.ts`, P2-BE-21 and P2-BE-22; `game-builds.internal-routes.ts`, P2-BE-23; `pages.internal-routes.ts` and `blogs.internal-routes.ts`, P4-BE-09; `submissions.internal-routes.ts`, P6-BE-06; `rankings.internal-routes.ts`, P7-BE-06; the SEO report build in `seo/reports.routes.ts`, P4-BE-05) | The module's service |
| `*.service.ts` | Business rules and state changes | Its own repository, other modules' **services**, `common/` helpers, `@zappyo/storage`, queue producers |
| `*.repository.ts` | Queries | Prisma only |
| `*.mapper.ts` | Shape conversion | Nothing |
| `*.cache-tags.ts` | Which website cache tags a change refreshes, as pure functions with a unit test ([caching.md](./caching.md) section 6) | `@zappyo/validation` (`cacheTags`) |
| `index.ts` | Wiring | Everything in its own module |

Rules:

- A module never imports another module's repository. It calls the other module's service.
- Request and response schemas are not in the module. They live in `packages/validation/src/<module>/`.
- Public and admin routes are in separate files so a public file can never mount an admin handler by mistake.
  A module with public reads keeps them in their own `*.public-repository.ts`, `*.public-mapper.ts` and
  `*.public-service.ts` (games, categories, tags), so a public answer never reuses an admin select.

## `apps/worker` — background jobs

```text
apps/worker/
├── src/
│   ├── main.ts                    Starts all workers and the scheduler; handles graceful shutdown
│   ├── run-job.ts                 Runs one repeatable job once by hand, then exits (`pnpm run-job <name>`, BE-0034)
│   ├── jobs.ts                    The list of every job definition and every repeatable schedule
│   ├── runbooks.test.ts           Every `run-job` name in kyp/runbooks.md is a repeatable job (P8-BE-13)
│   ├── jobs.test.ts               Checks the job list and the schedules
│   ├── config/                    Same pattern as the API config (concurrency per queue, shutdown timeout)
│   ├── common/
│   │   ├── define-job.ts          The helper every job uses (payload check, logging, timeout)
│   │   ├── services.ts            Builds and closes what every job is given (main.ts and run-job.ts)
│   │   ├── runtime.ts             One BullMQ worker per queue; graceful close; reports jobs that fail for good
│   │   ├── logger/
│   │   ├── status-server.ts       `/health/live` and `/health/ready` for the container health check
│   │   ├── new-id.ts              UUID v7 ids for rows the worker writes
│   │   ├── settings.ts            readSettings(group) and isFeatureEnabled(flag): stored values over the defaults (P7-BE-10)
│   │   ├── internal-api.ts        Calls to the API's /internal/* routes, with the shared secret (BE-0010)
│   │   ├── website.ts             Calls to the website's /internal/revalidate, with the shared secret (P3-BE-07)
│   │   ├── edge-cache.ts          Cloudflare's cache purge by hostname, when CLOUDFLARE_ZONE_ID and the token are set (P8-PL-05)
│   │   └── scheduler.ts           Registers repeatable jobs
│   │
│   ├── game-processing/
│   │   ├── process-build.job.ts            The staged build-processing job
│   │   ├── work-folder.ts                  Each build's temp folder, its saved records, and where a retry resumes
│   │   ├── stages/                         One file per stage (download, malware-scan, extract, file-check, entry-point,
│   │   │                                   detect, configure, store, finalize) and build-failure.ts
│   │   ├── zip-safety/                     ZIP checks before extracting (archive-check.ts; path rules from @zappyo/validation)
│   │   ├── engine-detection/               detectors/ (one file per engine), registry.ts, detect-engine.ts, unsupported-build.ts
│   │   ├── content-headers/                content-types.ts (MIME map), precompressed.ts (Content-Encoding), game-file-headers.ts
│   │   ├── build-headers.ts                Rewrites a stored build's headers from its manifest (apply-build-headers, FINALIZE)
│   │   ├── apply-build-headers.job.ts      After a runtime config save: the stored headers follow the isolation setting
│   │   ├── disable-game-origin.job.ts      After an emergency disable: purges the game's host from Cloudflare's cache
│   │   ├── delete-build-files.job.ts       Deletes a deleted build's files, manifest and upload; never the live build's
│   │   ├── delete-game-files.job.ts        Deletes a game deleted forever: its folder and manifests, once the row is gone
│   │   ├── scan-submission-file.job.ts     Scans one submission file; a game ZIP becomes a private preview build (P6-BE-06)
│   │   └── check-external-url.job.ts       Asks the API to check one external game URL again (BE-0010)
│   │
│   ├── security-scanning/
│   │   ├── clamav-client.ts                Talks to the ClamAV daemon (scan, `PING`, `VERSION`)
│   │   └── script-heuristics.ts            Suspicious-script checks
│   │
│   ├── media-processing/
│   │   ├── image-variants.ts               sharp: format check, metadata removal, WebP and AVIF variants
│   │   ├── process-image.job.ts            Reads the original, stores the variants, sets READY or FAILED
│   │   ├── submission-image.ts             Checks a submitted icon or screenshot and keeps a WebP copy (P6-BE-06)
│   │   └── delete-media-files.job.ts
│   │
│   ├── email/
│   │   ├── send-email.job.ts               Renders the template (@zappyo/email-templates), sends through the transport
│   │   └── transport.ts                    Nodemailer through SMTP, or the log in development; the
│   │                                       sender name and reply-to of the job
│   │
│   ├── analytics/                          The `analytics` queue (P7-BE-04 to P7-BE-06, P7-BE-12)
│   │   ├── analytics-buffer.ts             The Redis list the API fills: take (LPOP count), put back
│   │   ├── event-partitions.ts             Typed calls of the day-partition SQL functions (BE-0032)
│   │   ├── flush-event-buffer.job.ts       Every minute: buffer → analytics.analytics_events
│   │   ├── daily-rollup.ts                 Rebuilds one day's summary rows; the final run adds plays once
│   │   ├── rollup-daily-statistics.job.ts  Hourly rollup of today, and the nightly finalise job
│   │   ├── scores.ts                       Trending and popularity formulas, top-N for the badges
│   │   ├── compute-trending.job.ts         Every 30 minutes: scores and HOT/TOP badges, then the API refresh
│   │   └── purge-old-analytics-events.job.ts  Daily: partitions ahead, old final days dropped
│   │
│   ├── operations/                         The operations health check (P8-BE-12, BE-0041)
│   │   ├── operations-checks.ts            The checks, their thresholds and event names (decides)
│   │   ├── operations-probes.ts            Reads queues, failed builds, disk, files, the certificate, ClamAV
│   │   └── check-operations-health.job.ts  Every 5 minutes: runs the checks, sends each problem to Sentry
│   │
│   └── maintenance/
│       ├── publish-scheduled-content.job.ts   Asks the API to publish what is due (BE-0010)
│       ├── check-external-urls.job.ts          Daily: asks the API to queue the external URL rechecks (BE-0010)
│       ├── revalidate-web-cache.job.ts
│       ├── build-seo-reports.job.ts          Daily: asks the API to build the SEO reports (P4-BE-05)
│       ├── expire-submissions.job.ts         Hourly: submissions past their expiry, their files deleted (P6-BE-04)
│       ├── purge-submission-files.job.ts     Daily: files of rejected and expired submissions (P6-BE-16; submission-files.ts deletes)
│       ├── requeue-stuck-submission-scans.job.ts  Every 5 minutes: asks the API to queue stuck scans again (P6-BE-06)
│       ├── cleanup-upload-sessions.job.ts     Expires open uploads, deletes quarantine folders nothing will read
│       ├── cleanup-expired-sessions.job.ts    Daily: admin and player sessions, and every kind of token, 30 days after they ended
│       ├── cleanup-temp-files.job.ts          Removes work folders a crash left behind
│       ├── purge-inactive-builds.job.ts       Daily: asks the API to delete builds beyond the retention (BE-0010)
│       ├── requeue-stuck-builds.job.ts        Every 5 minutes: asks the API to queue builds left QUEUED or stuck (BE-0010)
│       ├── purge-soft-deleted.job.ts          Daily: asks the API to delete forever the games binned 30+ days (P7-BE-12)
│       ├── purge-old-inbox-items.job.ts       Daily: closed contact messages and game reports past 2 years (P7-BE-12)
│       └── measure-storage-usage.job.ts       Daily: the storage snapshot (storage-usage.ts measures, P7-BE-08)
│
├── test/                          global-setup.ts, helpers/ (test database, worker, Mailpit, the real API) and integration/
└── package.json
```

The spec lists `security-scanning`, `image-processing`, `analytics` and `cleanup` as worker folders. We keep
the same idea; `image-processing` is named `media-processing` and `cleanup` is named `maintenance` so the
folder names match the queue names.

## `packages/database`

```text
packages/database/
├── prisma.config.ts               Prisma CLI settings: schema path, migrations path, seed command, DATABASE_URL
├── prisma/
│   ├── schema.prisma              Every model. snake_case tables through @@map / @map. Generator: prisma-client.
│   ├── migrations/                Generated by Prisma. Never edited after merge.
│   │   ├── 20261205000000_baseline/  Enables pg_trgm
│   │   ├── 20261205053505_add_admin_accounts/  Admin accounts, sessions, tokens, roles and permissions
│   │   ├── 20261205055236_add_admin_totp_state/  Pending two-factor secret and last used code step
│   │   ├── 20261205055927_add_admin_lock_count/  Number of locks, so each new lock lasts longer
│   │   ├── 20261205060607_add_audit_logs/  The audit log table
│   │   ├── 20261205065401_add_site_settings/  Site settings groups
│   │   ├── 20261205120000_remove_pending_enrolment_state/  Two-factor optional (0019): no enrolment state
│   │   ├── 20261206034057_add_games_and_catalogue/  Phase 2: games, builds, categories, tags, media, uploads
│   │   ├── 20261215100450_add_collections_homepage_and_players/  Phase 3 tables and the search columns
│   │   ├── 20261215140000_recount_catalogue_without_disabled_games/  BE-0014's counts
│   │   ├── 20261216033331_add_content_and_seo/  Phase 4: pages, blog, FAQs, navigation, redirects, SEO
│   │   ├── 20261216055058_add_seo_report_problem_and_runs/  The SEO reports (P4-BE-05)
│   │   ├── 20261216123857_add_advertising/  Phase 5: providers, placements, units, campaigns, report snapshots
│   │   ├── 20261216180000_add_developers_and_submissions/  Phase 6: developers, submissions, contact, game reports
│   │   ├── 20261216200000_add_submission_upload_role/  `upload_sessions.submission_file_role` (BE-0029)
│   │   ├── 20261217120000_make_audit_logs_append_only/  `audit_logs` refuses updates (BE-0031)
│   │   ├── 20261217120100_add_storage_usage_snapshots/  The daily storage snapshot (P7-BE-08)
│   │   ├── 20261217130000_add_analytics/  Phase 7: the `analytics` schema, day partitions, summaries (BE-0032)
│   │   ├── 20261217140000_add_performance_indexes/  The three indexes of P8-BE-06 (BE-0042)
│   │   └── 20261218100000_keep_binned_page_and_post_rows/  Pages and posts keep their rows in the bin (BE-0043)
│   └── seed/
│       ├── seed.ts                `pnpm db:seed`: seedReferenceData() and, with SEED_ADMIN_EMAIL, the first admin
│       └── lib/env.ts             Reads DATABASE_URL, ADMIN_ORIGIN, SEED_ADMIN_EMAIL
├── src/
│   ├── index.ts                   Exports the client factory, runInTransaction(), error checks and types
│   ├── client.ts                  createDatabaseClient(): the one PrismaClient, through the pg driver adapter (pool settings)
│   ├── transaction.ts             runInTransaction() helper and the Transaction type
│   ├── errors.ts                  isUniqueConstraintError(), isRecordNotFoundError(), isDatabaseUnavailableError() (timeouts, full pool, server down)
│   ├── json.ts                    jsonColumnValue(): checks a JSON object and writes it, or an empty column
│   ├── sql.ts                     Prisma's `sql` template helper, for raw queries built from parts
│   ├── migration-safety.ts        Finds the risky statements of a migration; migration-review.ts lists the reviewed ones (P8-BE-11)
│   ├── app-role/                  setUpAppDatabaseRole(): creates or resets the production app role `zappyo_app`
│   │                              (app-role.ts); scramSha256Verifier() sends its password as a verifier (BE-0044)
│   ├── seed/                      Exported as @zappyo/database/seed: seedReferenceData() (run-seed.ts) runs
│   │                              seedPermissionsAndRoles(), seedSettings(), seedHomepageSections(), seedPolicyPages(),
│   │                              seedNavigationMenus() and seedAdvertising(); seedFirstAdmin() (first-admin.ts).
│   │                              policy-texts/: one file per policy page, the HTML builders and the owner
│   │                              placeholders (P8-BE-19).
│   │                              The permission list itself is in @zappyo/validation. No demo data here: the demo
│   │                              catalogue is `pnpm db:seed:demo` in `scripts/src/demo/` (decision 0024)
│   ├── testing/                   Exported as @zappyo/database/testing: template and per-file test databases,
│   │                              the statement-counting client, the large catalogue (large-catalogue.ts,
│   │                              seedLargeCatalogue(), P8-BE-06, ../performance.md section 2)
│   └── generated/prisma/          Written by `prisma generate` (Turborepo `generate` task). Never committed.
├── test/global-setup.ts           Builds this package's template test database
└── package.json
```

Only this package imports Prisma. The API and the worker import `@zappyo/database`.

## `packages/validation`

```text
packages/validation/
├── src/
│   ├── index.ts
│   ├── common/                    Shared pieces: pagination query, id params, slug, error body and error codes,
│   │                              response envelopes dataOf() / listOf(), status enums from the glossary,
│   │                              formats.ts (host, https URL, SHA-256, relative path), sort.ts, updates.ts
│   ├── games/
│   │   ├── game-enums.ts          The game enums (equal to the database enums; checked in @zappyo/database)
│   │   ├── games.schemas.ts       AdminGameSchema, CreateGameBodySchema, UpdateGameBodySchema, ListGamesQuerySchema, …
│   │   ├── runtime-config.schemas.ts  Runtime config with its allowlists
│   │   └── games.schemas.test.ts
│   ├── game-builds/               Build shapes, build error codes, the proxy's internal check headers, build path rules (build-paths.ts)
│   ├── rich-text/                 rich-text-rules.ts: the rich-text allowlist (tags, attributes, link and image addresses),
│   │                              shared by the API sanitiser and the admin editor and viewer (AD-0010)
│   ├── …                          One folder per API module, mostly with the module's name (`ads` holds the
│   │                              advertisements contracts, `audit` the audit log's, `blog` the blogs'); also
│   │                              `content` (revisions, preview, scheduling), `routes` (public-paths.ts: the
│   │                              website's paths), `web-cache` (cache-tags.ts) and `security` (CSP reports)
│   ├── permissions/               PERMISSIONS, SYSTEM_ROLES, PermissionKey: the one permission list
│   ├── jobs/                      Job payload schemas, one file per queue
│   ├── sdk/                       postMessage event schemas shared with the game SDK
│   └── settings/                  Site settings schemas, one per settings group
│   (phase-N-json-schema.test.ts: every contract of a phase converts to JSON Schema; phase-1-strict-bodies.test.ts)
├── test/contract-checks.ts        checkContract(): valid example, unknown key, over-long text, bad enum
└── package.json
```

Naming inside a schema file:

| Schema | Meaning |
|---|---|
| `Public<Thing>Schema` | What the public API returns. No internal fields. |
| `Admin<Thing>Schema` | What the admin API returns. |
| `Create<Thing>BodySchema` / `Update<Thing>BodySchema` | Request bodies. Always `z.strictObject`: an unknown key is a `400`. |
| `<Thing>ParamsSchema` | Path parameters, for example `{ gameId }`. |
| `List<Things>QuerySchema` | Query string of a list endpoint. |
| `<Thing>` (type) | `z.infer` of the schema with the same name minus `Schema`. |

## `packages/storage`

```text
packages/storage/
├── src/
│   ├── index.ts                   Public functions only (see storage.md)
│   ├── config.ts                  parseStorageConfig / checkStorageConfig: STORAGE_* and GAME_DOMAIN*
│   ├── errors.ts                  StorageError (NOT_FOUND, UNAVAILABLE, ACCESS_DENIED, INVALID_KEY)
│   ├── keys.ts                    Functions that build storage keys. No key is ever written by hand elsewhere.
│   ├── public-urls.ts             Turns a storage key into the URL a browser can use
│   └── storage.ts                 createStorage(config): objects, multipart, signed URLs, health
├── test/
│   ├── global-setup.ts            Hands the Garage settings to the integration tests
│   └── file-columns.test.ts       Guard: no URL-looking column in the Prisma schema
├── turbo.json                     Makes the Prisma schema an input of `test`, for the guard above
└── package.json
```

Only this package imports `@aws-sdk/*` (the S3 client, the URL signer and the streamed-upload helper).

## `packages/email-templates`

```text
packages/email-templates/
├── src/
│   ├── index.ts                   renderEmail and the layout helpers
│   ├── layout.ts                  The shared frame: escapeHtml, oneLine (one-line subjects), formatUtc,
│   │                              renderLayout (text part, HTML part, details table, quoted message, button)
│   ├── render-email.ts            One case per template of EmailMessageSchema (@zappyo/validation)
│   └── render-email.test.ts       Each template renders and escapes hostile values
└── package.json
```

Pure functions with no I/O: the worker renders with it to send (`send-email`), and the API can render the
same email for the admin's preview (P6-BE-10). It imports only `@zappyo/validation`.

## How to add a new module

1. **Plan.** Make sure a plan step covers it. Read [conventions.md](./conventions.md) and
   [../api-design.md](../api-design.md).
2. **Contract.** Add `packages/validation/src/<module>/<thing>.schemas.ts` with the request and response
   schemas. Export them from the package `index.ts`.
3. **Table.** If the module needs data, add the model to `schema.prisma`, create a migration, and describe the
   table in [database-design.md](./database-design.md).
4. **Repository.** Write `<module>.repository.ts` with the queries. Select only the fields you need.
5. **Service.** Write `<module>.service.ts` with the rules. Throw typed errors. Write unit tests next to it.
6. **Routes.** Write `<module>.routes.ts` and/or `<module>.admin-routes.ts`. Every admin route declares its
   permission. Write integration tests.
7. **Plugin.** Write `index.ts` that wires the three layers, and register it in `app.ts`.
8. **Cache.** If the module changes data the website shows, write `<module>.cache-tags.ts` and call
   `cacheInvalidator.invalidate(tags, context)` after the transaction commits ([caching.md](./caching.md)).
9. **Audit.** Every admin action that changes data records an audit log entry.
10. **Docs.** Add the endpoints to [api-design.md](./api-design.md), add the module to the tables in
    [README.md](./README.md) and to this file, and tick the plan step.
