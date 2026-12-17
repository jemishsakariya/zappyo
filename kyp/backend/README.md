# Backend — Start Here

This folder explains the Zappyo backend: the API, the background worker, the database and file storage.
Read [../README.md](../README.md) first. It holds the working rule: **read → plan → code → test → update kyp.**

> **Current state (update when it changes):** Phase 1 is done (2026-12-05,
> [plan](./plans/phase-1-foundation.md)): the API (`apps/api`) with config, logging, errors, health checks,
> the database package, Redis, cache, rate limits, admin sign-in with optional two-factor, permissions, the
> audit log, admin users and roles, settings and maintenance mode; the worker (`apps/worker`) with email and
> the session cleanup; and the `@zappyo/storage` package. Real email waits for the owner's Gmail details.
> Phase 2 ([plan](./plans/phase-2-game-management.md)) has built every step but one: categories, tags,
> uploads, media, the sanitiser, games, archive safety, engine detection, the build pipeline and its jobs,
> previews, activation, publication, external URLs, bulk actions, the dashboard counts and the public game
> resource. P2-BE-26 (every engine played for real) waits only for the owner's Construct build and a Unity
> WebGL build with the decompression fallback (Unity with Brotli files is verified with an open-source
> build, Gzip and uncompressed with variants re-packed from it, 2026-12-15).
> Phase 3 is done (2026-12-16): P3-BE-01 added its tables (collections, homepage sections, players, favorites,
> play history, votes, saved progress) and the search columns, whose keywords database triggers keep
> current; P3-BE-02 the public game list, page, related games and `…/play`
> ([BE-0013](./decisions/BE-0013-public-game-orders-badge-and-new-game-position.md)); P3-BE-03 the public
> categories and tags, whose counts leave out disabled games
> ([BE-0014](./decisions/BE-0014-public-catalogue-counts-and-category-tree.md)); P3-BE-04 search and
> suggestions ([BE-0015](./decisions/BE-0015-search-query-rules.md)); P3-BE-05 collections
> ([BE-0016](./decisions/BE-0016-collection-rules.md)); P3-BE-06 homepage sections
> ([BE-0017](./decisions/BE-0017-homepage-section-rules.md)); P3-BE-07 the website cache refresh after every
> public change ([BE-0018](./decisions/BE-0018-cache-refresh-rules.md)); P3-BE-08 the Redis cache of the hot
> public reads ([BE-0019](./decisions/BE-0019-cached-public-reads.md)); P3-BE-09 player accounts
> ([BE-0020](./decisions/BE-0020-player-account-rules.md)); P3-BE-10 and P3-BE-11 favorites and recently played
> ([BE-0021](./decisions/BE-0021-player-library-rules.md)); P3-BE-12 ratings and the anonymous voter
> ([BE-0022](./decisions/BE-0022-ratings-and-the-anonymous-voter.md)); P3-BE-13 saved progress
> ([BE-0023](./decisions/BE-0023-saved-progress-rules.md)); P3-BE-14 account settings and deletion
> ([BE-0024](./decisions/BE-0024-player-account-settings-and-deletion.md)); P3-BE-15 game tiles for a list of
> slugs (`POST /v1/games/lookup`); P3-BE-16 the website server's requests outside the per-IP rate limits
> ([BE-0025](./decisions/BE-0025-website-server-requests-are-not-rate-limited-per-ip.md)) (2026-12-15); P3-BE-17 the
> `featured` filter on the admin games list. Every Phase 3
> backend step is built and its tests pass in CI; the docs were checked in the phase review (P3-PL-05).
> Phase 4 ([plan](./plans/phase-4-seo-cms.md)) is done: P4-BE-01 added the content and SEO tables;
> P4-BE-02 the `seo` settings, per-page SEO overrides and the public `seo` blocks; P4-BE-03 redirects (automatic
> on slug changes and merges, admin CRUD, the public lookup); P4-BE-04 the sitemap and robots data; P4-BE-06 CMS
> pages with revisions and the public page; P4-BE-07 content preview tokens; P4-BE-08 the blog (posts with
> revisions and preview, categories, tags, authors, related posts, the public blog); P4-BE-09 scheduled
> publishing of pages and posts; P4-BE-10 FAQs (groups and questions for every scope, on the game and category
> pages); P4-BE-05 the SEO reports (missing metadata and broken links, built by a daily job); P4-BE-11 navigation menus (`GET /v1/navigation`, admin menus and items, the default menus seeded);
> P4-BE-12 the draft policy pages in the seed; P4-BE-13 the cache tags (the public menus cached in Redis, group
> `navigation`). Every Phase 4 backend step is done.
> Phase 5 ([plan](./plans/phase-5-advertising.md)) is built; only P5-BE-11 is Blocked (provider reports): P5-BE-01 added the advertising tables, the
> seed and the shared contracts; P5-BE-02 to P5-BE-10 and P5-BE-12 built the `advertisements` module
> (`apps/api/src/modules/advertisements/`): providers with write-only encrypted secrets and the
> `test-connection` check, placements, ad units, campaigns, the `ads` and `consent` settings with the
> emergency switch, the public ad configuration and `ads.txt` (cached in Redis, group `ads`), a game's ads
> switch, the report over stored provider numbers, and the cache tags and audit entries for every ad change.
> P5-BE-11 (fetching provider reports) is blocked until the providers approve the site; real publisher and
> unit ids and the consent tool wait for the owner.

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
| `pages` | CMS pages and revisions | 4 |
| `blogs` | Blog posts, authors, blog categories and tags | 4 |
| `faqs` | FAQ groups and questions (global, game, category, developer) | 4 |
| `navigation` | Header, sidebar and footer menus | 4 |
| `advertisements` | Ad providers, placements, units, campaigns, the `ads` and `consent` settings and emergency switch, public ad config, `ads.txt`, a game's ads switch, ad reports (built, P5-BE-02 to P5-BE-10, P5-BE-12) | 5 |
| `developers` | Developer records | 6 |
| `submissions` | Developer submissions and the review workflow | 6 |
| `contact` | Contact form messages | 6 |
| `game-reports` | Problem reports about games | 6 |
| `analytics` | Event ingestion, reports, dashboard numbers | 7 |
| `settings` | Global platform settings and feature flags | 1 (base), 7 (full) |
| `system` | Operational views for admins: queues, jobs, failed builds, storage usage | 7 |

