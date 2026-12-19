# Backend — Start Here

This folder explains the Zappyo backend: the API, the background worker, the database and file storage.
Read [../README.md](../README.md) first. It holds the working rule: **read → plan → code → test → update kyp.**

> **Current state (update when it changes):** checked against the code at the final docs pass (P8-BE-14,
> 2026-12-17). **Phases 1, 3 and 4 are done.** **Phase 2 is done** (2026-12-19), with the owner's exception:
> Construct and Unity's decompression fallback are not verified, because no build exists (the owner chose to
> launch with the open-source samples, [decision 0038](../decisions/0038-owner-launch-answers.md) point 14).
> **Phases 5, 6 and 7 are built and tested**; each waits only for something outside the code: the ad
> providers' approval before ad reports can be fetched (Phase 5, P5-BE-11, not built), the owner's Gmail
> details for real email (Phase 6), and ad revenue numbers and the legal review's consent rule (Phase 7). **Phase 8 is in progress:** P8-BE-01, 05, 06, 07, 09, 12, 15, 16, 17, 18 and 19 are done; P8-BE-02,
> 03, 04, 08, 10, 11 and 13 are built and run locally and wait for a staging server (P8-BE-08 also for the
> target traffic, P8-BE-13 for a second person); P8-BE-14, this docs pass, waits for a second person's
> review. The plan status of each phase is in [plans/README.md](./plans/README.md); the status of each
> feature is in [What is built](#what-is-built) below.

## What the backend is

| Part | Folder | What it does |
|---|---|---|
| API | `apps/api` | A Fastify 5 server. It answers every request from the public website and the admin panel. |
| Worker | `apps/worker` | A separate process. It runs slow jobs from BullMQ queues: game processing, image resizing, email, analytics, cleanup. |
| Database package | `packages/database` | Prisma schema, migrations, seed data and the one database client. |
| Validation package | `packages/validation` | Zod schemas for every request, response, job payload and setting. Shared with web and admin. |
| Storage package | `packages/storage` | The only code that talks to Garage (S3-compatible file storage). |

The backend is a **modular monolith**: one API application, split into modules with clear borders
([decision 0002](../decisions/0002-modular-monolith-in-a-monorepo.md)).

## What is built

Status of every backend feature, checked against the code and the plans on 2026-12-17 (P8-BE-14).
**Implemented** means the code exists; **tested** means its tests exist and the phase plan records them
passing (with the command and date on each step); **blocked** means a part waits for something only someone
outside the code can give (the last section of this file).

| Feature | Status | Where it is described |
|---|---|---|
| Config, logging, errors, health checks, request limits and timeouts | Implemented, tested | [folder-structure.md](./folder-structure.md), [security.md](./security.md) section 15 |
| Admin sign-in, sessions, optional two-factor, lockout, invites, password reset | Implemented, tested | [auth-and-permissions.md](./auth-and-permissions.md) |
| Admin users, roles, permissions, the admin route guard | Implemented, tested (every admin route checked by one test) | [auth-and-permissions.md](./auth-and-permissions.md) |
| Audit log (recording, append-only, the viewer) | Implemented, tested | [database-design.md](./database-design.md) section 11, [api-design.md](./api-design.md) |
| Settings, maintenance mode, feature flags | Implemented, tested | [api-design.md](./api-design.md) |
| Email (templates, the `send-email` job, SMTP) | Implemented, tested through Mailpit; **real delivery blocked** (the owner's Gmail details) | [jobs-and-worker.md](./jobs-and-worker.md) section 4 |
| Categories, tags, media and image variants | Implemented, tested | [api-design.md](./api-design.md), [storage.md](./storage.md) |
| Games, uploads (ZIP and folder), the build pipeline, archive safety, malware scan | Implemented, tested (hostile fixtures locally; the staging run **blocked**, P8-BE-02) | [game-pipeline.md](./game-pipeline.md) |
| Engine support | Detection and headers implemented and tested for every engine; verified with real builds for HTML5 Canvas, Phaser, Godot, PlayCanvas, Three.js, Unity (Brotli, Gzip, uncompressed) and an external iframe; **Unity's decompression fallback and Construct not verified** (no build; the owner launches without them, decision 0038 point 14) | [game-pipeline.md](./game-pipeline.md) status and section 15 |
| Preview, activation, rollback, publication, scheduled publishing, bulk actions, delete forever | Implemented, tested | [game-pipeline.md](./game-pipeline.md), [api-design.md](./api-design.md) |
| Public catalogue, search, collections, homepage, website cache refresh, Redis cache | Implemented, tested | [api-design.md](./api-design.md), [caching.md](./caching.md) |
| Player accounts, favorites, recently played, ratings, saved progress | Implemented, tested | [auth-and-permissions.md](./auth-and-permissions.md) section 11 |
| SEO settings, redirects, sitemap and robots data, SEO reports | Implemented, tested (the canonical domain value waits for the final domains) | [api-design.md](./api-design.md) |
| CMS pages, blog, FAQs, navigation | Implemented, tested (the policy pages are seeded as drafts with complete texts, P8-BE-19; publishing them waits for the owner's placeholders and the legal review) | [api-design.md](./api-design.md), [database-design.md](./database-design.md) section 15 |
| Ad providers, placements, units, campaigns, public ad config, `ads.txt`, consent settings, emergency switch | Implemented, tested with placeholder ids in test mode (real ids wait for the owner; the consent tool is Cookiebot, P8-BE-18, and needs only the owner's Domain Group ID) | [api-design.md](./api-design.md) |
| Ad reporting | The report over stored provider numbers is implemented and tested and answers `WAITING_FOR_PROVIDER_APPROVAL`; **fetching the numbers (`fetch-ad-reports`, P5-BE-11) is not built and blocked** on the providers' approval | [jobs-and-worker.md](./jobs-and-worker.md) section 4 |
| Developer submissions, email verification, review workflow, developers, conversion to a game | Implemented, tested (the bot check's production keys and the terms text wait for the owner) | [api-design.md](./api-design.md) |
| Contact form, game reports, the inbox | Implemented, tested | [api-design.md](./api-design.md) |
| Analytics ingestion, rollups, popularity and trending, reports, dashboard | Implemented, tested (the analytics correctness check, BE-0035); ad revenue on the dashboard waits for P5-BE-11; the per-region consent rule waits for the legal review | [analytics.md](./analytics.md) |
| System views (queues, jobs, failed builds, storage usage), retention jobs, `run-job` | Implemented, tested | [jobs-and-worker.md](./jobs-and-worker.md) |
| Error tracking (Sentry), the operations health check, CSP reports | Implemented, tested locally; **seeing the events in Sentry blocked** (the owner's Sentry project, P8-BE-12) | [jobs-and-worker.md](./jobs-and-worker.md) section 8 |
| Query tuning on the large catalogue | Implemented, tested (P8-BE-06) | [performance.md](./performance.md) |
| Load tests | Scripts and a local baseline; **targets and the staging run blocked** (P8-BE-08) | [performance.md](./performance.md) section 6 |
| Failure drills | Automated locally (PostgreSQL, Redis, Garage, ClamAV); **staging drills blocked** (P8-BE-10) | [performance.md](./performance.md) section 7 |
| Migration safety check, backups and restore | Implemented, rehearsed locally (`pnpm backup:check`); **staging-data migration and a restore onto a clean server blocked** (P8-BE-11) | [database-design.md](./database-design.md) section 13, [storage.md](./storage.md) section 9 |
| Separate database users (`zappyo_app` for the API and worker, the owner for migrations and backups) | Implemented, tested (the role setup's integration test on a migrated database, P8-BE-17); the stack with both users is checked by `pnpm prod:check` in CI | [security.md](./security.md) section 12, [BE-0044](./decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md) |
| Secret rotation and the log scan | Implemented, drilled locally; **the staging drill blocked** (P8-BE-04) | [security.md](./security.md) sections 5 and 14 |
| Runbooks | Written and checked against the code by unit tests; **the walk-through by a second person on staging blocked** (P8-BE-13) | [../runbooks.md](../runbooks.md) |

Separate database users are built (P8-BE-17,
[BE-0044](./decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)): in production the API and the
worker connect as `zappyo_app`, which cannot change the schema, and only the migrate step and the backup use
the owner ([security.md](./security.md) section 12). The whole stack with the two users is started only by
`pnpm prod:check` and `pnpm backup:check` in CI (they were not run locally when it was built).
Automated dependency update pull requests are set up (Dependabot, P8-PL-14, section 11).

## What to read, in order

| # | File | Read it when |
|---|---|---|
| 1 | [folder-structure.md](./folder-structure.md) | Always. Where every backend file goes. |
| 2 | [conventions.md](./conventions.md) | Always. How backend code is written. |
| 3 | [api-design.md](./api-design.md) | You add or change an endpoint. |
| 4 | [database-design.md](./database-design.md) | You add or change a table, column or index. |
| 5 | [auth-and-permissions.md](./auth-and-permissions.md) | You touch login, sessions, roles or a protected route. |
| 6 | [game-pipeline.md](./game-pipeline.md) | You touch uploads, build processing, preview, publish or rollback. |
| 7 | [storage.md](./storage.md) | You read or write files. |
| 8 | [jobs-and-worker.md](./jobs-and-worker.md) | You add or change a background job. |
| 9 | [caching.md](./caching.md) | You cache something or change data the website shows. |
| 10 | [analytics.md](./analytics.md) | You touch events, statistics, popularity or trending. |
| 10a | [performance.md](./performance.md) | You add a list or report query or an index, or measure speed (large seed, load tests), or change how the backend behaves when a service is down (failure drills). |
| 11 | [security.md](./security.md) | Always skim. Read fully for anything that takes outside input. |
| 12 | [testing.md](./testing.md) | Before you write tests. |
| 13 | [decisions/README.md](./decisions/README.md) | Before you choose between two approaches. |
| 14 | [plans/README.md](./plans/README.md) | Before you start any work. Find your step. |

Root docs every backend developer also needs: [../conventions.md](../conventions.md),
[../api-design.md](../api-design.md), [../security.md](../security.md), [../glossary.md](../glossary.md),
[../tech-stack.md](../tech-stack.md).

## Map of this folder

```text
kyp/backend/
├── README.md                  ← you are here
├── folder-structure.md        Inside apps/api, apps/worker and the backend packages
├── conventions.md             Backend coding rules
├── api-design.md              Every endpoint, module by module
├── database-design.md         Every table, its columns, constraints and indexes
├── auth-and-permissions.md    Login, sessions, two-factor, roles, permissions
├── game-pipeline.md           Upload → scan → process → preview → publish → rollback
├── storage.md                 Buckets, storage keys, the storage package
├── jobs-and-worker.md         Queues, jobs, retries, scheduled jobs
├── caching.md                 Redis caching and website cache refresh
├── analytics.md               Events, daily summaries, popularity, trending
├── performance.md             Large seed, query plans, indexes, slow-query log, load tests, failure drills
├── security.md                Backend security checklist
├── testing.md                 Backend test strategy
├── decisions/                 Backend-only decisions (BE-NNNN)
└── plans/                     Backend steps for each of the 8 phases
```

## API modules

Each module is one folder in `apps/api/src/modules/`. A module owns its routes, business rules and queries.

| Module | What it owns | Phase |
|---|---|---|
| `health` | Liveness and readiness checks | 1 |
| `admin-auth` | Admin login, logout, session, two-factor, password reset | 1 |
| `admin-users` | Admin accounts, roles, permissions | 1 |
| `audit-logs` | Recording and listing who did what | 1 (record), 7 (views) |
| `uploads` | Upload sessions and signed multipart upload URLs | 2 |
| `games` | Game records, publication status, publish rules | 2 |
| `game-builds` | Build versions, processing status, preview, activate, rollback | 2 |
| `categories` | Category tree, ordering, merge | 2 |
| `tags` | Tags, merge | 2 |
| `media` | Image and media assets | 2 |
| `collections` | Curated game lists | 3 |
| `homepage` | Configurable homepage sections | 3 |
| `search` | Game search (PostgreSQL full-text) | 3 |
| `player-auth` | Player registration, login, session | 3 |
| `player-library` | Favorites, ratings, recently played, saved progress | 3 |
| `seo` | SEO settings, per-page metadata, redirects, sitemap data, robots | 4 |
| `pages` | CMS pages and revisions; the bin and restore (P8-BE-15) | 4, 8 |
| `blogs` | Blog posts, authors, blog categories and tags; the posts' bin and restore (P8-BE-15) | 4, 8 |
| `faqs` | FAQ groups and questions (global, game, category, developer) | 4 |
| `navigation` | Header, sidebar and footer menus | 4 |
| `advertisements` | Ad providers, placements, units, campaigns, the `ads` and `consent` settings and emergency switch, public ad config, `ads.txt`, a game's ads switch, the ad report over stored numbers (built, P5-BE-02 to P5-BE-10, P5-BE-12; fetching the numbers, P5-BE-11, is blocked) | 5 |
| `developers` | Developer records | 6 |
| `submissions` | Developer submissions and the review workflow | 6 |
| `contact` | Contact form messages | 6 |
| `game-reports` | Problem reports about games | 6 |
| `analytics` | Event ingestion, reports, dashboard numbers, the internal rankings refresh | 7 |
| `inbox` | `GET /v1/admin/inbox-counts`: the inbox counts the caller may see | 6 |
| `security` | `POST /v1/security/csp-reports`: the website's CSP reports ([BE-0041](./decisions/BE-0041-operations-health-check-and-csp-reports.md)) | 8 |
| `settings` | Global platform settings and feature flags | 1 (base), 7 (full) |
| `system` | Operational views for admins: queues, jobs, failed builds, storage usage | 7 |

The original spec names some modules differently (`auth`, `users`). We split them into `admin-auth`,
`admin-users`, `player-auth` and `player-library` because admin and player accounts are fully separate
([BE-0002](./decisions/BE-0002-separate-admin-and-player-accounts.md)).

## Worker job areas

Each area is one folder in `apps/worker/src/`. Details: [jobs-and-worker.md](./jobs-and-worker.md).

| Folder | Queue | Jobs |
|---|---|---|
| `game-processing/` | `game-processing` | Process a build, re-apply headers, delete build and game files, check one external game URL, purge a disabled game's host from the CDN, scan a submission file |
| `media-processing/` | `media-processing` | Create image variants (WebP, AVIF), delete media files |
| `email/` | `email` | Send one email through SMTP |
| `analytics/` | `analytics` | Flush the event buffer, build daily summaries and the final run, compute trending, drop old raw events |
| `maintenance/` | `maintenance` | Scheduled publishing, cleanup, website cache refresh, SEO reports, submission expiry and retention, the stuck-build and stuck-scan sweeps, storage measure, retention |
| `operations/` | `maintenance` | The operations health check every 5 minutes (P8-BE-12) |
| `security-scanning/` | — | The ClamAV client and the script checks, used by the build and submission jobs |

31 jobs and 20 schedules in all (`apps/worker/src/jobs.ts`).

## Things only someone outside the code can unblock

| Item | Needed for | Phase |
|---|---|---|
| Optional, if the owner sends them later: a Construct build and a Unity WebGL build with the decompression fallback (every other engine is verified; the owner chose to launch without them, decision 0038 point 14) | Proving the last two engine cases | 2, 8 (P8-FE-06) |
| The owner's Gmail address and app password (SMTP) | Sending real email | 1, 3, 6 |
| AdSense and H5 Games Ads approval, real publisher and unit ids, the owner's Cookiebot Domain Group ID | Real ad units, ad reports (P5-BE-11) and ad revenue on the dashboard | 5, 7 |
| Bot-check production keys, the owner's facts in the policy pages (the `[OWNER: …]` placeholders, P8-BE-19), the legal review | Public forms in production, submissions (the developer terms must be published), the policy pages and the consent rule | 4, 6, 7 |
| Final domain names, the hosting choice and a staging server | Cookie, proxy, canonical and game-domain configuration; every staging run of Phase 8 | 1, 4, 8 |
| The owner's Sentry project and DSN | Seeing errors and operations events in Sentry | 8 |
| A second person | The runbook walk-throughs and the review of this docs pass | 8 |
