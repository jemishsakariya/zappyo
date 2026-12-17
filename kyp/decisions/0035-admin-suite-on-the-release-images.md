# 0035 — The admin panel's browser suite on the release images

| | |
|---|---|
| **Status** | Accepted; point 1 replaced by [0036](./0036-release-stack-gallery-and-signed-downloads.md) |
| **Date** | 2026-12-17 |
| **Phase** | 8 (P8-AD-10) |
| **Related** | [0031](./0031-phase-8-production-rules.md) section 3, [0034](./0034-scenarios-on-the-release-images.md), [adminpanel/testing.md](../adminpanel/testing.md) section 8, [testing.md](../testing.md) sections 6 and 8 |

## Context

P8-AD-10 asks for the admin panel's whole browser suite (`apps/admin/tests`: the spec scenarios it drives,
the role matrix, accessibility, the security checks) to run against the production-like stack on desktop,
tablet and phone browsers. Decision 0031 section 3 settled that this means the release images in the
production Compose stack with test settings, and decision 0034 built that stack for the end-to-end suites
(`pnpm release-stack`, `infrastructure/production/check/compose.e2e.yml`). Decision 0034 point 2 keeps every
image but the API and the worker exactly as a server runs it.

The admin suite reaches behind the panel the same way the end-to-end suites do (the database, Valkey,
Garage, Mailpit, the API directly), so it can use the same stack and the same variables. One thing it needs
that the end-to-end suites do not: twelve of its test files try shared components on the building-blocks
gallery (`/internal/gallery`), which answers only with `ADMIN_ENABLE_GALLERY=true`. The release image reads
that setting at run time; `docker-compose.prod.yml` sets it to `false`.

## Decision

1. **The same stack, one more test setting.** `compose.e2e.yml` also gives the admin container
   `ADMIN_ENABLE_GALLERY: 'true'`. This adds to decision 0034 point 2: in the release stack the admin panel
   runs its release image with the gallery open. `docker-compose.prod.yml` keeps `false`, and nothing on a
   server names `compose.e2e.yml`.
2. **One switch in the admin config.** `apps/admin/playwright.config.ts` reads `E2E_EXTERNAL_SERVERS=true` as
   `tests/e2e/playwright.config.ts` does: it starts no server, and `E2E_ADMIN_ORIGIN`, `E2E_API_URL` and the
   usual variables (`DATABASE_URL`, `REDIS_URL`, `GAME_DOMAIN`, …) written by `pnpm release-stack up` say
   where things are. `E2E_GLOBAL_TIMEOUT_MINUTES` sets a time limit for the whole run. A test that needs the
   game hosts' addresses reads them through `tests/support/game-hosts.ts` (`GAME_DOMAIN`,
   `GAME_DOMAIN_PROTOCOL`), never `games.localhost:8080` written in.
3. **Nightly, one job per browser engine.** `nightly.yml` gets "Browser tests (admin on the release images,
   …)": Chromium (desktop, tablet, phone), Firefox (desktop) and WebKit (desktop, tablet, phone), each
   building and starting its own stack. The setup both release-stack jobs share is one composite action,
   `.github/actions/release-stack`. Started by hand, the workflow can run one group of jobs (`suite`).

## Options considered

| Option | Good | Bad |
|---|---|---|
| Open the gallery in the release stack (chosen) | Every admin test runs unchanged on the release image | One more setting differs from a server, in the test-only file |
| Skip the gallery tests on the release stack | No new setting | Twelve files of component checks (forms, tables, rich text, uploads) never run on the release image |
| One job for every admin project | One image build | The three engines and six projects would not finish within the job's time |

## Consequences

- Every admin test runs every night on the release images behind the production proxy with HTTPS, on six
  projects, as well as on servers started from source on pull requests and pushes to `main`.
- What differs from a server is still written in one test-only file: now also the admin's gallery switch.
- Each engine builds the five images again (about 15 minutes per job).

## When to revisit

When the gallery's component checks move to component tests that need no running panel, so the release
stack can keep the admin image exactly as a server runs it.
