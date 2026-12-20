# Tech Stack

This file is the written form of the owner's sheet
([reference/Zappyo_Tech_Stack.xlsx](./reference/Zappyo_Tech_Stack.xlsx)). **It is the source of truth for
technology.** Where the original spec says something different, this file wins
([decision 0001](./decisions/0001-tech-stack-sheet-is-source-of-truth.md)).

Do not add, remove or swap a tool without writing a decision record and updating this file.

## The stack

| Layer | Technology | Version / note | Why |
|---|---|---|---|
| Language | TypeScript (strict) everywhere | | One language for the website, admin panel, API and SDK, with shared types |
| Runtime | Node.js | 24 LTS | Meets the minimum Node version for the frameworks below |
| Monorepo | Turborepo + pnpm | | Fast builds, and shared packages for types, validation, UI and the game SDK |
| Public website | Next.js (App Router) + React | Next.js 16, latest patch (16.4.1 or later); React 19 | Server-side rendering for SEO. Fast enough to hit the Core Web Vitals targets |
| Admin panel | Separate Next.js app | Next.js 16 | Runs on its own subdomain, so it is isolated from the public site |
| Styling / UI | Tailwind CSS + shadcn/ui | Tailwind v4 | Fast to build with, and we own the design system |
| Backend API | Fastify + fastify-type-provider-zod + @fastify/swagger | Fastify 5 (v6 is still in alpha) | Fast, lightweight and widely used. Its plugin system gives each module its own folder without NestJS's decorators and dependency-injection boilerplate. Swagger generates the OpenAPI docs from the Zod schemas |
| Validation | Zod, shared between frontend and backend | Fastify uses the same Zod schemas for request checks and API docs | One schema checks admin forms, API requests and settings |
| Database | PostgreSQL | 17 or 18 | Relational data, plus built-in full-text search for game search |
| ORM | Prisma | Use 8 if it is marked stable, otherwise pin `prisma@7` | Type-safe queries and safe migrations |
| Cache + job queue | Redis (or Valkey) + BullMQ | | Caching, rate limits, sessions and game-processing jobs |
| Game and media storage | Garage (self-hosted on our server) | S3-compatible. All access goes through one module using `@aws-sdk/client-s3` and env variables, so we can move to Amazon S3 later | Files stay on our own server with no storage bill. Actively maintained |
| CDN / firewall | Cloudflare | | Sits in front of every domain. Caches game files so our server is not serving every download, and handles bot and DDoS protection |
| Local storage for development | Garage in Docker | | The same storage we run in production, on the developer's machine |
| Authentication | Sessions we build ourselves: argon2id passwords, HTTP-only cookies, optional TOTP two-factor for admins (decision 0019) | | Matches the spec's security requirements. No SaaS login service for admins |
| Malware scanning | ClamAV in the worker + our own ZIP checks | ZIP checks read archives with yauzl 3.4 (P2-BE-10) | Checks paths, ZIP bombs, symlinks and suspicious scripts |
| Image processing | sharp | 0.35 (installed in the worker, P2-BE-07) | Thumbnails in WebP and AVIF |
| Rich text editor | TipTap + DOMPurify or sanitize-html | sanitize-html 2.18 on the server (P2-BE-08); TipTap 3.35 editor and DOMPurify 3.5 in the admin viewer, on rules shared through `@zappyo/validation` (P2-AD-04, [AD-0010](./adminpanel/decisions/AD-0010-tiptap-editor-and-dompurify-viewer-on-shared-rules.md)); sanitize-html again in the website's server-side `RichText` (P3-FE-04) | For blog posts, website pages and game descriptions |
| Admin tables, forms and charts | TanStack Table, React Hook Form, Recharts, dnd-kit | dnd-kit core 6.3, sortable 10.0, utilities 3.2, not the 0.x `@dnd-kit/react` (AD-0008, P2-AD-01); Recharts 3.11 with its peer `react-is` 19, loaded lazily (P7-AD-01) | For game lists, drag-and-drop sorting and the dashboard |
| Large uploads | S3 multipart uploads through API upload sessions; our own small upload client ([AD-0009](./adminpanel/decisions/AD-0009-our-own-upload-client-instead-of-uppy.md)), shared by the admin panel and the public submission form as `@zappyo/upload-client` ([decision 0028](./decisions/0028-phase-6-submission-rules.md) section 8), instead of the Uppy of the original sheet | | Files upload in chunks straight to Garage, never through the API server |
| Email | Nodemailer | Sends through any SMTP server (Gmail/Workspace, Zoho, Brevo, SES SMTP…) | Notifications for submissions and contact forms. Sent from the BullMQ worker so a slow mail server never delays an API request |
| Ads | AdSense + H5 Games Ads + a Google-certified consent tool: Cookiebot ([FE-0036](./frontend/decisions/FE-0036-cookiebot-consent-adapter.md)) | Ads need Google approval; Cookiebot needs the owner's account | Google requires a certified consent tool for visitors in the EU and UK; analytics and error tracking wait for it too |
| Testing | Vitest + Playwright | | One test runner across the whole project |
| Deployment | Docker, Nginx or Caddy, GitHub Actions | | Works on any host, with no lock-in |

