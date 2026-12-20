# Folder Structure

Where every kind of file lives. One repository (a monorepo) holds everything.

> **Status:** this is the target structure. Folders are created in the phase that first needs them — never
> create empty folders "for later". Update this file whenever a folder, app or package is added, renamed or
> removed. Checked against the repository on 2026-12-05 (end of Phase 1): everything below exists except
> `packages/game-sdk`, `packages/game-adapters`, `packages/ad-providers`, `infrastructure/backup`,
> `tests/load` and `docker-compose.prod.yml`, which come with the phases that need them. `tests/fixtures`
> (P2-PL-02) and `infrastructure/proxy` (P2-PL-03) were added on 2026-12-06, `packages/game-sdk` and
> `packages/game-adapters` in Phase 2. Checked again at the end of Phase 3 (2026-12-16): only
> `packages/ad-providers`, `infrastructure/backup`, `tests/load` and `docker-compose.prod.yml` were still to come;
> `packages/ad-providers` was added in Phase 5 (2026-12-16, P5-FE-01); `packages/upload-client` (decision 0028
> section 8) and `packages/email-templates` (P6-BE-15) in Phase 6 (2026-12-16). Phase 8 (P8-PL-04,
> 2026-12-17) added `docker-compose.prod.yml`, `infrastructure/migrate`, `infrastructure/production`,
> `infrastructure/proxy/production` and `tests/outside-access`; P8-PL-05 and P8-PL-06 added
> `infrastructure/cloudflare`, `.github/actions/deploy` and `scripts/src/deploy` (the deploy script's tests);
> P8-PL-07 added `infrastructure/backup` and `scripts/src/backup-check`; P8-BE-08 added `tests/load`.

## Top level

```text
zappyo/
├── apps/                    Things that run
│   ├── web/                 Public website            (Next.js)      → kyp/frontend
│   ├── admin/               Admin panel               (Next.js)      → kyp/adminpanel
│   ├── api/                 Backend API               (Fastify)      → kyp/backend
│   └── worker/              Background jobs           (BullMQ)       → kyp/backend
│
├── packages/                Code shared by more than one app
│   ├── database/            Prisma schema, migrations, seed, database client
│   ├── validation/          Zod schemas (API contracts) and the types inferred from them
│   ├── storage/             The one module that talks to Garage / S3
│   ├── email-templates/     Every email as subject, text and HTML (rendered by the worker; the API's previews)
│   ├── ui/                  Shared React components and design tokens (shadcn/ui based)
│   ├── game-sdk/            The optional SDK that game developers add to their games
│   ├── game-adapters/       Game player adapters (hosted HTML5, Unity WebGL, external iframe, custom)
│   ├── ad-providers/        Ad provider adapters (AdSense, H5 Games Ads, internal promos, …)
│   ├── upload-client/       Browser uploads straight to storage in parts (slicing, parallel parts,
│   │                        progress, pause, resume, retry, cancel); each app passes its own API calls
│   ├── utilities/           Small pure helpers used by several apps (slugs, dates, formatting)
│   ├── monitoring/          Error tracking (Sentry) behind one scrubber, for all four apps (BE-0040)
│   └── config/              Shared TypeScript, ESLint, Prettier and Tailwind configuration
│
├── infrastructure/          Everything needed to run the system
│   ├── docker/              Dockerfiles, one per image (web, admin, api, worker, migrate, backup); .dockerignore is
│   │                        at the root; pinned-images.sh prints the outside images pinned by digest, for CI
│   │                        to pull (decision 0037)
│   ├── migrate/             The migrate image's program (workspace @zappyo/migrate): storage setup, migrations,
│   │                        the app database role (BE-0044), reference data, first admin (BE-0036); src/garage/ is the Garage admin code that
│   │                        `pnpm storage:bootstrap` uses too
│   ├── proxy/               Nginx reverse proxy (workspace @zappyo/proxy): nginx.conf and templates/ (local:
│   │                        game hosts, previews, media; the *.inc.template rules are shared with production),
│   │                        production/ (every production host, TLS, refused paths, Cloudflare's addresses),
│   │                        test/ (integration tests), README.md (API check contract)
│   ├── production/          production.env.example (the environment file of docker-compose.prod.yml),
│   │                        check/ (the Compose files only `pnpm prod:check` adds, and compose.e2e.yml,
│   │                        the test settings only `pnpm release-stack` adds, decision 0034), deploy.sh (deploy and
│   │                        roll back on the server), release-files.txt (what a release folder holds) and
│   │                        setup-server.sh (prepares an Ubuntu server) (decision 0032)
│   ├── cloudflare/          README.md: every Cloudflare setting, written down to be recreated (P8-PL-05)
│   ├── garage/              Garage config for local development, CI and production (garage.toml)
│   ├── postgres/init/       SQL run once by the local PostgreSQL container (creates zappyo_test)
│   └── backup/              The backup container (workspace @zappyo/backup, decision 0033): bin/zappyo-backup
│                            and lib/ (the commands, run in infrastructure/docker/backup.Dockerfile),
│                            systemd/ (the host's daily timer), check/ (the Compose file only
│                            `pnpm backup:check` adds), test/ (integration tests of the built image)
│
├── tests/
│   ├── e2e/                 Playwright scenarios across the system (workspace @zappyo/e2e):
│   │                        scenarios/ (one file per scenario), real-builds/ (real builds played
│   │                        on the website's game page), public-site/ (admin changes reaching the
│   │                        website, P3-AD-09), analytics-and-settings/ (a play reaching the
│   │                        reports, the settings screens reaching the website, P7-PL-03),
│   │                        fixtures/ (test data helpers), smoke/ with smoke.config.ts (the read-only
│   │                        smoke set for a running site, `pnpm test:smoke`, P8-PL-11)
│   ├── load/                k6 load-test scripts (P8-BE-08, P8-PL-10): public-reads.js, analytics-events.js,
│   │                        origin-check.js, admin.js and lib/ (settings, catalogue); plain JavaScript run
│   │                        by k6, not a workspace ([backend/performance.md](./backend/performance.md) §6)
│   ├── outside-access/      Checks from the internet's side against any stack (workspace
│   │                        @zappyo/outside-access, P8-BE-03): refused paths, quarantine, security headers,
│   │                        players; `*.outside.test.ts`, run by `pnpm prod:check` or against staging
│   └── fixtures/            Test game builds and malicious archives (workspace @zappyo/test-fixtures):
│                            src/ makes them, generated/ (git-ignored) receives them on demand; the
│                            example-*.zip builds come from the built packages/game-sdk examples;
│                            src/fault-proxy.ts stops and starts a service for the failure drills
│
├── scripts/                 Developer scripts (workspace @zappyo/scripts): setup, storage bootstrap,
│                            commit-message check, the Docker image smoke test, the production-stack
│                            check (prod-check.ts), the release images started with test settings for
│                            the end-to-end suite (release-stack.ts, decision 0034), the backup and restore check (backup-check.ts,
│                            decision 0033), the Cloudflare address refresh (cloudflare-ips.ts),
│                            the demo catalogue seed (seed-demo.ts), the large catalogue seed for
│                            performance work (seed-large.ts, `pnpm db:seed:large`, P8-BE-06), the Lighthouse report
│                            (lighthouse.ts, writes the git-ignored lighthouse-report/), the log scan
│                            (log-scan.ts, `pnpm logs:scan`, rules in src/log-scan/, P8-BE-04), the
│                            website's JavaScript budget (javascript-budget.ts, `pnpm js:budget`) and
│                            client bundle scan (client-bundle-scan.ts, `pnpm web:bundle-scan`, P8-FE-02,
│                            P8-FE-07), and the check of the admin screens kyp/runbooks.md names
│                            (src/runbooks/, P8-BE-13), and the kyp link check (kyp-check-links.ts,
│                            `pnpm kyp:check-links`, decision 0031). Entry files at the top, tested logic in src/;
│                            src/docker/pinned-images.ts and src/repository/ check the digests and the
│                            Dependabot file (decision 0037)
├── kyp/                     Project knowledge — read before coding
├── .github/workflows/       CI/CD pipelines (ci.yml; deploy.yml builds, pushes and deploys the release
│                            images, decision 0032; nightly.yml, the website on Firefox and WebKit,
│                            P8-FE-05, the admin panel's other projects, and the end-to-end and admin suites on the
│                            release images, P8-PL-11, P8-AD-10); .github/actions/ holds the shared steps (setup, services, deploy,
│                            release-stack); .github/dependabot.yml asks for the weekly update pull requests
│                            (decision 0037)
├── docker-compose.yml       Local development services
├── docker-compose.prod.yml  Production and staging stack (one Compose project each)
├── .trivyignore             Image-scan findings accepted, each with its reason
├── .env.example             Every environment variable, with a comment, no real secrets
├── .dockerignore            What never enters a Docker build context (.git, .env files, build output)
├── .gitleaks.toml           Secret-scan config; .gitleaksignore lists checked false positives
├── turbo.json               Turborepo task pipeline
├── pnpm-workspace.yaml      Workspace and version catalog
├── package.json             Root scripts
├── lefthook.yml             Git hooks: format and lint staged files, check commit messages
├── prettier.config.js       Points to the shared Prettier config in packages/config
├── CLAUDE.md                Tells AI assistants to read kyp first
└── README.md                Short project intro that points to kyp
```

## How kyp areas map to code

| kyp folder | Code it describes |
|---|---|
| `kyp/frontend` | `apps/web`, `packages/ui`, `packages/game-sdk`, `packages/game-adapters`, `packages/ad-providers` |
| `kyp/backend` | `apps/api`, `apps/worker`, `packages/database`, `packages/validation`, `packages/storage`, `packages/email-templates` |
| `kyp/adminpanel` | `apps/admin` |
| `kyp` (root) | `infrastructure/`, `tests/e2e`, `tests/fixtures`, `scripts/`, `packages/config`, `packages/utilities`, `packages/upload-client` (used by the admin panel and the website), `packages/monitoring` (used by all four apps; its decision is [BE-0040](./backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)), CI, and every rule shared by all areas |

The detailed inside of each app is described in the area docs:

- [frontend/folder-structure.md](./frontend/folder-structure.md)
- [backend/folder-structure.md](./backend/folder-structure.md)
- [adminpanel/folder-structure.md](./adminpanel/folder-structure.md)

## Package names

Every workspace package is named `@zappyo/<folder-name>`:

`@zappyo/web`, `@zappyo/admin`, `@zappyo/api`, `@zappyo/worker`, `@zappyo/database`, `@zappyo/validation`,
`@zappyo/storage`, `@zappyo/email-templates`, `@zappyo/ui`, `@zappyo/game-sdk`, `@zappyo/game-adapters`,
`@zappyo/ad-providers`, `@zappyo/utilities`, `@zappyo/upload-client`, `@zappyo/monitoring`, `@zappyo/config`.

## Who may import what

Dependencies point one way only. This keeps the system easy to reason about and stops circular imports.

```text
apps/web ─────┐
apps/admin ───┼──► packages/ui ──► packages/config
              ├──► packages/validation
              ├──► packages/utilities
              ├──► packages/upload-client (imports none of our packages; the apps pass their API calls)
apps/web ─────┼──► packages/game-adapters ──► packages/game-sdk (message types only)
              │                           ├─► packages/validation (game enums and rules)
              │                           ├─► packages/ui (the stage's Button)
              │                           └─► packages/ad-providers (in-game ad types, since P5-FE-08)
              └──► packages/ad-providers

apps/api ─────┬──► packages/database
apps/worker ──┼──► packages/storage
              ├──► packages/email-templates ──► packages/validation (the email shapes)
              ├──► packages/validation
              └──► packages/utilities

every app ───────► packages/monitoring (imports none of our packages; only it imports @sentry/*)
```

Rules:

1. **Apps never import from other apps.** If two apps need the same code, move it to a package.
2. **Packages never import from apps.**
3. **Browser apps (`web`, `admin`) never import `database` or `storage`.** They get data only through the API.
4. **`validation`, `utilities`, `upload-client`, `monitoring` and `game-sdk` import nothing from our other packages.** They sit at the bottom
   (`game-sdk` because it is published to game developers, [FE-0015](./frontend/decisions/FE-0015-sdk-messages-on-zod-mini.md)).
5. **Only `packages/storage` imports `@aws-sdk/client-s3`.** Only `packages/database` imports Prisma. Only
   `packages/monitoring` imports `@sentry/*`.
6. A package exposes its public surface through its `src/index.ts`. Other code imports from the package
   name, never from a deep path inside it.
7. A package is compiled with `tsc` into `dist/`; tests, the type checker and scripts read its `src/`
   through the `@zappyo/source` export condition
   ([decision 0017](./decisions/0017-internal-packages-built-with-tsc-read-from-source-in-dev.md)). Copy
   `packages/utilities` when creating a new package.
8. **`@zappyo/test-fixtures` is for tests only.** Apps and packages list it as a `devDependency` and import
   it only from test files.

Rules 1–6 are enforced by ESLint: the shared config in `packages/config/eslint` gives each workspace a kind
(`node-app`, `browser-app`, `package`, `bottom-package`, `storage-package`, `database-package`,
`monitoring-package`, `tooling`),
and `packages/config/eslint/boundaries.test.js` proves the rules work.

## Why there is no `shared-types` package

The original spec lists both `shared-types` and `validation`. We keep only `validation`: every shared type is
inferred from a Zod schema (`z.infer`), so there is one definition instead of two that can drift apart. See
[decisions/0006-zod-schemas-are-the-single-contract.md](./decisions/0006-zod-schemas-are-the-single-contract.md).

## Where does a new file go?

| You are adding… | Put it in… |
|---|---|
| A page of the public site | `apps/web/app/…` |
| A piece of website logic for one feature | `apps/web/features/<feature>/` |
| A React component used by web **and** admin | `packages/ui` |
| A React component used by one app only | That app's `components/` or `features/<feature>/components/` |
| An API endpoint | `apps/api/src/modules/<module>/` |
| A request or response shape | `packages/validation/src/<module>/` |
| A database table | `packages/database/prisma/schema.prisma` + a migration |
| A background job | `apps/worker/src/<job-area>/` |
| Anything that reads or writes files in storage | A function in `packages/storage`, called from the API or worker |
| A helper with no dependencies used by several apps | `packages/utilities` |
| A test for one file | Next to the file: `thing.ts` → `thing.test.ts` |
| A test that crosses apps | `tests/e2e/` |
| A doc, plan or decision | `kyp/` |
