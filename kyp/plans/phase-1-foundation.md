# Phase 1 — Foundation · Platform overview

| | |
|---|---|
| **Status** | Done |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Nothing. This is the first phase |
| **Last updated** | 2026-12-20 |

## Goal

At the end of Phase 1 the repository is a working monorepo: all four apps start with one command, the
database exists with its first tables, an admin can log in with a password (and two-factor once they turn it on), permissions are
enforced, both sites show their layout shell in the Zappyo design, and CI checks every pull request. No
game features yet — this phase is the ground everything else stands on.

## Read first

- [../README.md](../README.md) — the working rule
- [../tech-stack.md](../tech-stack.md), [../folder-structure.md](../folder-structure.md), [../conventions.md](../conventions.md)
- [../architecture.md](../architecture.md), [../api-design.md](../api-design.md), [../security.md](../security.md), [../testing.md](../testing.md)
- [../getting-started.md](../getting-started.md) — this phase makes it real

## Area plans for this phase

| Area | Plan | Builds |
|---|---|---|
| Backend | [backend/plans/phase-1-foundation.md](../backend/plans/phase-1-foundation.md) | API and worker skeleton, config, logging, errors, database, auth, sessions, two-factor, permissions, audit log base, storage package |
| Frontend | [frontend/plans/phase-1-foundation.md](../frontend/plans/phase-1-foundation.md) | Web app skeleton, design tokens from the prototype, shared UI components, layout shell, theme switch, API client |
| Admin panel | [adminpanel/plans/phase-1-foundation.md](../adminpanel/plans/phase-1-foundation.md) | Admin app skeleton, layout shell, login and two-factor, route guards, table and form building blocks, admin users and roles |

## In scope / Out of scope

- **In:** repository tooling, shared configuration, local Docker services, CI, the first end-to-end test, and
  everything in the three area plans above.
- **Out:** games, uploads and game hosting (Phase 2); public pages beyond the layout shell (Phase 3);
  production server setup (Phase 8).

## Order of work

```text
1. Platform: PL-01 → PL-06        (decisions, monorepo, config, Docker services, env)
2. Backend foundation              (API skeleton → database → auth → permissions)
   Frontend foundation, in parallel (tokens → packages/ui → web shell)
3. Admin panel foundation          (needs backend auth and packages/ui)
4. Platform: PL-07 → PL-11        (Dockerfiles, CI, setup script, first e2e test, phase review)
```

## Steps

### Decisions before any code

- [x] **P1-PL-01 — Confirm open decisions**
  - **Do:** The owner accepted every `Proposed` decision on 2026-12-04 and chose Nginx
    ([decision 0014](../decisions/0014-nginx-as-the-reverse-proxy.md)), so that part is settled. Still to
    do when Phase 1 starts: confirm no new `Proposed` record has appeared, check whether Prisma 8 is stable,
    and record the pinned versions in [../tech-stack.md](../tech-stack.md).
  - **Where:** `kyp/decisions/`, `kyp/tech-stack.md`.
  - **Depends on:** none.
  - **Done when:** every decision Phase 1 relies on is `Accepted`, and the "Versions actually installed"
    table has the planned versions.
  - **Tests:** none (documentation step). A reviewer checks that no Phase 1 step depends on a `Proposed` record.

### Monorepo and tooling

- [x] **P1-PL-02 — Create the monorepo skeleton**
  - **Do:** Add the root `package.json` (scripts: `dev`, `build`, `lint`, `typecheck`, `format`, `test`,
    `test:integration`, `test:e2e`, `check`, `setup`, `db:*`), `pnpm-workspace.yaml` with a version catalog
    for shared libraries, `turbo.json` with the task pipeline, `.gitignore`, `.editorconfig`, `.nvmrc`
    (Node 24) and an `engines` field. Enable Corepack for pnpm.
  - **Where:** repository root.
  - **Depends on:** P1-PL-01.
  - **Done when:** `pnpm install` succeeds on a clean clone and `pnpm build` runs (with nothing to build yet)
    without error.
  - **Tests:** CI job runs `pnpm install --frozen-lockfile` successfully.