## Key choices from the sheet

| Choice | What we do | Why |
|---|---|---|
| Game storage | Self-host Garage on our server, with Cloudflare caching in front | No per-download storage fees. We store only file paths in the database, never full URLs, so a later move to Amazon S3 is a config change plus one file copy |
| Game isolation | The sheet: a separate game domain with a subdomain per game. **Changed by the owner on 2026-12-05:** a subdomain of the main domain, one host per game: `{gameKey}.play.zappyo.games` ([decision 0016](./decisions/0016-game-hosts-under-play-zappyo-games.md)); since 2026-12-19 `{gameKey}.zappyo.games`, one label deep, on Cloudflare's free certificate ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md)) | Each game gets its own browser storage and cannot read login cookies or other games' data |
| Hosting at launch | One VPS (DigitalOcean Bangalore or Hetzner) with Docker Compose and Cloudflare in front, plus enough disk or attached block storage for game files | Enough to launch. Move to a managed database and more servers once there is real traffic. Back up the Garage data, since the games live only there |

## Deliberately skipped at launch

| Item | Use instead | When to revisit |
|---|---|---|
| Microservices and Kubernetes | Modular monolith on one server | When one part clearly needs to scale on its own |
| Elasticsearch or Meilisearch | PostgreSQL full-text search | Once the catalogue reaches thousands of games |
| Own analytics pipeline (ClickHouse) | Postgres with daily summary tables | When event volume slows Postgres down |
| Ad revenue reports | Wait for provider approval | After AdSense and H5 Games Ads approve the site |
| Metrics and tracing (OpenTelemetry, Grafana) | Pino logs; hosted Sentry for errors only, and the worker's `check-operations-health` job for alerts ([decision 0031](./decisions/0031-phase-8-production-rules.md), [BE-0041](./backend/decisions/BE-0041-operations-health-check-and-csp-reports.md)) | Once real traffic arrives |

## Where the sheet differs from the original spec

| Topic | Original spec | What we do (sheet) |
|---|---|---|
| Backend framework | NestJS | Fastify 5 with Zod and Swagger |
| Test runners | Vitest, Jest, Playwright | Vitest and Playwright only |
| Object storage | "S3-compatible object storage" | Garage, self-hosted, behind one storage module |
| Monitoring | Structured logging, error tracking and metrics | Structured Pino logs; error tracking with hosted Sentry (errors only, scrubbed) and alerts from a worker job since Phase 8 ([decision 0031](./decisions/0031-phase-8-production-rules.md)); no metrics server at launch |
| Ad revenue reporting | Build reporting where provider APIs allow | Build after the providers approve the site |
| Reverse proxy | Nginx | Nginx — the sheet allowed Nginx or Caddy; the owner chose Nginx ([decision 0014](./decisions/0014-nginx-as-the-reverse-proxy.md)) |