The original spec names some modules differently (`auth`, `users`). We split them into `admin-auth`,
`admin-users`, `player-auth` and `player-library` because admin and player accounts are fully separate
([BE-0002](./decisions/BE-0002-separate-admin-and-player-accounts.md)).

## Worker job areas

Each area is one folder in `apps/worker/src/`. Details: [jobs-and-worker.md](./jobs-and-worker.md).

| Folder | Queue | Jobs |
|---|---|---|
| `game-processing/` | `game-processing` | Process a build, re-apply headers, delete build files, check external game URLs |
| `media-processing/` | `media-processing` | Create image variants (WebP, AVIF), delete media files |
| `email/` | `email` | Send one email through SMTP |
| `analytics/` | `analytics` | Flush the event buffer, build daily summaries, compute trending |
| `maintenance/` | `maintenance` | Scheduled publishing, cleanup, website cache refresh, retention |

## Things only someone outside the code can unblock

| Item | Needed for | Phase |
|---|---|---|
| Real game builds (Unity WebGL, Phaser, HTML5 Canvas, Godot, Construct) | Proving the pipeline works with real engines | 2 |
| An authorised external game URL | Testing the external iframe method | 2 |
| SMTP server details | Sending email | 1 (password reset), 6 |
| AdSense and H5 Games Ads approval | Real ad units and revenue reports | 5 |
| Final domain names | Cookie, proxy and game-domain configuration | 1 (config), 8 (go-live) |