- [x] **P1-PL-03 — Shared configuration package**
  - **Do:** Create `packages/config` with base `tsconfig` files (strict settings from
    [../conventions.md](../conventions.md)), a shared ESLint flat config including the import-boundary
    rules from [../folder-structure.md](../folder-structure.md), a Prettier config, and a shared Vitest
    base config.
  - **Where:** `packages/config`.
  - **Depends on:** P1-PL-02.
  - **Done when:** another package can extend the configs with one line each.
  - **Tests:** a lint fixture proves the boundary rules: an app importing from another app fails lint; a
    browser app importing `@zappyo/database` fails lint.

- [x] **P1-PL-04 — Utilities package (proves the toolchain)**
  - **Do:** Create `packages/utilities` with the first real helpers needed in Phase 1 (slug creation, safe
    date formatting, a typed `assertNever`). Wire build, lint, type-check and unit tests through Turborepo.
  - **Where:** `packages/utilities`.
  - **Depends on:** P1-PL-03.
  - **Done when:** `pnpm check` runs lint, type-check and tests for the package and Turborepo caches the result.
  - **Tests:** unit tests for each helper, including edge cases (empty input, non-Latin characters, very
    long strings for slugs).

- [x] **P1-PL-05 — Commit hooks**
  - **Do:** Add a pre-commit hook that formats and lints staged files, and a commit-message check for the
    Conventional Commits format in [../conventions.md](../conventions.md).
  - **Where:** repository root.
  - **Depends on:** P1-PL-03.
  - **Done when:** a badly formatted file is fixed on commit and a commit message without a type is refused.
  - **Tests:** manual check, recorded in the pull request. Unit tests for the commit-message check
    (`scripts/src/commit-message.test.ts`).
  - **Result (2026-12-05):** a staged file `export const probe = {a:1,b:"two"}` was rewritten by the
    pre-commit hook to `export const probe = { a: 1, b: 'two' };`, and the message `add probe` was refused
    by the commit-msg hook; no commit was created.

### Local services

- [x] **P1-PL-06 — Docker Compose for development and `.env.example`**
  - **Do:** Write `docker-compose.yml` with PostgreSQL, Redis (or Valkey) and Garage, each with a health
    check and a named volume. Add a Garage bootstrap script that creates the three buckets
    (`zappyo-quarantine`, `zappyo-games`, `zappyo-media`) and an access key. Write `.env.example` with every
    variable Phase 1 needs, each with a comment.
  - **Where:** `docker-compose.yml`, `infrastructure/garage/` (config), `infrastructure/postgres/init/`,
    `scripts/src/garage/` (bootstrap, run with `pnpm storage:bootstrap`), `.env.example`.
  - **Depends on:** P1-PL-02.
  - **Done when:** `docker compose up -d` brings all services to healthy, and the bootstrap script is safe
    to run twice.
  - **Tests:** an integration smoke test connects to PostgreSQL, Redis and Garage and performs one
    read/write on each.

### Build, CI and setup

- [x] **P1-PL-07 — Dockerfiles for the four apps**
  - **Do:** Multi-stage Dockerfiles for web, admin, API and worker: install with the lockfile, build, copy
    only runtime output, run as a non-root user, include a health check.
  - **Where:** `infrastructure/docker/`.
  - **Depends on:** the app skeleton steps in all three area plans.
  - **Done when:** each image builds and its container starts and answers its health check.
  - **Tests:** CI builds all four images; a smoke script starts them against the Compose services and calls
    `/health/ready`.
  - **Built (2026-12-05):** `infrastructure/docker/{web,admin,api,worker}.Dockerfile` on `node:24-alpine`:
    a build stage installs only the app and the packages it uses (`--frozen-lockfile`, install scripts off
    because the Git hooks need a Git clone; argon2 and Prisma rebuilt), builds with Turborepo, and a runtime
    stage copies only the output and runs as `node` (uid 1000) with a Docker `HEALTHCHECK`. API and worker
    use `pnpm deploy --prod`; web and admin use Next.js standalone output (`output: 'standalone'`). A
    `.dockerignore` keeps `.git`, `.env` files, `node_modules` and build output out of the context. Behind a
    network that re-signs TLS, the certificate is passed as a build secret (`--secret id=extra_ca,…`), used
    for downloads only. `pnpm docker:smoke` (`scripts/docker-smoke.ts`, logic tested in
    `scripts/src/docker/`) builds the four images, starts them on the Compose network with the local `.env`,
    waits for Docker's health status, calls each readiness path from inside the container and checks the
    user is not root. **Plan changes:** the worker got a small status server (`/health/live`,
    `/health/ready` on `WORKER_STATUS_PORT`, default 4002, bound to `127.0.0.1` outside Docker) so Docker
    can check it; web and admin answer at `/internal/health`, which is what their images check. Next.js
    headers are fixed at build time, so the admin panel's `Strict-Transport-Security` moved to `proxy.ts`
    (per request, from `ADMIN_ORIGIN`) and one image serves every environment. Turborepo passes
    `NODE_EXTRA_CA_CERTS` and the proxy variables through (`globalPassThroughEnv`). The CI build of the
    images comes with P1-PL-08.