## Choices made after the sheet

Where the sheet offered a choice or left something open, this is what was decided.

| Topic | Choice | Decided |
|---|---|---|
| Reverse proxy (sheet: "Nginx or Caddy") | **Nginx** | Owner, 2026-12-04 — [decision 0014](./decisions/0014-nginx-as-the-reverse-proxy.md) |
| Rich text cleaning (sheet: "DOMPurify or sanitize-html") | **sanitize-html**, on the server | Team, at the owner's request, 2026-12-04 — [decision 0015](./decisions/0015-sanitize-html-for-rich-text.md) |
| SMTP server for email (sheet: "any SMTP server") | **Gmail** | Owner, 2026-12-04. The Gmail address and an app password are supplied later as environment variables. Gmail limits how many emails one account may send per day; that is fine for launch and is rechecked when submission volume grows |
| Main domain | **`zappyo.games`** | Owner, 2026-12-04 |
| Game hosts (sheet: a separate game domain) | **Subdomains of the main domain: `{gameKey}.zappyo.games`** (first `{gameKey}.play.zappyo.games`) | Owner (subdomain) and team (name and protections), 2026-12-05 — [decision 0016](./decisions/0016-game-hosts-under-play-zappyo-games.md); owner (one label deep, the free certificate, the ID), 2026-12-19 — [decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md) |

## Additions made during planning

These tools are **not on the owner's sheet**. The owner confirmed TanStack Query on 2026-12-04 and raised no
objection to the others when they were listed, so the plans use them. Any of them can still be replaced by a
new decision record.

