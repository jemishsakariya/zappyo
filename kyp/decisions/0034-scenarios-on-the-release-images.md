# 0034 — The end-to-end scenarios on the release images, and a read-only smoke set for staging

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Phase** | 8 (P8-PL-11) |
| **Related** | [0031](./0031-phase-8-production-rules.md) section 3, [0032](./0032-deploy-and-rollback-on-one-server.md), [0022](./0022-third-party-game-test-runs-only-in-ci.md), [testing.md](../testing.md) sections 6 and 8, [deployment.md](../deployment.md) |

## Context

Decision 0031 settled that all 23 scenarios run in CI against the release images in the production Compose
stack with test settings, and that staging gets a read-only smoke set. The scenarios as written start their
own servers from source (`webServer` in `tests/e2e/playwright.config.ts`) and reach behind the site: they
read and write PostgreSQL and Valkey, read Garage and Mailpit, call the website's `/internal/revalidate`
and the API directly, run the worker's jobs, and send every game-host request to a proxy they start
themselves. The production stack has none of those doors: the data stores sit on an internal network, the
proxy refuses `/internal/` and `/health/` and speaks HTTPS only, and the API refuses `BOT_CHECK_MODE=test`
and `ANALYTICS_TEST_TRAFFIC` when `NODE_ENV` is production. The production stack check
(`pnpm prod:check`, P8-PL-04) already starts `docker-compose.prod.yml` on one machine with a test
certificate authority and random secrets.

## Decision

1. **The production file is not changed.** The test settings live in their own Compose file,
   `infrastructure/production/check/compose.e2e.yml`, added on top by `pnpm release-stack`
   (`scripts/release-stack.ts`, settings in `scripts/src/release-stack/plan.ts`). Nothing on a server names
   it: `deploy.sh` uses `docker-compose.prod.yml` alone (a unit test checks both files).
2. **The API refusal stays.** The test switches are turned on only together with `NODE_ENV=test` for the API
   (`BOT_CHECK_MODE=test`, `ANALYTICS_TEST_TRAFFIC=allow`), so `NODE_ENV=production` still refuses them. The
   worker runs with `NODE_ENV=test` too, because the queue names carry the environment
   (`zappyo:test:bull`) and both sides of every queue must agree. The website keeps `NODE_ENV=production`
   and gets the three test settings it reads at run time (indexing on, automated browsers counted, trusted
   domains read every second). Everything else is the release image as a server runs it.
3. **The stack's own names and HTTPS.** The stack serves `zappyo.localhost` on 127.0.0.1:443 and 80, so the
   origins the apps are configured with (`https://admin.zappyo.localhost`, no port) are the ones browsers
   use. Browsers send every `*.localhost` name to this machine themselves; the CI job adds the fixed hosts to
   `/etc/hosts` for the test runner. Game hosts keep going through the tests' own routing
   (`routeGameHostsToProxy`), now to the stack's production proxy over HTTPS with the game host's name.
4. **TLS is checked, never switched off.** The run makes its own test authority (as `pnpm prod:check` does)
   and each client is made to trust it: Chromium through the user's NSS database (`certutil`), WebKit through
   the system's store (`update-ca-certificates`), Firefox through the policy file Playwright's Firefox reads
   (`PLAYWRIGHT_FIREFOX_POLICIES_JSON`, `Certificates.Install`), and the test runner through
   `NODE_EXTRA_CA_CERTS`. All four were tried with a test authority before this was written; without it each
   refuses the certificate. `ignoreHTTPSErrors` is not used: it would also accept any certificate from the
   third-party site scenario 15 plays.
5. **The tests' doors, on 127.0.0.1 only.** `compose.e2e.yml` publishes the API and the website directly
   (the sign-in helper, the internal routes), and PostgreSQL, Valkey, Garage's S3 port and Mailpit through a
   network of their own (`e2e-access`), because `data` has no route out. The analytics scenarios run the
   worker's jobs inside the stack's worker container (`docker exec … node dist/run-job.js`).
6. **One switch in the tests.** With `E2E_EXTERNAL_SERVERS=true` the Playwright config starts nothing; the
   addresses come from `E2E_ADMIN_ORIGIN`, `E2E_WEB_ORIGIN`, `E2E_API_URL`, `E2E_WEB_INTERNAL_URL`,
   `E2E_GAME_HOST_ADDRESS` and `E2E_WORKER_CONTAINER`, and the fixtures' usual variables (`DATABASE_URL`,
   `GAME_DOMAIN`, …) point at the stack. `pnpm release-stack up` writes them all to its `test.env` and, in
   CI, to `$GITHUB_ENV`. Without the switch every default is what it was.
7. **Nightly, not on pull requests.** The run builds the five images and runs every end-to-end suite on
   every browser and phone project in one job (`nightly.yml`, "scenarios on the release images"); pull
   requests keep running the same suites against servers started from source.
8. **The smoke set reads only.** `tests/e2e/smoke.config.ts` (`pnpm test:smoke`, `SMOKE_BASE_URL`) checks
   the API through the proxy (and that the internal routes are refused), the sitemap and robots.txt, the
   homepage, a category, search and a game page whose player loads, finding the pages from the sitemap. It
   signs in nowhere, sends no form and changes no setting; the website sends no analytics from an
   automated browser. The staging deploy runs it after the outside checks.

## Options considered

| Option | Good | Bad |
|---|---|---|
| Test settings in their own Compose file, `NODE_ENV=test` for the API and worker (chosen) | Production file and refusals untouched; same images | The API and worker run one setting away from production |
| A new switch that lets production mode accept the test settings | `NODE_ENV=production` everywhere | A way to turn the bot check off in production, which is what the refusal exists to prevent |
| Run the scenarios on staging | The real server | Staging would need test switches and open data stores; it would fill with test data |
| `ignoreHTTPSErrors` in the browsers | One line | TLS unchecked for every site the tests open, the third-party game's included |

## Consequences

- The release images, the production proxy, its HTTPS and its refused paths, and the read-only containers
  are exercised by every suite every night, not only by the outside checks.
- What differs from a server is written in one file and tested: `NODE_ENV=test` in the API and the worker,
  the three website settings, Mailpit, and the doors on 127.0.0.1.
- A test that assumes the local addresses (`http`, `games.localhost:8080`) fails in the nightly run; the
  fixtures' helpers (`gameHostUrl`, `previewHostname`, `publishedFileUrl`, `WEB_TEST_ORIGIN`) give the
  right one in both runs.
- The nightly job needs `sudo` on the runner for the trust step, which GitHub's runners give.

## When to revisit

When the scenarios could run with `NODE_ENV=production` (for example if the bot check gains a test key pair
that Cloudflare itself answers), or when staging gets a database that can be reset, so a fuller set could
run there.