- [x] **P1-PL-08 — CI pipeline**
  - **Do:** A GitHub Actions workflow for pull requests: install, lint, type-check, unit tests, integration
    tests (with PostgreSQL, Redis and Garage as services), build, dependency audit and secret scan. Use
    Turborepo caching.
  - **Where:** `.github/workflows/`.
  - **Depends on:** P1-PL-04, P1-PL-06.
  - **Done when:** a pull request shows all checks, and a failing test blocks the merge.
  - **Tests:** open a test pull request with a deliberate lint error and confirm CI fails; fix it and
    confirm CI passes.
  - **Built (2026-12-05):** `.github/workflows/ci.yml` runs on every pull request, every push to `main` and
    on demand, with the shared steps `.github/actions/setup` (Node from `.nvmrc`, pnpm through Corepack,
    the pnpm store cache, `pnpm install --frozen-lockfile`, `.env` from `.env.example`) and
    `.github/actions/services` (`docker compose up -d --wait`, then `pnpm run setup`). Jobs, in parallel:
    checks (`pnpm format:check`, then lint, type-check, unit tests and build through Turborepo with its
    cache kept by `actions/cache`); integration (setup again, `pnpm test:integration`, `pnpm
    test:coverage`); browser tests (admin panel and website on Chromium; the end-to-end scenarios on
    every browser and phone; on `main` only, the admin panel on Firefox and WebKit); Docker images
    (`pnpm docker:smoke`); and security (`pnpm audit --audit-level=high` and gitleaks over the whole
    history). Choices in [decision 0020](../decisions/0020-ci-with-github-actions-gitleaks-and-pnpm-audit.md).
    The audit found a high advisory in `effect` (pinned by Prisma 7.10.1), fixed with an `overrides`
    entry; gitleaks' three findings were test values, listed in `.gitleaksignore`. **Plan change:** the
    lint test ran on a branch through "Run workflow" instead of a test pull request (opening one is the
    owner's call): a deliberate `eqeqeq` error failed the checks job, and the fix passed it. Every job
    passes on `main`. Making a red check block the merge is a repository setting only the owner can
    turn on (Blocked items below). Running the admin panel on Firefox and WebKit found browser
    differences in the tests (P1-PL-11), all fixed.

- [x] **P1-PL-09 — One-command setup**
  - **Do:** Implement `pnpm setup`: wait for services, create buckets, run migrations, run the seed. Make it
    safe to run again.
  - **Where:** `scripts/`.
  - **Depends on:** P1-PL-06 and the backend database and seed steps.
  - **Done when:** a clean clone reaches a working login page by following
    [../getting-started.md](../getting-started.md) exactly.
  - **Tests:** CI runs the setup script from scratch as part of the integration job.
  - **Built (2026-12-05):** `scripts/setup.ts` (`pnpm run setup`) stops with a clear message when `.env` is
    missing, waits for PostgreSQL and Valkey (`scripts/src/setup/wait-for.ts`, up to 60 seconds each), then
    runs the steps in `scripts/src/setup/steps.ts`: `db:generate` (new root command), `storage:bootstrap`
    (which waits for Garage), `db:deploy` and `db:seed`, and stops at the first that fails. Unit tests check
    the waiting and that every step is a real root script in a safe order. **Plan change:** the Prisma client
    is generated by setup too, because a fresh clone has none and the seed needs it. Verified: a run after
    `docker compose down -v` with no generated client set everything up; a second run changed nothing. CI's
    shared services step runs `pnpm run setup` for every job that needs the services, and the integration
    job runs it a second time.

- [x] **P1-PL-10 — End-to-end test setup and scenario 1**
  - **Do:** Set up Playwright in `tests/e2e` with desktop and mobile projects, a helper that starts the
    system, and test-data helpers (create an admin with a known TOTP secret). Write scenario 1: an admin
    logs in with password and two-factor and reaches the dashboard shell; a wrong code is refused; a user
    without permission cannot open a guarded screen.
  - **Where:** `tests/e2e/`.
  - **Depends on:** backend auth steps, admin panel login steps.
  - **Done when:** the scenario passes locally and in CI on Chromium, Firefox and WebKit.
  - **Tests:** end-to-end scenario 1 from [../testing.md](../testing.md).
  - **Built (2026-12-05):** the package `@zappyo/e2e` in `tests/e2e/` with Desktop Chromium, Firefox and
    WebKit, Phone Chromium (Pixel 7) and Phone WebKit (iPhone 15). Its config starts the API and a
    production build of the admin panel on the test ports (4101, 3101). Test admins come from the admin
    panel's own helpers, re-exported in `tests/e2e/fixtures/` through the `@admin-tests/*` path, so there
    is one way to make one. Scenario 1 (`scenarios/01-admin-logs-in.spec.ts`): password and two-factor
    with a wrong password and a wrong code refused first; password only when two-factor is off; a
    Content Manager sent to `/no-access` from Admin users, and the API answering `403 FORBIDDEN` to the
    same session. 15 tests pass on all five projects, in CI and locally. The website joins the
    config with the first scenario that needs it. The same step added `pnpm test:coverage` and the
    coverage floors ([../testing.md](../testing.md) section 10).

- [x] **P1-PL-11 — Phase review and kyp update**
  - **Do:** Verify every command in [../getting-started.md](../getting-started.md) and replace its status
    notice with the verification date. Update the "Current state" line in [../README.md](../README.md), the
    roadmap in [README.md](./README.md), and [../folder-structure.md](../folder-structure.md) if reality
    differs. Review the Phase 2 plans against what was built.
  - **Where:** `kyp/`.
  - **Depends on:** every other Phase 1 step in all four plans.
  - **Done when:** `kyp` matches the code, and Phase 2 plans carry a "reviewed" line in their change logs.
  - **Tests:** a second person (or a fresh session) follows `getting-started.md` on a clean machine
    without help.
  - **Built (2026-12-05):** a fresh clone followed `getting-started.md` exactly and reached the admin
    sign-in page, with the API, website and worker reporting ready; every command in the file was run,
    and its notice now gives that date. The "Current state" lines, the roadmap, the area READMEs and the
    status notices that still said "nothing built" were brought up to date, as was
    [../folder-structure.md](../folder-structure.md). The four Phase 2 plans were reviewed against the
    code and each has a "Reviewed" line; P2-PL-03 now also extends setup, the worker's ready check and
    the image smoke test for ClamAV. The website shell was compared with the prototype side by side.
    **Found and fixed:** the admin panel's own tests had never run on Firefox and WebKit, which
    [../adminpanel/testing.md](../adminpanel/testing.md) asks for on `main`. A CI job now runs them, and
    20 failures were fixed, all in the tests. Firefox: Playwright's Firefox 159 crashes the page when
    axe reads `ariaLabelledByElements`, so `tests/support/axe.ts` removes those properties on Firefox
    before each scan and axe reads the attributes; every rule still runs. WebKit: text typed before
    React hydrated was lost, so the tests wait with `waitForHydration()`, and a search waits for its
    results (`searchAdminUsers()`). Framing check: it now asserts what every browser shares (the panel's
    assets never load in the frame), and proved it fails with the headers removed. Sticky header: it
    now scrolls as far as the header is from the top. The suite passes on all three browsers, 282 tests, locally and in CI.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Utilities; lint boundary fixtures; everything listed in the area plans | Vitest |
| Integration | Service connectivity; setup script; backend auth and database tests from the backend plan | Vitest + real PostgreSQL/Redis/Garage |
| End-to-end | Scenario 1 — admin login with two-factor; permission guard | Playwright |
| Manual checks | Clean-clone setup following `getting-started.md`; commit hooks | — |

## Exit criteria — Phase 1 is done when

- [x] All steps in this plan and the three area plans are ticked.
- [x] `pnpm dev` starts web, admin, API and worker from a clean clone after `pnpm run setup` (2026-12-05).
- [x] An admin can log in with password and two-factor; a route without the right permission is refused by the API (scenario 1).
- [x] The public site and the admin panel show their layout shells using the Zappyo design tokens, in dark and light themes.
- [x] CI runs lint, type-check, unit, integration and build on every pull request, and end-to-end scenario 1 passes.
- [x] `getting-started.md` is verified; the roadmap and "Current state" are updated.

## Docs to update when this plan is finished

- [../getting-started.md](../getting-started.md), [../tech-stack.md](../tech-stack.md) (installed versions),
  [../folder-structure.md](../folder-structure.md), [../deployment.md](../deployment.md) (proxy choice),
  [../README.md](../README.md), [README.md](./README.md).

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| None | The branch rule on `main` was the last item: the owner set it on 2026-12-20 (see the change log). | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: all proposed decisions accepted, Nginx chosen (0014). No step ticked; development has not started. |
| 2026-12-05 | Development started. P1-PL-01 to P1-PL-06 done: no `Proposed` decisions remain; Prisma 8 is still a release candidate, so Prisma 7.10.1 is chosen; versions recorded in tech-stack.md. Monorepo skeleton, `packages/config` (tsconfig, ESLint with boundary rules and tests, Prettier, Vitest base), `packages/utilities` (slug, date, `assertNever`), Lefthook hooks, Docker Compose (PostgreSQL 18, Valkey 9.2, Garage v2.6.0) with an idempotent Garage bootstrap and a services smoke test. New decisions [0017](../decisions/0017-internal-packages-built-with-tsc-read-from-source-in-dev.md) and [0018](../decisions/0018-lefthook-and-tsx-for-developer-tooling.md). Valkey and Garage bind to IPv4 because many Docker installs have no IPv6. App-specific variables are added to `.env.example` by the step that first reads them. |
| 2026-12-05 | P1-PL-11 done, and **Phase 1 is done**. `getting-started.md` verified from a fresh clone; status lines, roadmap and notices updated; Phase 2 plans reviewed. The admin panel's tests now run on Firefox and WebKit on `main`; the 20 failures that showed were test problems (a Firefox crash in axe, typing before hydration in WebKit, a Chromium-only framing check, a scroll distance), all fixed. Merge blocking waits for the owner's branch rule. |
| 2026-12-05 | P1-PL-10 done: `tests/e2e` (`@zappyo/e2e`) with five browser and phone projects, the system started by the config, the admin panel's test-admin helpers reused, and scenario 1; 15 tests pass in CI on every project. Coverage floors added (`pnpm test:coverage`). |
| 2026-12-05 | P1-PL-08 done: GitHub Actions CI with checks, integration and coverage, browser tests, image smoke test, dependency audit and secret scan ([0020](../decisions/0020-ci-with-github-actions-gitleaks-and-pnpm-audit.md)). Lint failure proved on a branch run. Merge blocking is the owner's setting (Blocked items). |
| 2026-12-05 | P1-PL-09 done: `pnpm run setup` (wait for the services, Prisma client, storage, migrations, seed), safe to run again, used by CI. New root command `pnpm db:generate`. |
| 2026-12-05 | P1-PL-07 done: multi-stage Dockerfiles for web, admin, API and worker (non-root, health checks), `.dockerignore`, the worker status server and `pnpm docker:smoke`. Admin HSTS moved from `next.config.ts` to `proxy.ts` so the image is the same in every environment. |
| 2026-12-05 | Owner change: admin two-factor is optional and off by default, turned on from My account ([0019](../decisions/0019-optional-admin-two-factor.md)); backend P1-BE-24 and admin panel P1-AD-22. |
| 2026-12-20 | The owner set the branch rule on `main` (ruleset `main: CI must pass`: the nine required checks of [../owner-launch-steps.md](../owner-launch-steps.md) section 1.1; repository admins may bypass it for direct commits). A pull request with a red check can no longer be merged, so P1-PL-08's last Blocked item is gone. |