| Tool | Used for | Where it is decided | First needed |
|---|---|---|---|
| TanStack Query | Loading, refreshing and polling server data in the admin panel | [adminpanel/decisions/AD-0007](./adminpanel/decisions/AD-0007-tanstack-query-for-server-state.md) | Phase 1 |
| lucide-react | Icons (the icon set shadcn/ui uses) | [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md) | Phase 1 |
| Testing Library | Component tests, run by Vitest | [testing.md](./testing.md) | Phase 1 |
| axe (inside Playwright) | Automated accessibility checks | [testing.md](./testing.md) | Phase 3 |
| Lighthouse CI (`@lhci/cli` 0.17.0, development only, in `scripts/`) | Measuring Core Web Vitals on key pages | [decisions/0024](./decisions/0024-lighthouse-report-and-demo-catalogue.md) | Phase 3 |
| Cloudflare Turnstile | Bot protection on public forms; the API's verifier (`apps/api/src/common/bot-check/`, plain `fetch`, no library) is built (P6-PL-03) | [decisions/0029](./decisions/0029-cloudflare-turnstile-for-public-forms.md) | Phase 6 |
| Mailpit | Catching emails in development and CI only | [plans/phase-6-developer-submissions.md](./plans/phase-6-developer-submissions.md) | Phase 6 |
| Lefthook | Git hooks: format and lint staged files, check commit messages | [decisions/0018](./decisions/0018-lefthook-and-tsx-for-developer-tooling.md) | Phase 1 |
| tsx | Running TypeScript developer scripts (never used by apps at runtime) | [decisions/0018](./decisions/0018-lefthook-and-tsx-for-developer-tooling.md) | Phase 1 |
| gitleaks | Secret scan of the Git history in CI | [decisions/0020](./decisions/0020-ci-with-github-actions-gitleaks-and-pnpm-audit.md) | Phase 1 |
| `pnpm audit` | Dependency audit in CI (high and critical fail the build) | [decisions/0020](./decisions/0020-ci-with-github-actions-gitleaks-and-pnpm-audit.md) | Phase 1 |
| Dependabot | Weekly dependency update pull requests (pnpm, GitHub Actions, Dockerfiles, Compose files), each reviewed by a person; GitHub's built-in service, configured in `.github/dependabot.yml` | [decisions/0037](./decisions/0037-dependency-update-pull-requests.md) | Phase 8 |
| yauzl | Reading game ZIP archives in the worker: the central directory first, then one entry at a time | [backend/decisions/BE-0009](./backend/decisions/BE-0009-yauzl-for-reading-game-archives.md) | Phase 2 |
| esbuild | Bundling the one-file Game SDK script (`zappyo-sdk.js`), a development tool of `packages/game-sdk`; also bundles the website's player test harness | [frontend/decisions/FE-0018](./frontend/decisions/FE-0018-sdk-script-ships-inside-each-build.md), [FE-0019](./frontend/decisions/FE-0019-example-games-and-their-browser-check.md) | Phase 2 |
| Phaser | The Phaser example games of the Game SDK, which are also the Phaser test builds; copied into those builds, shipped by no Zappyo app | [frontend/decisions/FE-0019](./frontend/decisions/FE-0019-example-games-and-their-browser-check.md) | Phase 2 |
| Three.js, PlayCanvas | The engines of the Three.js and PlayCanvas test samples; copied into those test builds, shipped by no Zappyo app | [decisions/0023](./decisions/0023-open-source-engine-samples-as-test-builds.md) | Phase 2 |
| Godot editor (downloaded) | Exports the Godot test sample (the official Pong demo) in tests; downloaded from the Godot release on GitHub and checked against pinned hashes, never installed in an app | [decisions/0023](./decisions/0023-open-source-engine-samples-as-test-builds.md) | Phase 2 |
| Unity WebGL sample build (downloaded) | The Unity WebGL test sample (the MIT `UnityWebGL-LoadingTest` project's published Unity 6 build); downloaded in tests from its author's site and checked against pinned hashes, never committed or shipped | [decisions/0023](./decisions/0023-open-source-engine-samples-as-test-builds.md) | Phase 2 |
| k6 (`grafana/k6:2.4.0` Docker image, development and staging only; installed 2026-12-17) | Load tests: the scripts in `tests/load/` (P8-BE-08, P8-PL-10), run with `docker run grafana/k6:2.4.0 run …`; never part of an app or image we ship | [decisions/0031](./decisions/0031-phase-8-production-rules.md) section 3, [backend/performance.md](./backend/performance.md) section 6 | Phase 8 |

## Version rules

- Use the versions above. When a version says "or later", install the latest stable patch at setup time and
  pin the exact version in `package.json`.
- **Prisma:** at Phase 1 setup, check whether Prisma 8 is marked stable. If yes, use it. If not, pin
  `prisma@7`. Write the result in this file.
- All apps and packages use the same version of shared libraries (TypeScript, Zod, React). Versions are
  managed in one place with the pnpm catalog.
- Never use alpha, beta or release-candidate versions in `main`.

## Versions actually installed

Checked on 2026-12-05 at the start of Phase 1 (step P1-PL-01). JavaScript libraries are pinned once in the
pnpm catalog (`pnpm-workspace.yaml`) or, for single-use tools, in the package that uses them. A version in
the "Installed" column is in the lockfile now; "Chosen" means it is the version the step that first needs it
will install.

| Tool | Pinned version | State | Notes |
|---|---|---|---|
| Node.js | 24 LTS (`.nvmrc`, `engines`); checked with 24.23.0 | Installed | |
| pnpm | 10.34.9 (`packageManager`) | Installed | pnpm 12 exists; the docs ask for 10.x, kept until a decision says otherwise |
| Turborepo | 2.11.13 | Installed | |
| TypeScript | 6.0.3 | Installed | TypeScript 7.0 exists, but typescript-eslint 8.74 and eslint-config-next 16.5 accept only `<6.1`. Move when they support 7 |
| ESLint / typescript-eslint | 10.16.0 / 8.74.0 | Installed | With `@eslint/js` 10.0.1, `globals` 17.15.0, `eslint-config-prettier` 10.1.9 |
| Prettier | 3.10.2 | Installed | |
| Vitest | 5.1.2 | Installed | `@vitest/coverage-v8` 5.1.2 |
| tsx | 4.23.15 | Installed | |
| Lefthook | 2.3.1 | Installed | |
| GitHub Actions | `actions/checkout@v5`, `actions/setup-node@v5`, `actions/cache@v4`, `actions/upload-artifact@v4` | Installed (CI) | `.github/workflows/ci.yml`; the shared steps are in `.github/actions/` |
| gitleaks | v8.30.1 (`ghcr.io/gitleaks/gitleaks:v8.30.1`) | Installed (CI) | Run as a container in the security job; config in `.gitleaks.toml` |
| effect (override) | 3.22.6 | Installed | Not used by us: Prisma 7.10.1 pins 3.20.0, which has a high advisory (GHSA-7589-6fvf-x4pw). `overrides` in `pnpm-workspace.yaml` until Prisma ships the fix |
| Zod | 4.6.7 | Installed | `packages/game-sdk` uses its `zod/mini` build, bundled into the SDK script (FE-0015) |
| esbuild | 0.28.2 | Installed | Builds the SDK script (FE-0018); the same version Vite and tsx already use |
| Phaser | 4.2.1 | Installed | Development dependency of `packages/game-sdk` only (FE-0019) |
| Three.js / PlayCanvas | 0.187.0 / 2.24.4 | Installed | Development dependencies of `tests/fixtures` only (decision 0023) |
| Godot editor and web export template | 4.8-stable (`Godot_v4.8-stable_linux.x86_64`, `web_nothreads_release.zip`) | Downloaded by tests | Fetched by `tests/fixtures/src/godot-sample.ts` into the git-ignored `generated/godot/`, hashes pinned there (decision 0023) |
| Unity WebGL sample build | Unity `6000.0.74f1`, WebGL 2, Brotli (`deml.io/experiments/unity-webgl/6000.0.74f1-webgl2/`) | Downloaded by tests | Fetched by `tests/fixtures/src/unity-sample.ts` into the git-ignored `generated/unity/`, a SHA-256 pinned per file; its Gzip and uncompressed variants are re-packed from it there (decision 0023) |
| pg / ioredis / `@aws-sdk/client-s3` | 8.23.1 / 6.1.1 / 3.1185.0 | Installed | pg by the database package, ioredis by the API and BullMQ, the S3 client only by `packages/storage` (and the services smoke test). `apps/web` and `apps/admin` have pg and ioredis as dev dependencies for their browser-test helpers only (`tests/support/`); `apps/admin` also has otpauth there, to make two-factor codes for test admins |
| `@aws-sdk/s3-request-presigner` / `@aws-sdk/lib-storage` | 3.1185.0 / 3.1185.0 | Installed | Only in `packages/storage`: signed URLs, and streamed uploads in parts |
| PostgreSQL | 18 (`postgres:18-alpine`, 18.7 when checked) | Installed (Docker) | PostgreSQL 19 exists; the sheet says 18 |
| Valkey (Redis protocol) | 9.2 (`valkey/valkey:9.2-alpine`) | Installed (Docker) | The sheet allows Redis or Valkey |
| Garage | v2.6.0 (`dxflrs/garage:v2.6.0`) | Installed (Docker) | Admin API v2. The web endpoint serves the games and media buckets to the proxy ([0021](./decisions/0021-proxy-reads-files-through-the-garage-web-endpoint.md)) |
| ClamAV | 1.5 (`clamav/clamav:1.5`, 1.5.5 when checked) | Installed (Docker) | The official image. Locally and in CI it uses the signature database it was built with (`CLAMAV_NO_FRESHCLAMD`); production keeps freshclam on |
| Nginx | 1.31 (`nginx:1.31-alpine`; 1.30 until 2026-12-20, Dependabot pull request 7) | Installed (Docker) | The local and production proxies (`infrastructure/proxy/`, `infrastructure/proxy/production/`), with `auth_request` for the API checks ([0014](./decisions/0014-nginx-as-the-reverse-proxy.md)); production uses `add_header_inherit merge` (1.29.3 and later) and upstream `resolve`, both in 1.30 and 1.31 |
| Trivy | 0.77.0 (`aquasec/trivy:0.77.0`) | Installed (CI) | Scans the six release images (the backup image too) for HIGH and CRITICAL vulnerabilities in the CI job "Image scan (Trivy)"; accepted findings in `.trivyignore` with a reason ([decision 0031](./decisions/0031-phase-8-production-rules.md) section 3, P8-BE-05) |
| age | 1.4.0 (built from source with Go 1.27.5 in `infrastructure/docker/backup.Dockerfile`) | Installed (backup image) | Encrypts the database dumps to the owner's public keys; only public keys are on the server ([decision 0031](./decisions/0031-phase-8-production-rules.md) section 3, [0033](./decisions/0033-backups-from-one-container.md)). The project publishes no checksum file, so the sums are of the downloaded archives |
| rclone | 1.76.1 (built from source with Go 1.27.5 and `golang.org/x/net` v0.65.0, in the backup Dockerfile) | Installed (backup image) | Copies the games and media buckets to the off-server S3 store with their metadata, and keeps changed and deleted files 30 days in dated folders ([0033](./decisions/0033-backups-from-one-container.md)) |
| PostgreSQL client tools (`pg_dump`, `pg_restore`) | 18 (from `postgres:18-alpine`, 18.7 when checked) | Installed (backup image) | The backup image starts from the database's own image, so the dump tools match the server ([0033](./decisions/0033-backups-from-one-container.md)) |
| Mailpit (production-stack check) | v1.35.1 (`axllent/mailpit:v1.35.1`; v1.28.0 until 2026-12-20) | Installed (Docker) | The same mail catcher as local development, added only by `pnpm prod:check` (`infrastructure/production/check/compose.check.yml`) |
| GitHub Container Registry (`ghcr.io`) | — (a service) | Written (CI) | The six release images, `ghcr.io/<owner>/zappyo/<image>:<commit>`, pushed by `.github/workflows/deploy.yml` with the workflow's own token ([decision 0031](./decisions/0031-phase-8-production-rules.md) section 3, [0032](./decisions/0032-deploy-and-rollback-on-one-server.md)); no push has run yet |
| ShellCheck | 0.9.0 when checked locally (the version on GitHub's Ubuntu runner in CI) | Installed (CI) | Checks `infrastructure/production/*.sh` and the backup scripts (`infrastructure/backup/`) in CI's "Checks" job ([decision 0032](./decisions/0032-deploy-and-rollback-on-one-server.md)) |
| Docker Engine and Compose plugin (server) | The current release from Docker's apt repository (29.10.2 and v5.8.1 when the setup script was tested) | Written (server) | Installed by `infrastructure/production/setup-server.sh` on Ubuntu 24.04 or later. Updated by hand (`apt upgrade`, then check the stack): unattended upgrades take only Ubuntu's security updates ([decision 0032](./decisions/0032-deploy-and-rollback-on-one-server.md)) |
| Prisma (`prisma`, `@prisma/client`, `@prisma/adapter-pg`) | 7.10.1 | Installed | **Prisma 8 is not stable** (latest is 8.0.0-rc.40), so the version rule picks Prisma 7 |
| Next.js / React | 16.5.0 / 19.3.1 | Installed | `apps/web` and `apps/admin`. Telemetry is turned off by each app's `scripts/run-next.mjs` |
| Tailwind CSS | 4.3.5 | Installed | `@tailwindcss/postcss` 4.3.5, PostCSS 8.5.34 |
| Fonts (`@fontsource-variable/bricolage-grotesque`, `@fontsource-variable/jetbrains-mono`) | 5.3.0 / 5.3.0 | Installed | `apps/web/lib/fonts.ts` and `apps/admin/lib/fonts.ts` load the Latin variable files with `next/font/local`, so the build needs no font download and pages ask no third-party font host. SIL Open Font License |
| Fastify | 5.12.8 | Installed | `fastify-type-provider-zod` 7.0.0, `@fastify/swagger` 9.9.5, `@fastify/swagger-ui` 6.1.5 installed; `@fastify/cookie` 11.1.5 chosen |
| BullMQ | 6.7.12 | Installed | API (`common/queues/job-producer.ts`) and worker. Uses our ioredis as a peer; its optional `msgpackr-extract` speed-up is not built (not in `onlyBuiltDependencies`) |
| argon2 / otpauth / qrcode | 0.45.2 / 9.6.0 / 1.5.4 | Installed | argon2 and otpauth are used only in `apps/api/src/common/crypto/`; qrcode (with `@types/qrcode` 1.5.6) draws the enrolment QR code in the admin panel, as an SVG |
| Nodemailer | 10.6.3 | Installed | Worker only (`apps/worker/src/email/transport.ts`); ships its own types |
| Pino | 10.4.0 | Installed | |
| Sentry JavaScript SDK (`@sentry/node`, `@sentry/browser`, `@sentry/core`) | 11.27.0 | Installed (P8-PL-08) | Hosted Sentry, errors only ([decision 0031](./decisions/0031-phase-8-production-rules.md) section 5). Used only through `packages/monitoring` (`@zappyo/monitoring`), which scrubs every event; `@sentry/nextjs` is not used ([BE-0040](./backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)). v11 replaced `sendDefaultPii` with `dataCollection`, set to collect nothing personal. `@sentry/node` brings `@opentelemetry/api`, which pnpm now also gives Next.js and Vitest as their optional peer (unused: no tracing is set up) |
| TanStack Query / TanStack Table | 5.108.4 / 9.3.1 | Installed | `apps/admin` only. Table v9 is used through `useTable` with `rowSelectionFeature` only: paging, sorting and filtering are done by the API (`components/data-table/`). Both, React Hook Form, `@hookform/resolvers` and qrcode are pinned in the pnpm catalog under "Admin panel" |
| React Hook Form / `@hookform/resolvers` | 7.92.0 / 7.0.12 | Installed | `apps/admin` only; the resolver accepts Zod 4 |
| lucide-react | 1.87.0 | Installed | `packages/ui` and `apps/web` |
| shadcn/ui building blocks: `radix-ui` / `class-variance-authority` / `clsx` / `tailwind-merge` | 1.8.2 / 0.7.1 / 2.1.1 / 3.7.3 | Installed | Only in `packages/ui`. The components follow shadcn/ui's pattern (Radix primitive + `cva` variants + `cn`) but are written in the repository with our tokens; the shadcn CLI is not used, because its generated classes use Tailwind's default sizes and colours, which `theme.css` removes. `tailwind-merge` is taught the type-scale names in `src/lib/cn.ts` |
| `get-nonce` | 1.0.1 | Installed | Only in `packages/ui` (`StyleNonce`). Not a new tool: it is the hook Radix's style helper (`react-style-singleton`) already reads, made a direct dependency so the CSP nonce can be handed to it |
| Testing Library (React) / jsdom | 16.3.3 / 31.0.1 | Installed | With `@testing-library/user-event` 14.6.14 and `@vitejs/plugin-react` 6.3.1 |
| Playwright | 1.65.2 | Installed | `apps/web`, `apps/admin` and `tests/e2e`, with `@axe-core/playwright` 4.14.1 (web and admin) |
| Lint plugins for React | `@next/eslint-plugin-next` 16.5.0, `eslint-plugin-react-hooks` 7.1.1, `eslint-plugin-jsx-a11y` 6.10.2 | Installed | In `@zappyo/config`. jsx-a11y declares ESLint ≤ 9 as its peer; it runs correctly on ESLint 10 (its rule tests pass) |
