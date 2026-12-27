# Phase 8 — Production Hardening · Platform overview

| | |
|---|---|
| **Status** | In progress |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phases 1–7 done (blocked ad items excepted) |
| **Last updated** | 2026-12-19 |

## Goal

At the end of Phase 8 Zappyo is live and safe to operate: a production server and a staging copy exist,
deploys are automated and reversible, backups are running and a restore has been tested, monitoring and
alerts are on, a security review and a load test are done, all 23 end-to-end scenarios pass on the release
images and a read-only smoke set passes on staging (decision 0031 section 3), and the launch checklist is
complete.

## Read first

- [../deployment.md](../deployment.md) — all of it; this phase makes it real
- [../security.md](../security.md) — all of it; this phase reviews against it
- [../testing.md](../testing.md)
- [../frontend/performance.md](../frontend/performance.md)
- [../decisions/0010-single-server-docker-compose-at-launch.md](../decisions/0010-single-server-docker-compose-at-launch.md),
  [../decisions/0011-monitoring-and-ad-reports-come-later.md](../decisions/0011-monitoring-and-ad-reports-come-later.md)

## Area plans for this phase

| Area | Plan | Builds |
|---|---|---|
| Backend | [backend/plans/phase-8-production-hardening.md](../backend/plans/phase-8-production-hardening.md) | Security review fixes, query and index tuning, job resilience, graceful shutdown checks, runbooks |
| Frontend | [frontend/plans/phase-8-production-hardening.md](../frontend/plans/phase-8-production-hardening.md) | Performance pass, accessibility review, cross-browser and real-device testing, error monitoring |
| Admin panel | [adminpanel/plans/phase-8-production-hardening.md](../adminpanel/plans/phase-8-production-hardening.md) | Permission audit per role, accessibility, cross-browser, security review |

## In scope / Out of scope

- **In:** production and staging infrastructure, CI/CD deployment, backups and restore, monitoring, security
  review, load test, launch.
- **Out:** scaling beyond one server (documented path only, in
  [../architecture.md](../architecture.md#11-growing-later)); new features.

## Order of work

```text
1. Platform: PL-01 → PL-02     (phase review, owner inputs)
2. Platform: PL-03 → PL-07     (server, production stack, Cloudflare, deploy pipeline, backups)
   Area hardening plans, in parallel
3. Platform: PL-08 → PL-11     (monitoring, security review, load test, full e2e on staging)
4. Platform: PL-12 → PL-13     (disaster-recovery rehearsal, launch)
```

## Checked against the code (P7-PL-04, 2026-12-17)

The Phase 7 phase review read the four Phase 8 plans against the code after Phases 1–7. Each step has a
"Checked against the code" line. What already exists, so Phase 8 builds on it and does not build it again:

- **Images:** four multi-stage Dockerfiles (`infrastructure/docker/*.Dockerfile`). Each runs as `node` and
  has a Docker `HEALTHCHECK`. `pnpm docker:smoke` (`scripts/docker-smoke.ts`, CI job "Docker images")
  builds them, waits until each is healthy and checks none runs as root. Not done: read-only file systems,
  image scanning, and the Prisma CLI trimmed out of the API and worker images
  ([../deployment.md](../deployment.md) section 3).
- **Compose:** only the local `docker-compose.yml` (PostgreSQL 18, Valkey, Garage, ClamAV, Mailpit, the
  proxy). Every port is bound to `127.0.0.1`; Valkey has no password. The four apps are not in Compose.
  There is no `docker-compose.prod.yml`.
- **Proxy:** `infrastructure/proxy/` serves game hosts, preview hosts and media: the header table, the path
  rules, the API's game-origin and preview checks, and `404` for `/internal/*`. Its integration tests are
  `test/proxy.integration.test.ts` and `test/game-headers.integration.test.ts`. It does not route the
  website, the admin panel, the API or an upload host, and it has no TLS.
- **Health checks:** the API's `GET /health/live` and `/health/ready` (`apps/api/src/modules/health/`), the
  worker's status server (`apps/worker/src/common/status-server.ts`), and `GET /internal/health` on the
  website and the admin panel.
- **Graceful shutdown:** the API and the worker stop cleanly on `SIGTERM` (`apps/api/src/main.ts`,
  `apps/worker/src/main.ts`, `WORKER_SHUTDOWN_TIMEOUT_MS`).
- **Production checks at start:** in production the API refuses `http` origins, a missing
  `API_WEBSITE_SECRET`, `BOT_CHECK_MODE=test` and `ANALYTICS_TEST_TRAFFIC`, and serves no Swagger UI
  (`apps/api/src/config/config.ts`).
- **Security headers:** the website's CSP is built per request with a nonce (`apps/web/lib/security-headers.ts`,
  `apps/web/proxy.ts`) but is still **report-only** (`CONTENT_SECURITY_POLICY_REPORT_ONLY = true`) and has
  no `report-uri` or `report-to`, so no violation report is collected anywhere. The admin panel's CSP is
  enforced (`apps/admin/lib/security-headers.ts`). Both are tested (`apps/web/tests/security-headers.spec.ts`,
  `apps/admin/tests/security-headers.spec.ts`).
- **Abuse limits:** rate-limit buckets in Redis (`apps/api/src/common/rate-limit/buckets.ts`) and Cloudflare
  Turnstile on the public forms ([decision 0029](../decisions/0029-cloudflare-turnstile-for-public-forms.md)),
  in test mode until the production keys come.
- **Logs:** Pino JSON lines with the request id and redacted keys (`apps/api/src/common/logger/logger.ts`).
  No error tracking, no metrics, no alerts.
- **Operations screens (Phase 7):** queues, jobs and failed builds (`GET /v1/admin/system/queues`, `/jobs`,
  `/failed-builds`); a daily storage usage snapshot (`measure-storage-usage`,
  `GET /v1/admin/system/storage-usage`); an append-only audit log (`forbid_update()` trigger, migration
  `20261217120000_make_audit_logs_append_only`); retention jobs for analytics events, inbox items,
  submission files, the bin, and sessions and tokens; and `run-job` to run a repeatable job once by hand
  ([BE-0034](../backend/decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md)).
- **CI** (`.github/workflows/ci.yml`): format, lint, type-check, unit tests and build; integration tests
  and coverage floors after `pnpm run setup`, which applies every migration to an empty database; browser
  tests (the admin panel and the website on Chromium, the scenarios on all five projects, the admin panel on
  Firefox and WebKit on `main` only); Lighthouse on three pages with layout shift as the only gate; the
  image smoke test; `pnpm audit --audit-level=high` and a gitleaks scan of the whole history. No nightly
  run, no deploy job, no image registry.
- **End-to-end:** all 23 scenarios exist: 22 in `tests/e2e/scenarios/` and scenario 3 (a real Unity ZIP) in
  `tests/e2e/real-builds/`. They start their own servers (`webServer` in each `playwright.config.ts`), read
  the database directly and the emails from Mailpit, and set `BOT_CHECK_MODE=test` and
  `ANALYTICS_TEST_TRAFFIC=allow`, which production refuses.
- **Not there at all:** a server setup script, `infrastructure/backup/`, `tests/load/`, Sentry or any other
  monitoring tool, a deploy workflow, and the Cloudflare purge call (`disable-game-origin` logs "no CDN is
  configured").

The `Blocked` items in earlier plans that P8-PL-01 sorts into "launches" or "launches without it": the
branch rule on `main` (Phase 1); a Construct build and a Unity build with the decompression fallback
(Phase 2); the manual Rich Results check of P4-FE-03 (Phase 4); real ads, the consent tool and ad reports
(Phases 5 and 7); real email through Gmail (Phase 6); the consent rule per region, which waits for the legal
review (P7-BE-03); and the legal review of the policy pages.

## Open questions for the owner (P8-PL-01)

Answered on 2026-12-19: see [../decisions/0038-owner-launch-answers.md](../decisions/0038-owner-launch-answers.md).
The game-host certificate in question 3 was settled the same day by moving every host one label under
`zappyo.games`, on the free certificate ([../decisions/0039-game-hosts-one-label-under-zappyo-games.md](../decisions/0039-game-hosts-one-label-under-zappyo-games.md)).

1. **Hosting** ([../README.md](../README.md) open question 7): the provider and server size, and whether
   staging is a second, smaller server or a separate Compose project ([../deployment.md](../deployment.md)
   section 2).
2. **The domain:** is `zappyo.games` registered, and who controls its DNS? It has to move to Cloudflare.
3. **Cloudflare:** the account and plan. The edge certificate for `*.play.zappyo.games` needs a paid
   Advanced Certificate Manager or an equivalent ([../deployment.md](../deployment.md) section 5). Should
   the admin host be behind Cloudflare Access?
4. **Backups:** where the off-server copy lives, and confirm the retention ([../deployment.md](../deployment.md)
   section 11: 30 daily and 12 monthly database dumps; the games copy plus 30 days of deleted files) and
   the recovery targets (section 12: at most 24 hours of data lost, back within 4 hours).
5. **Error tracking:** Sentry ([../tech-stack.md](../tech-stack.md)) as the hosted service, which sends
   error data to an outside company and costs money past its free tier, or self-hosted on our server.
6. **Uptime checks and alerts:** which service, and where alerts go (email, phone or chat) and to whom.
7. **Production keys:** the Turnstile site and secret keys (decision 0029), the Gmail address and app
   password ([../README.md](../README.md) open question 5), and a Cloudflare API token limited to cache
   purge.
8. **A monthly budget** for the server and the services above.
9. **The traffic the load test must prove** (P8-PL-10 says "the agreed traffic level").
10. **The branch rule on `main`** (Phase 1 Blocked item), so only checked code is deployed.
11. **A second person** to follow the runbooks and the admin guide (P8-PL-12, P8-BE-13, P8-AD-09).

## Choices for the team at P8-PL-01

Write each one into its step, or in a decision record where it is a real choice.

- **Staging and the scenarios.** Production refuses the test switches the scenarios need, and the
  scenarios read the database and Mailpit. Run all 23 in CI against the production Compose stack built from
  the release images with test settings, and a smaller read-only smoke set against staging; or give
  staging a test mode. P8-PL-11 and P8-AD-10 follow the choice.
- **How migrations and the seed run in production.** `@zappyo/database` publishes only `dist`
  (`files` in its `package.json`), so the images hold no `prisma/migrations`. A migration image or a
  one-off job, for P8-PL-04 and P8-PL-06.
- **Tools not in [../tech-stack.md](../tech-stack.md)** (a decision record each): the image registry, the
  image scanner (P8-BE-05), the load-test tool (P8-PL-10), the backup tools for database dumps and bucket
  copies (P8-PL-07), and the uptime check.
- **The upload host's name** ([../deployment.md](../deployment.md) section 4).
- **Redis in production:** a password ([../backend/security.md](../backend/security.md) section 12) and
  append-only persistence for the queues.
- **Metrics:** a metrics endpoint (P8-BE-12), or checks that read the System routes that already exist.
- **Where the website's CSP reports go** before the policy is enforced (P8-FE-07).
- **The JavaScript budget:** cut the shared JavaScript or record a new budget (P8-FE-02).
- **What rotating `ENCRYPTION_KEY` changes.** Keys derived from it also make the IP hashes
  (`common/crypto/ip-hash.ts`), the anonymous voters' hashes (`voter-hash.ts`) and the preview tokens
  (`derived-key.ts`). Rotating it makes old IP hashes stop matching and lets anonymous voters vote again.
  Decide before the drill (P8-BE-04): a separate key that does not rotate for those, or accept the change.
- **One home for the runbooks:** P8-PL-12 and P8-BE-13 list overlapping runbooks.

## Steps

- [x] **P8-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 8 plans against the finished code and correct them. Walk through every
    `Blocked` item in every earlier plan and decide: unblock now, or launch without it and say so.
  - **Where:** `kyp/plans/`, area `plans/` folders.
  - **Depends on:** Phases 1–7.
  - **Done when:** each plan's change log has a "reviewed at phase start" line and there is one list of what
    launches and what does not.
  - **Tests:** none (documentation step).
  - **Checked against the code (P7-PL-04, 2026-12-17):** the plans were read against the code once already
    (the section above and the line on each step). This step still does the full review at phase start. It
    answers the owner questions, settles the team choices and sorts the earlier `Blocked` items listed
    above. Every decision record is `Accepted`; none is `Proposed`.
  - **Done (2026-12-17):** the four plans were read against the code (their P7-PL-04 check lines stand). The
    owner answered four questions (hosting not decided: everything targets a plain Ubuntu server; staging as
    a second Compose project on the same server; hosted Sentry; uptime checker chosen later). The team
    choices and the list of what launches are in
    [decision 0031](../decisions/0031-phase-8-production-rules.md) sections 3 and 4. Each plan has a
    "Decided (P8-PL-01, 2026-12-17)" line on the steps the decision changes.

- [ ] **P8-PL-02 — Collect the owner's inputs**
  - **Do:** Confirm the domains (`zappyo.games`; games under `play.zappyo.games`) are registered and that
    their DNS can move to Cloudflare, and get the hosting provider and server size, the Cloudflare account
    (with a certificate for `*.play.zappyo.games` and a token limited to cache purge), the Gmail address and
    app password for email, the Turnstile production keys
    ([decision 0029](../decisions/0029-cloudflare-turnstile-for-public-forms.md)), and off-server backup
    storage. Book the professional legal review of the policy pages (decided 2026-12-05; scope in
    [../security.md](../security.md) section 6).
  - **Where:** [../README.md](../README.md) open questions; [../deployment.md](../deployment.md).
  - **Depends on:** the owner.
  - **Done when:** every open question needed for launch is answered and recorded.
  - **Tests:** none (outside dependency).
  - **Checked against the code (P7-PL-04, 2026-12-17):** the domain names are decided (decision 0016), but
    nothing says the domain is registered or who holds its DNS. Two inputs were missing here and are added:
    the Turnstile production keys (the API refuses `BOT_CHECK_MODE=test` in production,
    `apps/api/src/config/config.ts`) and the Cloudflare purge token (`disable-game-origin` waits for it,
    [../deployment.md](../deployment.md) section 5). The full list is "Open questions for the owner
    (P8-PL-01)" above.

- [ ] **P8-PL-03 — Provision and harden the server**
  - **Do:** Write a repeatable setup script: create a non-root deploy user, SSH keys only, firewall allowing
    80/443 from Cloudflare addresses only, automatic security updates, Docker, attached block storage
    mounted for Garage data, time sync, log rotation.
  - **Where:** `infrastructure/`, `scripts/`.
  - **Depends on:** P8-PL-02.
  - **Done when:** a fresh server reaches the ready state by running the script, with no manual steps left
    undocumented.
  - **Tests:** run the script on a throwaway server; a port scan from outside shows only 80 and 443.
  - **Checked against the code (P7-PL-04, 2026-12-17):** nothing of this exists yet. `infrastructure/` holds
    the four Dockerfiles, `garage/garage.toml`, `postgres/init` and the local proxy; `scripts/` holds only
    local tools (`setup.ts`, `storage-bootstrap.ts`, `docker-smoke.ts`, `lighthouse.ts`, `seed-demo.ts`).
    The worker needs temp disk for extraction (`WORKER_TEMP_DIR`, [../deployment.md](../deployment.md)
    section 3): size it with the block storage. No correction.
  - **Decided (P8-PL-01, 2026-12-17):** the script targets a plain Ubuntu server, because the provider is not
    chosen yet ([decision 0031](../decisions/0031-phase-8-production-rules.md) section 1); only creating the
    server depends on the provider.
  - **Built (2026-12-17):** `infrastructure/production/setup-server.sh` ([decision
    0032](../decisions/0032-deploy-and-rollback-on-one-server.md) section 7), for Ubuntu 24.04 or later, safe to
    run again: base packages; Docker Engine and the Compose plugin from Docker's apt repository (log size
    limits, `live-restore`); the deploy user `zappyo` (SSH key only, `docker` group, locked password) and an
    optional admin user with sudo; SSH keys only, no root login once an admin exists, `AllowUsers`, checked
    with `sshd -t`; ufw denying all incoming but SSH (rate-limited) and 80, 443, 8080, 8443 from Cloudflare's
    ranges, read from the proxy's `cloudflare-ips.conf`, and the same ranges in Docker's `DOCKER-USER` chain
    (Docker's published ports bypass ufw); unattended security upgrades (reboot off by default); UTC and
    chrony; journald limits and a logrotate rule for the deploy history; the block storage formatted only
    when empty, mounted by UUID with `nofail`, holding Garage's data and the worker's temp folder for both
    environments; the folders and modes of `/etc/zappyo` (environment files `root:zappyo 640`, origin keys
    `600`, certificates `644`), `/opt/zappyo/releases` and `/var/lib/zappyo/deploy`. The manual steps around
    it are the runbook "Set up a server" ([../runbooks.md](../runbooks.md)). ShellCheck runs on it in CI.
  - **Tests (passed, 2026-12-17, in containers, not on a server):** `shellcheck` 0.9.0, no findings; the
    whole script twice in a fresh `ubuntu:24.04` container (`ZAPPYO_SETUP_IN_CONTAINER=true`, which skips
    what needs systemd, a firewall or a disk): exit 0 both times, the second run wrote no file; Docker 29.10.2
    and Compose v5.8.1 installed from download.docker.com; users, groups, folder owners and modes as listed;
    `sshd -T` shows `passwordauthentication no`, `permitrootlogin no` and `allowusers zappyo <admin>`. The
    firewall step alone twice in a privileged container with its own network: ufw active with default deny
    incoming, SSH `LIMIT`, 15 Cloudflare IPv4 rules; `DOCKER-USER` holds the established rule, 15 IPv4 ranges
    then `DROP` (IPv6: 7 ranges and `DROP`); the second run and a `ufw reload` keep one copy.
  - **Not done yet:** the script on a real (throwaway) server and the port scan from outside, which need the
    server (Blocked). The block storage step and the SSH restart ran only as far as a container allows.

- [ ] **P8-PL-04 — Production Compose stack and proxy**
  - **Do:** Write `docker-compose.prod.yml` with resource limits, restart policies, health checks,
    read-only file systems where possible and private networking for the data stores. Write the production
    proxy config for all host types with TLS, the game header table and the security headers, including
    the upload host for browser uploads to storage (`STORAGE_PUBLIC_ENDPOINT`, added in P2-PL-01) and the
    quarantine bucket's CORS rule for the production origins. Give Redis a password and append-only
    persistence for the queues. Refuse `/internal/*`, `/health/*` and `/docs` from the internet on every
    host, also when they arrive as `/api/internal/…`, `/api/health/…` or `/api/docs`. Pass the visitor's
    real address to the API: Nginx takes it from Cloudflare only from Cloudflare's address ranges, and
    `API_TRUSTED_PROXIES` names our proxy. Add the way migrations and the seed run in production (team
    choice at P8-PL-01).
  - **Where:** `docker-compose.prod.yml`, `infrastructure/proxy/`.
  - **Depends on:** P8-PL-03.
  - **Done when:** the stack runs on staging and every host type answers correctly.
  - **Tests:** the automated header test from Phase 2 run against staging (publish
    `game-header-samples.zip`, then run `infrastructure/proxy/test/game-headers.integration.test.ts` with
    `GAME_HEADERS_TEST_BASE_URL` set to its build folder); a security-header check for each
    host type; PostgreSQL, Redis and Garage unreachable from outside the server.
  - **Checked against the code (P7-PL-04, 2026-12-17):** to build on: the four images with their health
    checks, run as `node` (`infrastructure/docker/`); the local proxy for game hosts, previews and media
    (`infrastructure/proxy/templates/zappyo.conf.template`); the header test, which reads
    `GAME_HEADERS_TEST_BASE_URL`; and the quarantine CORS rule (`quarantineCorsRules` in
    `scripts/src/garage/upload-cors.ts`, applied by `pnpm storage:bootstrap` for `ADMIN_ORIGIN` and
    `WEB_ORIGIN`). Missing: routing for the website, the admin panel, the API and the upload host, TLS, and
    the apps in Compose. Added to **Do**, because the code showed them: the local Valkey has no password and
    no append-only setting (`docker-compose.yml`); the website's rewrite sends `/api/:path*` to the API's
    `/:path*` (`apps/web/next.config.ts`), so `/api/internal/…` and `/api/health/…` reach the API unless the
    proxy refuses them (the API still needs `X-Internal-Secret` on `/internal/*`,
    `apps/api/src/common/http/internal-caller.ts`); the API believes `X-Forwarded-For` only from
    `API_TRUSTED_PROXIES` (`apps/api/src/common/http/trusted-proxies.ts`) and keys its rate limits by
    `request.ip` (`rate-limit-hook.ts`), so without the real address behind Cloudflare every visitor on one
    Cloudflare address would share one limit, and no doc said how it passes; and `@zappyo/database`
    publishes only `dist`, so the images hold no migrations. Upload parts are 5 to 64 MiB and folder files
    at most 64 MiB (`packages/validation/src/uploads/uploads.schemas.ts`), under Cloudflare's request size
    limit.
  - **Decided (P8-PL-01, 2026-12-17):** migrations run from a fifth image, `migrate`, as a one-off Compose
    service before the API and worker; the upload host is `uploads.zappyo.games`; Redis gets `REDIS_PASSWORD`,
    `appendonly yes` and `noeviction`; staging is a second Compose project on the same server ([decision
    0031](../decisions/0031-phase-8-production-rules.md) sections 1 and 3).
  - **Built (2026-12-17):** everything that can run without the server. `docker-compose.prod.yml` (proxy,
    web, admin, api, worker, one-off `migrate`, PostgreSQL, Valkey with `REDIS_PASSWORD`, `appendonly yes`,
    `appendfsync everysec`, `noeviction`, Garage, ClamAV; restart policies, health checks, CPU and memory
    limits, read-only file systems with tmpfs, the worker's temp folder on a volume, `no-new-privileges`,
    the data stores on an `internal` network, only the proxy publishing 80 and 443); staging as a second
    Compose project with its own environment file, hosts, ports, network and volumes
    ([../deployment.md](../deployment.md) section 2); `infrastructure/production/production.env.example`.
    The `migrate` image and package (`infrastructure/migrate/`, [BE-0036](../backend/decisions/BE-0036-the-migrate-image-prepares-storage-and-the-database.md)):
    storage setup with one key per app and the quarantine CORS rule for the production origins, `prisma
    migrate deploy`, the reference data, `first-admin` by hand, no demo seed. The production proxy
    (`infrastructure/proxy/production/`): every host type, origin TLS, `/internal`, `/health` and `/docs`
    refused on every host also under `/api/`, HSTS, the visitor's address from `CF-Connecting-IP` on
    Cloudflare's ranges only (`cloudflare-ips.conf`, written by hand from Cloudflare's documentation on
    2026-12-17 because the build machine could not reach `www.cloudflare.com`; `pnpm proxy:cloudflare-ips`
    refreshes it) with `API_TRUSTED_PROXIES` naming the proxy, logs without addresses. The game, preview
    and media rules are shared include templates, so the local proxy keeps working and its tests cover
    both. `pnpm prod:check` ([BE-0037](../backend/decisions/BE-0037-the-production-stack-is-checked-from-the-outside-before-a-server-exists.md))
    runs the stack with production settings and a test certificate and checks it from the outside; CI job
    "Production stack check".
  - **Tests (passed, 2026-12-17, on the production-stack check, not on staging):** `pnpm prod:check` — the
    stack's rules from `docker inspect` (only the proxy publishes ports, read-only, no-new-privileges, no
    app as root, `migrate` exit 0, data network internal); PostgreSQL, Valkey, Garage (3900, 3902, 3903) and
    ClamAV unreachable from the website container and from a container on another network, and the API's
    `/docs` 404 in production; plain HTTP; `infrastructure/proxy/test/game-headers.integration.test.ts`
    with `GAME_HEADERS_TEST_BASE_URL` and `GAME_HEADERS_TEST_CONNECT_TO` (44 passed); `tests/outside-access`
    security headers per host type, refused paths, quarantine (154 passed, the 4 player checks skipped there
    and run after: 4 passed); the visitor address believed from a Cloudflare range only. Unit tests:
    `scripts/src/prod-check/*.test.ts`, `scripts/src/proxy/cloudflare-ips.test.ts`,
    `infrastructure/migrate/src/**/*.test.ts` (30). The local proxy's integration tests (65) pass on the
    shared includes. Run again after merging the backend hardening (`HASH_KEY` required by the API): all
    eight checks passed with the same counts, and on the kept stack
    `docker compose … run --rm --no-deps api node dist/reencrypt-secrets.js` exited 0 (every column
    `reencrypted: 0`). In CI: "Production stack check" and "Image scan (Trivy)" passed on GitHub for the
    first time on 6da245d (run 50024975826, with error monitoring merged).
  - **Not done yet:** the step is done only when the stack runs on staging and every host type answers
    there (Blocked: the real server). Refresh `cloudflare-ips.conf` from Cloudflare before launch.

- [ ] **P8-PL-05 — Cloudflare configuration**
  - **Do:** Configure DNS (including the game wildcard), TLS in full strict mode with an origin
    certificate, the cache rules and the firewall rules from [../deployment.md](../deployment.md#5-cloudflare),
    and write them down so they can be recreated. Add the edge purge to the worker's `disable-game-origin`
    job, with the token limited to cache purge on the game zone.
  - **Where:** Cloudflare; documented in `infrastructure/` and [../deployment.md](../deployment.md);
    `apps/worker/src/game-processing/disable-game-origin.job.ts`.
  - **Depends on:** P8-PL-02, P8-PL-04.
  - **Done when:** game files are served from Cloudflare's cache, `/api/*` and admin are never cached, and
    preview hosts bypass the cache.
  - **Tests:** scripted requests check the cache status header for a game file (hit on the second request),
    an API call (never cached) and a preview URL (bypass); a pre-compressed Unity file arrives with the
    right encoding and is not compressed twice; an emergency disable purges the game's page from the edge
    (worker integration test with a stub of the purge call).
  - **Checked against the code (P7-PL-04, 2026-12-17):** nothing is configured. The purge was missing from
    this step and is added: `disable-game-origin` only checks the game is still disabled and logs "no CDN is
    configured; nothing to purge" (`disable-game-origin.job.ts`, test in
    `disable-game-origin.integration.test.ts`); [../deployment.md](../deployment.md) section 5 puts the call
    here. The website's HTML is not cached at the edge
    ([../frontend/performance.md](../frontend/performance.md)), so admin changes need no edge purge beyond
    this one. Turnstile is already the bot check of the public forms (decision 0029); only its production
    keys are missing.
  - **Built (2026-12-17):** the purge. `apps/worker/src/common/edge-cache.ts` calls Cloudflare's
    `POST /zones/<zone>/purge_cache` with `{"hosts": ["<gameKey>.<GAME_DOMAIN>"]}` (purge by hostname, on
    every plan); `disable-game-origin` purges the disabled game's host and logs it. Worker settings
    `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_PURGE_TOKEN`: both or neither (neither: "no CDN is configured; nothing
    to purge", as before), https only in production; passed through `docker-compose.prod.yml` and listed in
    `.env.example` and `production.env.example`; the log scan treats the token as a secret. A refused purge
    (`4xx`, `success: false`) fails the job at once, naming Cloudflare's error codes, never the token; a
    timeout, `429` or `5xx` is retried. Every dashboard setting written down to be recreated:
    [`infrastructure/cloudflare/README.md`](../../infrastructure/cloudflare/README.md) (DNS with both
    wildcards, Full strict with an origin certificate per environment, the edge certificate for the deeper
    wildcards, the staging Origin Rule to 8443, cache rules, compression off on game hosts, firewall, rate
    limit, Turnstile, optional Access for admin, the purge token's one permission, the checks to run).
  - **Tests (passed, 2026-12-17):** `apps/worker/src/common/edge-cache.test.ts` against a stand-in HTTP
    server (6: the request's method, path, bearer token and body; `500`, `503` and `429` unavailable; `403`
    refused with Cloudflare's code and without the token; `success: false`; timeout and abort; unreachable);
    `apps/worker/src/config/config.test.ts` (both-or-neither, https in production);
    `disable-game-origin.integration.test.ts` on the test database with a stand-in purge server (5: the
    disabled game's host purged, no token in the logs; nothing purged for an enabled game; `503` retried,
    `403` not retried; no CDN logs and purges nothing).
  - **Not done yet:** the dashboard configuration and the scripted cache-status checks (game file `HIT` on
    the second request, API never cached, preview `BYPASS`, a pre-compressed file not compressed twice) and a
    real purge: they need the owner's Cloudflare account, the zone and the server (Blocked). The checks are
    written in the README's section 9. Found while building: `apply-build-headers` purges nothing, so after
    a game's isolation setting changes, its files already in Cloudflare's cache keep their old headers until
    they expire; until a purge is added there, the admin purges the game's host by hand
    ([../backend/jobs-and-worker.md](../backend/jobs-and-worker.md)).

- [ ] **P8-PL-06 — Deployment pipeline**
  - **Do:** Extend CI: on merge to `main`, build images tagged with the commit, push to a registry, deploy
    to staging, run migrations, run the full end-to-end suite. On a release tag, deploy the same images to
    production with health checks and automatic rollback on failure.
  - **Where:** `.github/workflows/`.
  - **Depends on:** P8-PL-04.
  - **Done when:** a merge reaches staging without manual steps, and a release reaches production with one action.
  - **Tests:** deploy a harmless change through the whole pipeline; deploy a deliberately broken image to
    staging and confirm the rollback happens.
  - **Checked against the code (P7-PL-04, 2026-12-17):** CI has one workflow, `.github/workflows/ci.yml` (on
    pull requests, pushes to `main` and by hand), with no registry, deploy or release job. Its "Docker
    images" job already builds the four images and checks each starts healthy (`pnpm docker:smoke`): reuse
    it to build the images that are pushed. "Run migrations" needs the migration image or job chosen at
    P8-PL-01, because the app images hold no `prisma/migrations`. The registry is not in
    [../tech-stack.md](../tech-stack.md) (decision record). Without the branch rule on `main` (Phase 1
    Blocked item), a merge with a red check could still reach staging.
  - **Decided (P8-PL-01, 2026-12-17):** images go to GitHub Container Registry (`ghcr.io`), tagged with the
    commit ([decision 0031](../decisions/0031-phase-8-production-rules.md) section 3). The deploy jobs are
    written now and run once the server and its secrets exist.
  - **Built (2026-12-17, [decision 0032](../decisions/0032-deploy-and-rollback-on-one-server.md)):**
    `.github/workflows/deploy.yml`: after CI passes on a push to `main`, build the five images (the four apps
    with `--build-arg SENTRY_RELEASE=<commit>`) and push them to `ghcr.io/<owner>/zappyo/<image>:<commit>`
    with the workflow's token (`packages: write`), once the repository variable `DEPLOY_PUBLISH_IMAGES` is
    `true` (off until the server exists, so the private registry is not filled for nothing); deploy to staging; run the outside checks against the
    staging hosts. A tag `v*` deploys the same images to production after checking the commit is on `main`
    and its five images exist; "Run workflow" deploys any such commit to either environment. The composite
    action `.github/actions/deploy` copies the release files (`infrastructure/production/release-files.txt`)
    to `/opt/zappyo/releases/<commit>/` over SSH with a pinned host key and runs that release's
    `infrastructure/production/deploy.sh`: pull, check the images, an optional pre-deploy command (the backup,
    P8-PL-07, set in `/etc/zappyo/deploy.env`), the `migrate` one-off, `docker compose up --wait`, every app's readiness route, and on failure
    the previous release started again from its own folder; state and history in `/var/lib/zappyo/deploy/`;
    `rollback`, `status` and `compose` commands; old images pruned. One deploy at a time (concurrency group;
    per-project and image locks on the server). Without the `DEPLOY_SSH_*` secrets the deploy jobs are
    skipped, not failed. ShellCheck added to CI's "Checks" job. The runbooks "Deploy a release" and "Roll
    back a release". `docker-compose.prod.yml` takes the worker's temp folder from `WORKER_TEMP_DATA` (the
    block storage) and `ZAPPYO_IMAGE_TAG` is no longer set in the environment file: the deploy passes it.
  - **Tests (passed, 2026-12-17, on the production-stack check, not on staging):**
    `scripts/src/deploy/deploy-script.test.ts` (11, the real script with a stand-in `docker`: first deploy;
    rollback when a service is unhealthy and when one is not ready; nothing changed when the migration, the
    pull, an image or the pre-deploy command fails; the settings file; the previous release kept, older
    images removed, a rollback by hand; a failed rollback (exit 1) and both failing (exit 2); no pruning while
    another deploy runs; bad input; `compose`; every file the Compose file mounts is in
    `release-files.txt`). On a stack started by `pnpm prod:check --keep` (all eight checks passed, with the
    worker's certificate mount): deploy A exit 0 in 23 s; B, whose website image fails its health check,
    exit 1 ("container … web-1 is unhealthy"), A started again and healthy; C exit 0 (previous A, B's
    images removed); `rollback` exit 0 back to A in 19 s; the worker sees `origin.pem` (mode 644) and no
    key; the stack torn down after. That run was before the settings file was added (covered by the unit
    test). The workflow and the action parse as YAML and every `run` block passes ShellCheck. Not run: a
    push to GHCR, a deploy over SSH, the harmless change through the whole pipeline and the broken image on
    staging (Blocked: the server and its secrets).
  - **Not built:** the full end-to-end suite after the staging deploy: staging refuses the test switches,
    so the scenarios run on the release images in CI and staging gets the read-only smoke set of P8-PL-11
    (decision 0031 section 3). Until that set exists, the outside checks run there.

- [ ] **P8-PL-07 — Backups and restore**
  - **Do:** Schedule daily encrypted PostgreSQL dumps and Garage bucket syncs to off-server storage with the
    retention in [../deployment.md](../deployment.md#11-backups). Write the restore procedure. Alert when a
    backup fails or is older than expected.
  - **Where:** `infrastructure/backup/`, runbook in [../deployment.md](../deployment.md).
  - **Depends on:** P8-PL-04.
  - **Done when:** backups run on schedule and a full restore to a clean server has succeeded.
  - **Tests:** restore the latest backup onto a throwaway server, start the stack, and run the smoke tests;
    confirm a published game plays from restored files.
  - **Checked against the code (P7-PL-04, 2026-12-17):** no backup exists (`infrastructure/backup/` is not
    there). Two facts from the code for the restore: `analytics_events` and its day partitions are made by
    raw SQL and by the worker (`apps/worker/src/analytics/event-partitions.ts`,
    [BE-0032](../backend/decisions/BE-0032-analytics-raw-events-and-day-partitions.md)), so restore from a
    full `pg_dump`, never by rebuilding the schema from Prisma; and `audit_logs` refuses updates
    (`forbid_update()`), which a restore into an empty database does not touch. The storage usage snapshot
    (`GET /v1/admin/system/storage-usage`) gives the size of the bucket copies. The off-server location and
    the backup tools wait for the owner and a decision record.
  - **Decided (P8-PL-01, 2026-12-17):** `pg_dump` encrypted with age, and rclone for the Garage buckets with
    deleted files kept 30 days in a dated folder, from one backup container ([decision
    0031](../decisions/0031-phase-8-production-rules.md) section 3). Built and restore-tested locally against
    a stand-in off-server bucket; the real location waits for the owner.
  - **Built (2026-12-17), step not ticked** ([decision 0033](../decisions/0033-backups-from-one-container.md)):
    the `backup` image (`infrastructure/docker/backup.Dockerfile`: `postgres:18-alpine` with age 1.4.0 and
    rclone 1.76.1 built from source with Go 1.27.5 after the image scan refused the release binaries; uid 70, read-only, no capabilities) and its script
    `infrastructure/backup/bin/zappyo-backup` (`backup`, `database`, `list`, `restore-database`,
    `restore-storage`); the `backup` service in `docker-compose.prod.yml` (profile `backup`, networks `data`
    and `offsite`, volumes `backup-state` and `backup-work`) with its own Garage key (`STORAGE_BACKUP_*`,
    games and media buckets only, made by `migrate`); retention 30 daily, 12 monthly, 30 days of
    pre-deploy dumps and of deleted files; the success marker read by the worker (P8-PL-08, wired); the
    host timer `infrastructure/backup/systemd/zappyo-backup@.timer` (03:15 UTC) running the current
    release's `deploy.sh compose`; the pre-deploy dump through `ZAPPYO_DEPLOY_PRE_DEPLOY` (`deploy.sh` now
    hands the command the project, environment file, release folder and tag, and pulls, checks and prunes
    the backup image as a sixth release image; the deploy workflow builds and pushes it, CI scans it with
    Trivy and checks its scripts with ShellCheck); the proxy hides `x-amz-meta-mtime` and `-btime` (written
    by rclone on restored files); `pnpm backup:check` (`scripts/backup-check.ts`), the whole backup and
    restore on one machine, added to CI's "Production stack check" job; the runbook "Restore a backup";
    [../deployment.md](../deployment.md) section 11.
  - **Tests (passed, 2026-12-17):** `infrastructure/backup/test/backup-image.integration.test.ts` (11 tests:
    missing settings and a wrong age key refused; a daily run with encryption, retention, monthly copies,
    headers kept and the marker; a changed and a deleted file kept in the day's folder; a failed run keeps
    the marker; the pre-deploy dump; `list`; restore refused without the key and into a non-empty
    database; restore of the newest dump with every row, partition and trigger; buckets restored with
    their headers); `pnpm backup:check` (8 checks: the daily backup and the worker reading the marker, a
    failed backup keeping the marker, the pre-deploy dump, the restored fingerprint of audit log, games,
    builds, partitions, migrations and triggers, a published game playing from restored files, all 44
    game-header tests on the restored files, no `x-amz-*` header and the media file served, the audit log
    complete and still append-only; the whole restore 40 s); `deploy.sh` run by hand against the restored
    stack with the pre-deploy dump in its settings file (exit 0), then the timer's command through
    `deploy.sh compose` (a daily backup, marker written); `scripts/src/backup-check/plan.test.ts` (14),
    `scripts/src/deploy/deploy-script.test.ts` (12, one new: the pre-deploy command's context),
    `infrastructure/migrate` unit tests (33, with the backup key's buckets); `systemd-analyze verify` of the
    timer and service; ShellCheck on the scripts.
  - **Not done:** a backup to the owner's real store, the timer running on a server, and a restore onto a
    throwaway server with the smoke tests (Blocked items). The worker image used by the check predates
    `check-operations-health`, so the alert itself was not run against the marker; the check reads the
    marker from inside the worker through the same read-only mount.

- [ ] **P8-PL-08 — Monitoring, error tracking and alerts**
  - **Do:** Add error tracking (Sentry) to web, admin, API and worker; uptime checks for each host type;
    alerts for error rate, failed jobs, queue length, disk space, certificate expiry and backup age. Make
    sure no personal data or secrets are sent to the tracking service.
  - **Where:** all apps, `infrastructure/`, [../deployment.md](../deployment.md), [../tech-stack.md](../tech-stack.md).
  - **Depends on:** P8-PL-04.
  - **Done when:** a deliberate test error appears in the tracker with its request id, and a test alert
    reaches the owner.
  - **Tests:** trigger each alert once on staging; a unit test checks the scrubbing of sensitive fields
    before an error report is sent.
  - **Checked against the code (P7-PL-04, 2026-12-17):** no error tracking, uptime check or alert exists; no
    app imports Sentry. To build on: the health routes of all four apps; the request id on every API log
    line and the redacted keys (`apps/api/src/common/logger/logger.ts`); the System routes for queue counts,
    failed jobs and failed builds; the daily storage usage snapshot; and the logged "no CDN" line of
    `disable-game-origin`. The error boundaries (`apps/web/app/error.tsx` and `global-error.tsx`,
    `apps/admin/app/global-error.tsx`) report nothing yet. The service and where alerts go are owner
    questions above.
  - **Decided (P8-PL-01, 2026-12-17):** hosted Sentry, errors only, scrubbed before sending (section 5 of
    [decision 0031](../decisions/0031-phase-8-production-rules.md)); alerts come from a worker job,
    `check-operations-health`, that reports each breach to Sentry; the outside uptime checker is chosen before
    launch.
  - **Code side built (2026-12-17), step not ticked:** the error tracking and the alert job exist and are
    tested locally; the tracker run, the alert delivery, the uptime checks and the staging trigger wait for
    the owner's Sentry project and DSN and for staging (Blocked items). Built: `@zappyo/monitoring` (Sentry
    JavaScript SDK 11.27.0, one scrubber for all four apps,
    [BE-0040](../backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)); reports from the
    API's `5xx` (request id), the worker's final job failures (job id, queue), both Next.js servers, the error
    boundaries and the website's API contract errors; the website's browser SDK after consent
    ([FE-0032](../frontend/decisions/FE-0032-browser-error-tracking-after-consent-and-csp-reports.md)); the
    `check-operations-health` job (P8-BE-12,
    [BE-0041](../backend/decisions/BE-0041-operations-health-check-and-csp-reports.md)) for failed jobs,
    queue length, failed builds, disk space, certificate expiry, backup age and ClamAV signature age;
    `SENTRY_RELEASE` as a Docker build argument; [../deployment.md](../deployment.md) section 10. Not built:
    an error-rate alert (a Sentry alert rule on the error events, made in the owner's project), the uptime
    checks (the checker is chosen before launch), source-map upload from CI.
  - **Not wired yet in `docker-compose.prod.yml` (found when merging the stack, 2026-12-17):** the worker
    needs `OPERATIONS_BACKUP_MARKER_PATH` (with the backups, P8-PL-07); until then that check is off.
    **Wired (P8-PL-07, 2026-12-17):** the worker mounts the `backup-state` volume read-only at
    `/var/lib/zappyo-backup` with `OPERATIONS_BACKUP_MARKER_PATH=/var/lib/zappyo-backup/last-success`. The
    worker's temp folder check covers the disk that holds the Docker volumes only when there is no block
    volume; with one, `OPERATIONS_DATA_VOLUME_PATH=/var/lib/zappyo-backup` (a named volume, so on Docker's
    disk) watches the root disk too (P8-BE-13, 2026-12-17). **Wired since
    (P8-PL-06, 2026-12-17):** the deploy workflow builds with `--build-arg SENTRY_RELEASE=<commit>`, and the
    worker gets `OPERATIONS_TLS_CERTIFICATE_PATH=/run/zappyo-tls/origin.pem` with only `origin.pem` mounted
    read-only (mode 644; the key stays root-only and mounted into the proxy alone, which `pnpm prod:check`
    now checks).
  - **Tests (passed, 2026-12-17):** the scrubbing unit tests (`packages/monitoring/src/scrub.test.ts`, with
    `node.test.ts`, `browser.test.ts`, `config.test.ts`, `dsn.test.ts`: 62 tests); the API's forced-error
    integration test (`apps/api/src/common/errors/error-reporting.integration.test.ts`: one event with the
    request id and release, no cookie, `authorization`, query, body, email or IP in the raw envelope; no
    DSN, nothing sent); the worker's final-failure test (`test/integration/runtime.integration.test.ts`) and
    the operations check tests (P8-BE-12). Not run: a test error reaching a real Sentry project, a test
    alert reaching the owner, each alert on staging.

- [ ] **P8-PL-09 — Security review**
  - **Do:** Go through [../security.md](../security.md) row by row and confirm each protection exists and
    has a test. Run a dependency audit and a secret scan. Review the content security policy on each host
    type. Try the obvious attacks by hand: a game trying to navigate the top window, read cookies, post
    fake messages or reach a blocked network address; an admin route called with a player session; a draft
    build URL guessed; hostile archives; hostile rich text. Test every protection [decision 0016](../decisions/0016-game-hosts-under-play-zappyo-games.md) requires
    for game hosts that share the main site, and apply to add `play.zappyo.games` to the Public Suffix List.
  - **Where:** findings recorded in a section added to [../security.md](../security.md).
  - **Depends on:** the area hardening plans.
  - **Done when:** every row is marked verified or has a fix merged; no high-severity finding is open.
  - **Tests:** every finding gets a regression test before it is closed.
  - **Checked against the code (P7-PL-04, 2026-12-17):** CI already runs the dependency audit
    (`pnpm audit --audit-level=high`) and a gitleaks scan of the whole history (`.gitleaks.toml`) on every run: this step
    reads their results, it does not add them. The hand attacks have automated tests to start from:
    scenarios 21 (draft assets) and 22 (malicious archives), the hostile rich text test
    (`tests/e2e/public-site/hostile-rich-text.spec.ts`), the proxy's path and preview tests, the CSRF test
    (`apps/api/src/common/auth/csrf.integration.test.ts`), and the game message checks in
    `packages/game-adapters`. On the policies: the admin panel's is enforced, the website's is still
    report-only (P8-FE-07), and the game pages get theirs from the game-origin check
    (`apps/api/src/modules/game-builds/game-document-headers.ts`). Nothing about the Public Suffix List
    exists yet.
  - **Built (2026-12-17), not ticked:** the review is [../security.md](../security.md) section 9: every
    protection of sections 4 and 5 with the code and the test that proves it, the hand attacks, the rules
    of decision 0016, the policy of each host type, the audit and secret scan, and the findings. No
    high-severity finding; six low ones, five fixed. Added: the hostile game test
    (`tests/e2e/public-site/hostile-game.spec.ts`: a published game tries top navigation, a popup, the
    site's cookies and storage, forged and relayed messages, our API, private and metadata addresses, a
    WebSocket and an image beacon, on the website and in the admin preview); a player session against
    every admin route (`admin-route-guard.integration.test.ts`); our own `__Host-` cookie only, with no
    `Domain`, for players and voters (`player-auth.routes.integration.test.ts`,
    `ratings.integration.test.ts`); no cookie on any game or preview host (`proxy.integration.test.ts`); an
    ESLint rule refusing `document.domain` and `$queryRawUnsafe` / `$executeRawUnsafe`
    (`packages/config/eslint/index.js`, `security-rules.test.js`); the admin's `Origin-Agent-Cluster` unit
    check; the outside header check now requires the enforced website policy and checks the upload host's.
    Corrected in [../security.md](../security.md): the `Referrer-Policy` row, and the lockout and new-login
    alerts that were never built (finding F4, a team question). Decision 0016 rule 5 notes that the
    preview cookie became a path token. `pnpm audit --audit-level=high`: no known vulnerabilities; CI's
    gitleaks findings on `main` were two test fixtures, listed in `.gitleaksignore` (01afae7).
  - **Public Suffix List (owner action):** open a pull request on github.com/publicsuffix/list that adds
    `play.zappyo.games` to the PRIVATE DOMAINS section of `public_suffix_list.dat`, under a comment line
    with the organisation's name and a contact address, as the guidelines in that repository's wiki
    describe. In the same change, add a DNS `TXT` record at `_psl.play.zappyo.games` whose value is the
    pull request's URL, and keep it as long as the entry exists. Say why in the request: each game is
    served from its own `{gameKey}.play.zappyo.games` host, written by other people, and must count as its
    own site (decision 0016). The domain must be registered for at least two more years. Full text in
    [../security.md](../security.md) section 9.6. Nothing is relaxed while it waits.
    *Withdrawn (2026-12-19):* every host is now one label under `zappyo.games`
    ([decision 0039](../decisions/0039-game-hosts-one-label-under-zappyo-games.md)), so no entry is
    possible; P8-PL-15 adds the outside checks that prove the separation instead.
  - **Tests (passed, 2026-12-17), locally:** `hostile-game.spec.ts` on all five Playwright projects (5
    passed); the API integration suite (85 files, 982 tests) with the new admin-route test; the proxy
    integration tests (66); `packages/config` (36, with the five lint-rule tests); the admin's
    `security-headers.test.ts` (10); `tests/outside-access` unit tests (6) and its type check;
    `pnpm audit --audit-level=high`; lint across every workspace with the new rule. Not run here: the
    player and voter cookie checks added afterwards to `player-auth.routes.integration.test.ts` and
    `ratings.integration.test.ts` (lint and type check pass; the shared test lock stayed held by processes
    left by another run, so they first run in CI), the outside header checks (CI's "Production stack
    check" runs them) and the review against the deployed staging hosts (Blocked).

- [ ] **P8-PL-10 — Load test**
  - **Do:** Script realistic traffic against staging: homepage, category, search, game page, analytics
    events, and several large uploads being processed at once. Find the first bottleneck; fix what is cheap;
    write down the measured capacity and the next scaling step.
  - **Where:** `tests/load/`, results in [../deployment.md](../deployment.md).
  - **Depends on:** P8-PL-04, P8-PL-05.
  - **Done when:** the site meets its response-time targets at the agreed traffic level, and game
    processing does not slow page responses.
  - **Tests:** the load test itself, kept in the repository so it can be rerun.
  - **Checked against the code (P7-PL-04, 2026-12-17):** `tests/load/` does not exist (it is planned in
    [../folder-structure.md](../folder-structure.md)), and no load-test tool is in
    [../tech-stack.md](../tech-stack.md) (decision record at P8-PL-01). The demo catalogue has 40 games and
    8 categories (`scripts/src/demo/demo-catalog.ts`): too small; P8-BE-06 needs a larger seed first. The
    analytics events go through the `analytics-ingest` limit (120 a minute, per address and per tab:
    `events.routes.ts`, `events.service.ts`), so the script must spread its events over many addresses and
    tabs, or it measures the limit. "The agreed traffic level" is an owner question above. Phase 7 left
    "summaries answer quickly" to this check
    ([../backend/plans/phase-7-analytics-admin.md](../backend/plans/phase-7-analytics-admin.md)).
  - **Decided (P8-PL-01, 2026-12-17):** the tool is k6, scripts in `tests/load/` ([decision
    0031](../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built (2026-12-17), not ticked:** the scripts in `tests/load/` (P8-BE-08): the website's page renders
    (homepage, category, search, game page with related games and `/play`, lists, tags), analytics events
    spread over 50,000 addresses and new tabs, the game-origin check and admin reads; k6 2.4.0 from its
    pinned image ([../tech-stack.md](../tech-stack.md)). Local baseline, first bottleneck and next scaling
    steps in [../backend/performance.md](../backend/performance.md) section 6, summed up in
    [../deployment.md](../deployment.md) section 13.
  - **Tests (passed, 2026-12-17), locally only:** one minute per step on the 5,000-game catalogue, one API
    process on a shared 4-CPU machine: page renders pass at 25, 50 and 75 a second (75: 164 requests a
    second, p95 106 ms, no errors) and fall behind at 100 (p95 4.0 s, no errors); analytics 400 batches a
    second (p95 3 ms); origin check 800 a second (p95 3 ms); admin reads 5 a second (p95 127 ms); renders,
    analytics and admin together pass. First bottleneck: PostgreSQL on the reads Redis does not keep. Not
    run: staging, the agreed traffic level, and builds processed during the load (Blocked items).
  - **The owner's target (2026-12-19, [decision 0038](../decisions/0038-owner-launch-answers.md) point 6):**
    500 players active at once, 50,000 visits a day, 1,000 connections at once. `tests/load/launch-target.js`
    runs all three together; checked at 5 % scale locally (all thresholds pass, 0 % errors; p95 212 ms,
    206 ms and 309 ms, [../backend/performance.md](../backend/performance.md) section 6.2). Still not ticked:
    the full run needs staging.

- [ ] **P8-PL-11 — Full end-to-end run and quality gates on staging**
  - **Do:** Run all 23 scenarios on every browser and mobile viewport against the release images on the
    production stack, in the way chosen at P8-PL-01 (they need test switches production refuses), and a
    smoke set against staging. Turn the Lighthouse report into a hard gate at the Core Web Vitals targets,
    and add a blog post page and the JavaScript size budgets to it (decision 0024). Run the full
    accessibility check. Add a nightly CI run of every browser suite on every project, including the
    website's own tests on Firefox, WebKit and Phone WebKit, which pull requests skip
    ([../testing.md](../testing.md) section 8; those browsers need their own screenshot baselines).
  - **Where:** `tests/e2e/`, `.github/workflows/`, `scripts/src/lighthouse/`.
  - **Part done by the website plan (P8-FE-02, P8-FE-05, 2026-12-17):** the Lighthouse gates on LCP, layout
    shift and accessibility, search and a blog post measured, and `pnpm js:budget` in the Lighthouse job
    ([FE-0033](../frontend/decisions/FE-0033-javascript-budget-and-lighthouse-gates.md)); a nightly workflow,
    `.github/workflows/nightly.yml`, running the website's own tests on Desktop Firefox, Desktop WebKit and
    Phone WebKit, which compare no screenshots (`ignoreSnapshots`) instead of keeping their own baselines.
    The other nightly suites are still this step's.
  - **Depends on:** P8-PL-06 and the area hardening plans.
  - **Done when:** everything passes, or each failure is a known `Blocked` item with a written reason.
  - **Tests:** the full suite.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the 23 scenarios exist (22 in `tests/e2e/scenarios/`,
    scenario 3 in `tests/e2e/real-builds/`) and run in CI on all five projects. But they cannot run as they
    are against a production-mode staging: each Playwright config starts its own servers (`webServer`), the
    fixtures read the database (`pg` in `tests/e2e/fixtures/`) and the emails from Mailpit, and the servers
    get `BOT_CHECK_MODE=test` and `ANALYTICS_TEST_TRAFFIC=allow`, which the API refuses in production.
    **Do** is corrected: the full run uses the release images with test settings, and staging gets a smoke
    set. The Lighthouse job measures three pages (home, a category, a game;
    `scripts/src/lighthouse/lighthouse-config.ts`) with layout shift as the only gate; no blog post page and
    no JavaScript size yet. There is no `schedule:` in `ci.yml`. The website's screenshot baselines exist
    only for Desktop and Phone Chromium (`apps/web/tests/__screenshots__/`).
  - **Decided (P8-PL-01, 2026-12-17):** all 23 scenarios run in CI against the release images in the production
    Compose stack with test settings; staging gets a read-only smoke set ([decision
    0031](../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built (2026-12-17), not ticked:** the CI part ([decision
    0034](../decisions/0034-scenarios-on-the-release-images.md); [../testing.md](../testing.md) sections 6
    and 8). `pnpm release-stack up` builds the release images and starts them in `docker-compose.prod.yml`
    with the test settings of `infrastructure/production/check/compose.e2e.yml` (API and worker in
    `NODE_ENV=test`, so the API's refusal of the test switches in production is unchanged; Mailpit; the data
    services and the API and website on `127.0.0.1` ports for the fixtures) behind the real proxy and its TLS
    on `zappyo.localhost`, and writes the tests' settings; `logs` and `down` show and remove it. The e2e
    Playwright config starts nothing with `E2E_EXTERNAL_SERVERS=true`, and the fixtures take the addresses
    from the environment (`E2E_ADMIN_ORIGIN`, `E2E_API_URL`, `E2E_WEB_ORIGIN`, `E2E_WEB_INTERNAL_URL`,
    `GAME_DOMAIN`, `GAME_DOMAIN_PROTOCOL`, `E2E_GAME_HOST_ADDRESS`, `E2E_WORKER_CONTAINER`); without them
    nothing changes. `nightly.yml` gains two jobs: the admin panel's tests on every project pull requests
    skip, and every end-to-end suite (the 23 scenarios with it) on every browser and phone project against
    the release stack. The read-only smoke set (`tests/e2e/smoke/`, `pnpm test:smoke` with `SMOKE_BASE_URL`)
    reads the API, the closed internal and health routes, the sitemap and `robots.txt`, the homepage, a
    category, the search and a game page's player; `deploy.yml` runs it after each staging deploy. The full
    accessibility check is the website's P8-FE-04 (its manual review is Blocked there). The nightly
    "scenarios on the release images" job passed on every browser and phone project on 2026-12-17 (run
    50110265363, commit `1157940`, after the fixes in this plan's change log). The admin panel's release-image jobs
    passed in run 50118982428 (P8-AD-10, ticked). Not ticked: the smoke set waits for staging (Blocked rows).
  - **Tests (passed, 2026-12-17):** `scripts/src/release-stack/plan.test.ts` (11: the override's test
    settings and the production file's refusals, ports on `127.0.0.1` only, `deploy.sh` never using the
    override, the tests' settings); `docker compose -f docker-compose.prod.yml -f
    infrastructure/production/check/compose.e2e.yml --profile backup config -q` on the example environment;
    the workflows parse; type-check, lint and Prettier on every changed file; in the usual way (servers
    started by the config) on Desktop Chromium, scenarios 1, 5, 8, 16, 17 and 21, the real-build game page,
    a play reaching the reports, the hostile rich text and the refused refresh (31 tests); with
    `E2E_EXTERNAL_SERVERS=true` against servers started by hand on other ports, scenarios 1 and 5 and the
    refused refresh (`E2E_WEB_INTERNAL_URL`), and the smoke set against that website (5 of 6: without the
    proxy the website itself forwards `/api/health/live`, which the staging proxy refuses; scenario 8 could
    not upload there, because the local storage's CORS rule allows only the usual ports); the HTTPS game-host path of
    `askProxy` against a local TLS server with a test authority (refused without it); each browser trusting
    a test authority the way the nightly job sets it up (Chromium, Firefox, WebKit). The release images were
    not built locally (no disk), so the full run against them is the nightly job's first run.

- [ ] **P8-PL-12 — Disaster-recovery rehearsal and runbooks**
  - **Do:** Rehearse the recovery outline in [../deployment.md](../deployment.md#12-disaster-recovery) from
    nothing to a working site and time it. Write the runbooks: deploy, roll back, restore, rotate a secret,
    disable a game in an emergency, switch off all ads, handle a suspected admin account theft.
  - **Where:** [../deployment.md](../deployment.md), [../security.md](../security.md).
  - **Depends on:** P8-PL-07.
  - **Done when:** the rehearsal meets the recovery targets and each runbook has been followed once by
    someone who did not write it.
  - **Tests:** the rehearsal.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the actions the runbooks name are built: a game's
    emergency switch (`POST /v1/admin/games/:gameId/disable` and `/enable`), the switch for all ads
    (`PUT /v1/admin/ads/switch`), ending an admin's sessions and resetting their two-factor
    (`POST /v1/admin/admin-users/:adminUserId/end-sessions` and `/reset-totp`), the audit log viewer for an account
    theft, and `run-job` to run a repeatable job by hand (BE-0034). P8-BE-13 lists more runbooks of the same
    kind: keep one set in one place (team choice above). Step 1 of the recovery outline needs the setup
    script of P8-PL-03; none exists yet.
  - **Decided (P8-PL-01, 2026-12-17):** the runbooks live in one file, `kyp/runbooks.md` ([decision
    0031](../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built (2026-12-17), not ticked:** every runbook this step lists is in [../runbooks.md](../runbooks.md),
    with its status in the table at its top: deploy and roll back (P8-PL-06), restore (P8-PL-07), rotate a
    secret (P8-BE-04), and, written with P8-BE-13, "Disable a game in an emergency", "Switch off all ads" and
    "A suspected admin account theft" (with the stuck build, queue, full disk, lost Redis, failed migration,
    lost two-factor device and malicious game runbooks). Each names the admin screen, the API route and the
    command it uses, checked against the code; three unit tests keep the routes, `run-job` names and admin
    screens honest (P8-BE-13). [../deployment.md](../deployment.md) links the runbooks from sections 8, 10 and
    12 and the launch checklist. [../security.md](../security.md) section 7 ("When something goes wrong") is
    unchanged in this step: its first actions match the runbooks, which link to it. Step 1 of the recovery
    outline now has its setup script (P8-PL-03).
  - **Not done:** the timed rehearsal from nothing to a working site on a real server, and each runbook
    followed once by someone who did not write it (Blocked items). The restore itself is timed on one
    machine by `pnpm backup:check` (40 s for a small stack, P8-PL-07).

- [ ] **P8-PL-13 — Launch**
  - **Do:** Complete the launch checklist in [../deployment.md](../deployment.md#14-launch-checklist).
    Deploy to production. Submit the sitemap. Watch logs, errors and alerts closely for the first days.
    Update `kyp` to say the site is live.
  - **Where:** production; `kyp/`.
  - **Depends on:** every other step.
  - **Done when:** the checklist is fully ticked and the site is serving real visitors.
  - **Tests:** production smoke tests after deploy; the header test against production.
  - **Checked against the code (P7-PL-04, 2026-12-17):** production must set `WEB_ALLOW_INDEXING=true` (every
    other environment sends `noindex`, `apps/web/lib/config.ts`) and leave `WEB_ENABLE_GALLERY` and
    `ADMIN_ENABLE_GALLERY` off. The sitemaps and `robots.txt` are built (P4-FE-04, P4-FE-05). Ads launch in
    test mode or off until Google approves the site (Phase 5 Blocked items); the demo seed refuses
    `NODE_ENV=production` (decision 0024), so it can never fill production with test ads.

- [x] **P8-PL-14 — Maintenance follow-ups**
  - **Do:** Close the small gaps the docs passes recorded, none of which needs the server:
    - **Dependency updates:** a Dependabot configuration (`.github/dependabot.yml`) opens weekly, grouped
      update pull requests for the pnpm workspace, the GitHub Actions and the Docker base images. They go
      through CI like any change and are never merged automatically (a decision record:
      Dependabot is not in [../tech-stack.md](../tech-stack.md)).
    - **Base images by digest:** the Dockerfiles and `docker-compose.prod.yml` name each outside image by tag
      and digest (`node:24-alpine@sha256:…`), so a rebuild cannot pick up a different image unseen;
      Dependabot proposes the new digest.
    - **Seed menus:** the default footer gets **Contact us** and **Submit a game** (both built in Phase 6).
    - **Dead code:** the unused `GridSkeleton` of the website goes.
    - **Docs:** the production HSTS check is the outside header test (already run by `pnpm prod:check`), not
      "no automated test"; [../conventions.md](../conventions.md)'s example uses the real error codes.
  - **Where:** `.github/`, `infrastructure/docker`, `docker-compose.prod.yml`,
    `packages/database/src/seed/navigation.ts`, `apps/web/components/page-skeleton.tsx`, `kyp/`.
  - **Depends on:** —
  - **Done when:** each item is in place and its doc says so.
  - **Tests:** a unit test that every `FROM` and outside `image:` names a digest
    (`scripts`); the seed integration test lists the two new footer links; the website unit suite
    without `GridSkeleton`; `pnpm kyp:check-links`; the Dependabot file checked by CI's YAML lint (or a
    unit test that parses it).
  - **Built (2026-12-18):** `.github/dependabot.yml` (npm, GitHub Actions, Docker, Docker Compose; weekly,
    minor and patch grouped; never merged automatically) and
    [decision 0037](../decisions/0037-dependency-update-pull-requests.md), with Dependabot in
    [../tech-stack.md](../tech-stack.md). The six Dockerfiles name their base images in `FROM` lines by tag
    and digest (the `NODE_IMAGE`, `GO_IMAGE` and `POSTGRES_IMAGE` arguments are gone, as Dependabot updates
    `FROM` lines only); `docker-compose.prod.yml` and the check overlays name nginx, PostgreSQL, Valkey,
    Garage, ClamAV and Mailpit the same way; the development `docker-compose.yml` keeps tags.
    `infrastructure/docker/pinned-images.sh` prints the pinned list, which the CI, deploy and release-stack
    pull steps now read; the backup check's stand-in store takes the stack's pinned Garage
    (`pinnedImageOf`). The seed's Company footer has **Contact us** (`/contact-us`) and **Submit a game**
    (`/submit-game`); it runs only on a database with no menus, so an existing site is not changed.
    `GridSkeleton` and its test are removed (FE-0013 has a dated note). The admin security doc's HSTS row
    now names the outside header test that `pnpm prod:check` runs; [../conventions.md](../conventions.md)'s
    example uses `NOT_FOUND` and `BusinessRuleError('GAME_NOT_READY')`, as the code does.
  - **Tests (passed, 2026-12-18):** `scripts/src/docker/pinned-images.test.ts` (5: every outside image
    pinned, the shell list equals the files, the Garage lookup) and `scripts/src/repository/dependabot.test.ts`
    (4) in the whole scripts unit suite (24 files, 184 tests); `packages/database`
    `seed.integration.test.ts` (15, with the Company footer's four links); `apps/web` type-check after the
    removal; `docker buildx build --check` on the six Dockerfiles (no warnings), the API image's base stage
    built from the pinned Node image, and the three pinned base images pulled by digest;
    `pnpm kyp:check-links`. The full image builds and the production-stack check run in CI.
  - **Follow-up (2026-12-18):** CI's first run with the pinned images failed two jobs. The Trivy scan found
    busybox CVE-2026-124747 (HIGH, fixed in Alpine `1.38.0-r12`) in the newest `node:24-alpine`, which no
    rebuilt Node image fixes yet: each runtime stage now runs `apk upgrade --no-cache` first (decision 0037,
    note). The website's six phone gallery pictures grew 44 px, since the footer's Company column has one
    more link (Contact us; Submit a game is hidden there because submissions are closed in the test data):
    they were replaced by the pictures CI drew.
    **Tests (passed, 2026-12-18):** a sixth test in `pinned-images.test.ts` (every runtime stage upgrades its
    Alpine packages; it fails on the previous Dockerfiles); `docker buildx build --check` on the six
    Dockerfiles. This container cannot reach Alpine's mirror, so the image builds and the Trivy scan are
    checked by CI: run 50218451956 (commit `16effcd`) passed every job, and Trivy found nothing in the six
    images.
  - **Follow-up (2026-12-18, the first Dependabot run):** Dependabot opened seven pull requests, one of them
    `node:25-alpine` (not long-term support, and not the Node 24 of [../tech-stack.md](../tech-stack.md)). The
    docker and docker-compose entries now ignore major versions of images (decision 0037, second note); the
    pull requests themselves are left to the owner to review, merge or close.
    **Tests (passed, 2026-12-18):** a fifth test in `scripts/src/repository/dependabot.test.ts` (both image
    entries ignore major versions; it fails on the previous file).

- [x] **P8-PL-15 — Every host one label under `zappyo.games` (decision 0039)**
  - **Do:** The owner keeps Cloudflare's free plan, with no second domain and no paid certificate
    (2026-12-19). Move the game and preview hosts from `{gameKey}.play.zappyo.games` to
    `{gameKey}.zappyo.games` (the game's key, not its slug), and staging from `*.staging.zappyo.games` to
    `staging.zappyo.games` and `staging-{www,admin,assets,uploads}.zappyo.games`, with staging game keys
    starting with `s` and production ones with `g` so one free Origin Rule routes staging. Write the
    Cloudflare setup (wildcard DNS, Universal SSL, Full strict with one origin certificate, rules by first
    letter). Verify HTTPS, wildcard routing and isolation between games and the platform before any
    deployment, and update the architecture and deployment docs.
  - **Where:** `apps/api` (`GAME_KEY_PREFIX`), `docker-compose.prod.yml`,
    `infrastructure/production/production.env.example`, `infrastructure/proxy/production/zappyo.conf.template`,
    `scripts/src/prod-check`, `scripts/src/backup-check`, `scripts/src/release-stack`, `scripts/src/proxy`,
    `tests/outside-access`, `tests/e2e/scenarios/05-…`, `.github/workflows/deploy.yml`,
    `infrastructure/cloudflare/README.md`, `kyp/`.
  - **Depends on:** P8-PL-04, P8-PL-05, P8-PL-09.
  - **Done when:** the production template answers exactly the one-label hosts of each stack; the
    production-stack check passes with a certificate for `domain` and `*.domain` only, including the new
    isolation checks; the docs describe the new names.
  - **Tests:** `generateGameKey` with a prefix and `GAME_KEY_PREFIX` config tests (`apps/api`);
    `scripts/src/proxy/production-hosts.test.ts` (which server block answers each name, production and
    staging values; no production name starts with `s`); `hostsOf` and the certificate names
    (`scripts/src/prod-check/plan.test.ts`); the outside-access target for production and staging
    (`target.test.ts`); `tests/outside-access/src/game-isolation.outside.test.ts` and the `__Host-` cookie
    check in `player-access.outside.test.ts`, run by `pnpm prod:check` (CI's "Production stack check").
  - **Built (2026-12-19):** the API makes keys
    starting with `GAME_KEY_PREFIX` (default `g`) for games, drafts and submission previews; the Compose file
    reads `ZAPPYO_SITE_HOST`, `ZAPPYO_HOST_PREFIX` and `GAME_KEY_PREFIX`, and `GAME_DOMAIN` is
    `ZAPPYO_DOMAIN`; the production proxy's named hosts use the prefix and its game and preview patterns
    are `{GAME_KEY_PREFIX}[a-z0-9]{3,31}` directly under the domain, so deeper names are refused at the
    handshake; the check's test certificate names `zappyo.test` and `*.zappyo.test` only; the check and
    backup-check fixtures and scenario 5 use `g` keys; the deploy workflow runs the outside checks with
    staging's names. Docs: [decision 0039](../decisions/0039-game-hosts-one-label-under-zappyo-games.md)
    (0016 superseded in part, 0038 points 3 and 18 noted), [../architecture.md](../architecture.md)
    section 2, [../deployment.md](../deployment.md) sections 2, 4, 5 and 14,
    [../security.md](../security.md) sections 9.3, 9.6 and 9.7,
    [../../infrastructure/cloudflare/README.md](../../infrastructure/cloudflare/README.md) rewritten,
    [../owner-launch-steps.md](../owner-launch-steps.md) 2.3 and 4, the root README (open question 10
    removed, answer recorded).
  - **Tests (passed, 2026-12-19), locally:** `apps/api` unit suite (75 files, 762 tests) and the CSRF and
    games integration tests (7 files, 144); the worker unit suite (36 files, 386) and
    `disable-game-origin.integration.test.ts` (5); `scripts` (27 files, 233, with the 32 new host cases);
    `tests/outside-access` unit tests (8) and type check; `packages/game-adapters` (537), `packages/storage`
    (41), `apps/web` (1051), `apps/admin` (2042), `infrastructure/migrate` (34); type check and lint of every
    workspace; Prettier. By hand: the real `nginx:1.30-alpine` with the production template, filled with
    production and then staging values, behind a test certificate for `zappyo.games` and `*.zappyo.games`:
    every named, game and preview host completed a verified TLS handshake; a game host answered `404` to
    `/` and `/api/v1/settings` and a preview host `403`; `g….play.zappyo.games`, `admin.g….zappyo.games` and
    the other stack's names were refused at the handshake. Not run here: `pnpm prod:check`, because this
    container cannot reach Alpine's package mirror to build the images (`apk upgrade` exits 99); it runs in
    CI.
  - **Tests (passed, 2026-12-19), in CI:** run 50494790523 (commit `83a4180`), job "Production stack check":
    the stack served with a certificate for `zappyo.test` and `*.zappyo.test` only;
    `game-isolation.outside.test.ts` 16 of 16, the other outside checks 173 passed (the player file skipped in
    that run, as designed), then `player-access.outside.test.ts` with registered players 5 of 5 (the
    `__Host-` cookie check included), plain HTTP and the game-file headers through the proxy. The release
    stack scenarios (with scenario 5's `g` key) passed in the same run. Its one failed job, the admin
    panel's Chromium tests, was `security-review.spec.ts` sending a contact message: `429` three times, from
    the shared 300-a-minute public limit that the parallel tests fill from one address, which the helper did
    not clear. `apps/admin/tests/support/inbox.ts` now clears it too; `security-review.spec.ts` and
    `inboxes.spec.ts` pass locally on Desktop Chromium (10 tests).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit / Integration | Regression tests for every security and performance finding | Vitest |
| End-to-end | All 23 scenarios on the production stack built from the release images, all browsers and viewports; a smoke set on staging | Playwright |
| Performance | Core Web Vitals gate; load test | Lighthouse CI, load-test scripts |
| Security | Row-by-row review, manual attack attempts, dependency audit, secret scan | — |
| Operations | Deploy, rollback, backup restore, disaster-recovery rehearsal, alert tests | — |

## Exit criteria — Phase 8 is done when

- [ ] All steps in this plan and the three area plans are ticked.
- [ ] The launch checklist in [../deployment.md](../deployment.md#14-launch-checklist) is fully ticked.
- [ ] A restore and a rollback have each been done successfully at least once.
- [ ] No high-severity security finding is open.
- [ ] The final status report lists every feature as implemented, tested or blocked — honestly.

## Docs to update when this plan is finished

- [../deployment.md](../deployment.md) (real values, runbooks, measured capacity),
  [../security.md](../security.md) (review results), [../tech-stack.md](../tech-stack.md) (monitoring tools,
  proxy), [../getting-started.md](../getting-started.md), [../README.md](../README.md), [README.md](./README.md).

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P8-PL-02 and everything after it | Hosting choice and the server, from the owner; the Cloudflare account (free plan; the game-host certificate is the free Universal one since [decision 0039](../decisions/0039-game-hosts-one-label-under-zappyo-games.md)); the Turnstile production keys. The owner's own steps are in [../owner-launch-steps.md](../owner-launch-steps.md) | 2026-12-04 |
| Launch checklist: policy pages | The owner delegated the policy text to the team: the pages are written (P8-BE-19, 2026-12-19), with `[OWNER: …]` placeholders for the facts only the owner knows. Pages with legal weight are published only after a professional legal review, decided on 2026-12-05 and done before launch (scope in `kyp/security.md` section 6). | 2026-12-04 |
| Launch checklist: real ads | Not at launch: the owner launches without ads and applies to the networks after launch (decision 0038 point 17) | 2026-12-04 |
| P8-PL-08: the test error in the tracker, the alert rules and their delivery, each alert on staging | The owner's Sentry project and DSN (`SENTRY_DSN`, production only: decision 0038 point 11), and where alerts go; staging (P8-PL-04) | 2026-12-17 |
| P8-PL-08: source-map upload from CI | The Sentry project and its upload token (a CI secret) | 2026-12-17 |
| P8-PL-04: running the stack on staging, the header test and the outside checks against the real hosts | The real server (P8-PL-02, P8-PL-03). Everything else is built and passes `pnpm prod:check` | 2026-12-17 |
| P8-PL-03: the setup script on a real (throwaway) server, the block storage mount, and a port scan from outside showing only SSH, with 80 and 443 answering through Cloudflare only | The server (P8-PL-02). The script passes ShellCheck and two runs in Ubuntu 24.04 containers | 2026-12-17 |
| P8-PL-05: the Cloudflare dashboard (DNS, TLS, origin certificates, cache, compression, firewall rules), the zone id and purge token on the server, the cache-status checks and a real purge | The owner's Cloudflare account and zone, and the server. Every setting is written in `infrastructure/cloudflare/README.md`; the purge is built and tested against a stand-in | 2026-12-17 |
| P8-PL-06: the first push to GHCR and deploy over SSH, a harmless change through the whole pipeline, a broken image rolled back on staging, a release tag to production | The server, the four `DEPLOY_SSH_*` repository secrets and the variable `DEPLOY_PUBLISH_IMAGES=true` (until then the deploy jobs are skipped). The branch rule on `main` is set (2026-12-20) | 2026-12-17 |
| P8-PL-07: a backup to a real off-server store and a restore | Not used at launch: the owner chose no backups ([../decisions/0038-owner-launch-answers.md](../decisions/0038-owner-launch-answers.md) point 4). The backup image stays built and tested in CI | 2026-12-19 |
| P8-PL-10: the load test on staging at the owner's target (500 active players, 50,000 visits a day, 1,000 connections at once; decision 0038 point 6), with large builds processed at the same time | Staging (P8-PL-04). `tests/load/launch-target.js` runs the target; checked locally at 5 % scale (2026-12-19) | 2026-12-17 |
| P8-PL-09: the review against the deployed staging hosts (the outside header and access checks on the real website, admin, game, upload and assets hosts, behind Cloudflare) | Staging (P8-PL-04). Everything else in the review is done locally and in CI ([../security.md](../security.md) section 9) | 2026-12-17 |
| P8-PL-12: the timed disaster-recovery rehearsal | Not used at launch: there are no backups to restore from (decision 0038 point 4) | 2026-12-19 |
| P8-PL-12 and P8-BE-13: each runbook in `kyp/runbooks.md` followed once on staging by someone who did not write it | Staging (P8-PL-04) and the second person, after launch (decision 0038 point 15); the runbooks are written and checked against the code by unit tests | 2026-12-17 |
| P8-PL-11: the first green nightly run of the scenarios on the release images and the admin panel's other projects | A run of `nightly.yml` in CI (the jobs are built; the release images cannot be built on the build computer) | 2026-12-17 |
| P8-PL-11: the read-only smoke set against staging | Staging (P8-PL-04); it runs from `deploy.yml` after each staging deploy | 2026-12-17 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: hosting is decided after the build; Gmail for email; policy text is written by the team. |
| 2026-12-05 | Recorded the owner's answers of 2026-12-05: games under `play.zappyo.games` (decision 0016) — certificate, protection tests and the Public Suffix List application added; the professional legal review is decided and booked in P8-PL-02. |
| 2026-12-05 | P8-PL-11 also adds the nightly CI run and the website's own tests on the other browsers (found missing in the Phase 1 review, P1-PL-11). |
| 2026-12-06 | P8-PL-04 also sets up the upload host for browser uploads (found in the Phase 2 review, P2-PL-01). |
| 2026-12-06 | P8-PL-04's header test is the one built in P2-PL-04; how to point it at staging is in its test step. |
| 2026-12-17 | P7-PL-04: checked against the code after Phase 7; added "Checked against the code" (what exists), "Open questions for the owner (P8-PL-01)" and "Choices for the team at P8-PL-01", and a check line on every step. Corrected: P8-PL-02 also asks whether the domain is registered and for the Turnstile keys and a Cloudflare purge token; P8-PL-04 adds Redis's password and persistence, refusing `/api/internal/…` and `/api/health/…`, the visitor's real address behind Cloudflare and a way to run migrations; P8-PL-05 adds the edge purge of `disable-game-origin`; P8-PL-11 runs the full scenarios on the release images with test settings (production refuses the test switches) and a smoke set on staging, and adds a blog page and JavaScript budgets to Lighthouse (decision 0024). No step ticked; the status stays Not started. |
| 2026-12-17 | P8-PL-01: reviewed at phase start. Owner answers taken (hosting later, staging on the same server, hosted Sentry, uptime later); team choices and the launch list settled in decision 0031. Status In progress. |
| 2026-12-17 | P8-PL-08 code side built and tested locally (not ticked): `@zappyo/monitoring` with Sentry 11.27.0 and one scrubber (BE-0040), reports from all four apps, the website's browser SDK after consent and its CSP reports to our API (FE-0032), the `check-operations-health` job (BE-0041). Blocked rows added for the Sentry project and DSN, source-map upload and the uptime checker. |
| 2026-12-17 | P8-PL-04 built up to the server: `docker-compose.prod.yml`, the `migrate` image (BE-0036), the production proxy, `pnpm prod:check` and the CI jobs "Production stack check" and "Image scan (Trivy)" (BE-0037). Not ticked: it waits for staging (Blocked row added). |
| 2026-12-17 | The production stack and error monitoring merged on main (6da245d); CI green on all 12 jobs (run 50024975826), the first green run of "Production stack check" and "Image scan (Trivy)". P8-PL-08 lists what `docker-compose.prod.yml` does not wire yet. |
| 2026-12-17 | P8-PL-03, P8-PL-05 and P8-PL-06 built up to the server ([decision 0032](../decisions/0032-deploy-and-rollback-on-one-server.md)): the server setup script, the Cloudflare setup notes and the worker's edge purge, the deploy workflow to GHCR, staging and production with the server's deploy and rollback script (tested on the production-stack check), ShellCheck in CI, and the runbooks "Set up a server", "Deploy a release" and "Roll back a release". P8-PL-08: the certificate is mounted into the worker and `SENTRY_RELEASE` is built in. None ticked: Blocked rows added for the server, Cloudflare and the deploy secrets. |
| 2026-12-17 | Deploy work merged on main. Image publishing to GHCR now also waits for the repository variable `DEPLOY_PUBLISH_IMAGES=true` (decision 0032 point 6, runbook "Set up a server"), so no images fill the private registry before a server exists. |
| 2026-12-17 | P8-PL-07 built up to the owner's store ([decision 0033](../decisions/0033-backups-from-one-container.md)), not ticked: the backup image and script, the `backup` service and its Garage key, the systemd timer, the pre-deploy dump through `deploy.sh` (which now treats `backup` as a sixth release image), the marker wired into the worker (P8-PL-08), `pnpm backup:check` in CI, the runbook "Restore a backup". Blocked row added for the real store, the timer on the server and a restore onto a throwaway server. |
| 2026-12-17 | CI run 50043766484 on the backups work: the image scan found HIGH issues in the age and rclone release binaries (Go 1.27.0, old x/net), and the backup check could not read its test key in CI (no capabilities, file owned by the runner). Both tools are now built from source with Go 1.27.5 (decision 0033 point 1); the check's throwaway key is readable inside its private folder. |
| 2026-12-17 | P8-PL-11: part done by the website plan (P8-FE-02, P8-FE-05): the Lighthouse gates and JavaScript budget (FE-0033) and `.github/workflows/nightly.yml` with the website's tests on Firefox, WebKit and Phone WebKit. |
| 2026-12-17 | P8-PL-10 built locally, not ticked: k6 scripts in `tests/load/`, a local baseline and the first bottleneck (`backend/performance.md` section 6, `deployment.md` section 13). k6 added to `tech-stack.md`. Blocked row for the staging run. |
| 2026-12-17 | P8-PL-12 runbooks written, not ticked (with P8-BE-13): `kyp/runbooks.md` now has every runbook this step and P8-BE-13 list, checked against the code and kept honest by three unit tests; `deployment.md` links them. Blocked rows added for the timed recovery rehearsal on a real server and the walk-through of each runbook by a second person on staging. |
| 2026-12-17 | P8-PL-11 CI part built, not ticked ([decision 0034](../decisions/0034-scenarios-on-the-release-images.md)): `pnpm release-stack` and `check/compose.e2e.yml` run the release images with test settings; the e2e config and fixtures can point at running servers; `nightly.yml` runs the admin panel's other projects and every end-to-end suite on every project against the release stack; the read-only smoke set runs after each staging deploy. Blocked rows for the first green nightly run and staging. |
| 2026-12-17 | P8-PL-09 security review built locally, not ticked: `security.md` section 9 records every protection with its code and test, the hand attacks (new hostile game test on all five browsers), decision 0016's rules, each host's policy, the audit and secret scan. Fixed: SQL and `document.domain` lint rule, player-session test on every admin route, cookie and game-host cookie tests, the outside header check. Blocked rows for staging, the Public Suffix List and finding F4. |
| 2026-12-17 | P8-PL-11: the first nightly run (50062949316) failed in three jobs, fixed. The release-image job built only the scenarios' own packages, so the website's test helpers could not load `@zappyo/ad-providers`; it now also builds the website's and admin panel's packages, and `pnpm release-stack up` says to. The website's link-policy test (FE-0034) relied on a game another spec had put on the homepage, which Firefox and WebKit runs may not have; it now publishes its own game and starts from its category page. Also: the `deploy.sh` unit tests run with a 30-second limit, after one passed 5 seconds on a busy CI runner. Still not ticked: needs a green nightly run and staging. |
| 2026-12-17 | P8-PL-11: the second nightly run (50069130485) ran the scenarios on the release images to the end: 271 failed, almost all for one production bug. The proxy refused every browser upload to `uploads.<domain>` with a `404`, because its unsafe-path rule (`game-maps.inc.template`) read the whole `$request_uri`, and a signed address carries `%2F` in `X-Amz-Credential`. The rule now reads the path only (tried in nginx: the unsafe paths still refused, the signed address let through; the proxy tests, 66 passed), and `storage-access.outside.test.ts` checks the upload preflight for the admin origin and that a signed-style `PUT` reaches Garage (`403`), so `pnpm prod:check` catches it from now on. Two test fixes for HTTPS on the stack: the website helper posts `/internal/revalidate` to `E2E_WEB_INTERNAL_URL`, and the tests read the admin cookie as `__Host-zappyo_admin` over https (`ADMIN_SESSION_COOKIE`). |
| 2026-12-17 | CI run 50097372650 on the proxy fix: the new outside check got Garage's `400` for the made-up signature, not `403`; it now accepts either and checks that the answer is Garage's S3 error, not the proxy's page. The scenario job stopped at its 25-minute limit with 3 tests not run (earlier green runs took 20 and 24 minutes): the limit is now 32 minutes and the job's 50. The role matrix's signed-out test (about 300 requests) is marked slow after it ran past 30 seconds on Firefox. |
| 2026-12-17 | P8-PL-11: the third nightly run (50097391870, on the proxy fix) ran the scenarios on the release images with uploads working: 310 passed, 5 failed, all one test. Scenario 1's check that the API refuses a session without the permission asked the API at its own `127.0.0.1` door, where the browser does not send the admin's host-only, `Secure` cookie, so it got `401`, not `403`. It now asks through the admin origin's `/api` path, as the panel does. The 26 tests that did not run were the site-wide project, which waits for the browser projects. |
| 2026-12-17 | P8-AD-10 and P8-PL-11: the admin suite's first nightly run on the release images found a production bug: the upload host let only `PUT` and `OPTIONS` through, so a reviewer's signed download of a submission file was refused with `405`. It now passes a `GET` or `HEAD` that carries a signature (Garage checks it), with `sandbox` and `no-store` added. The admin's gallery stays shut on the release stack, since the proxy refuses `/internal/*`, and its tests skip themselves there ([decision 0036](../decisions/0036-release-stack-gallery-and-signed-downloads.md), replacing 0035 point 1). |
| 2026-12-17 | P8-PL-11: the nightly run 50110265363 (commit `1157940`) passed the scenarios on the release images on every project, and every nightly job against servers started from source. The admin panel's release-image jobs each had one failure left: the signed-out role-matrix test visited the development-only gallery, which the proxy answers with its own 404 there; it now leaves the gallery out where the gallery cannot be reached (decision 0036). |
| 2026-12-17 | P8-PL-11: both release-image suites are now green in CI: the scenarios (nightly run 50110265363) and the admin suite (nightly run 50118982428, P8-AD-10 ticked). The step stays open for the smoke set on staging (Blocked). |
| 2026-12-18 | Added P8-PL-14 (maintenance follow-ups: Dependabot, base images by digest, the seed footer links, `GridSkeleton` removed, two doc fixes), and the follow-up steps P8-BE-15, P8-AD-11, P8-AD-12 and P8-AD-13 in the area plans. |
| 2026-12-18 | P8-PL-14 ticked: Dependabot ([decision 0037](../decisions/0037-dependency-update-pull-requests.md)), outside images pinned by digest with one list for the CI pulls, the seed footer's Contact us and Submit a game, `GridSkeleton` removed, the HSTS row and the conventions example corrected. |
| 2026-12-18 | P8-PL-14 follow-up: the release images' runtime stages run `apk upgrade --no-cache` (Trivy found a busybox advisory that no Node image fixes yet; decision 0037, note), and the phone gallery pictures were redrawn for the longer footer. |
| 2026-12-18 | P8-PL-14: CI green on `16effcd` (run 50218451956, Trivy clean). Dependabot's first run proposed `node:25-alpine`; image entries now ignore major versions, which are planned with a decision record (decision 0037, second note). |
| 2026-12-19 | Added the follow-ups that need nothing from the owner: P8-BE-16 and P8-BE-17, P8-FE-11 and P8-FE-12, P8-AD-14 to P8-AD-16 in the area plans (the accent setting, cross-origin isolation verified, separate database users, the guide pictures). |
| 2026-12-19 | P8-BE-16, P8-FE-11 and P8-AD-14 ticked: the site accent. Admins choose purple, coral, blue, violet or green in General settings; the website sets it as `data-accent` on every page. |
| 2026-12-19 | Area plans: P8-FE-12 (cross-origin isolated games, verified with a threaded test game in the five browser projects, [FE-0035](../frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md)) and P8-AD-15 (the isolation hint) done and ticked. |
| 2026-12-19 | Area plan: P8-BE-17 ticked: the API and worker connect as `zappyo_app`, which can read and write rows but not change tables; the migrate step creates it and needs `POSTGRES_APP_PASSWORD` on every server ([BE-0044](../backend/decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)). P8-FE-12 fix: the production media host no longer sends `Cross-Origin-Resource-Policy` twice. |
| 2026-12-19 | The owner's launch answers recorded ([decision 0038](../decisions/0038-owner-launch-answers.md)): Cloudflare free plan (the game-host certificate is still the owner's choice, README open question 10), no backups, no uptime service, Cookiebot, F4 accepted, Gmail SMTP, Sentry in production only, launch without ads, second person's checks after launch. Blocked rows for P8-PL-07, P8-PL-08 (uptime), P8-PL-09 (F4) and P8-PL-12 rewritten or removed; `deployment.md` sections 5, 10, 11, 12 and 14 updated; the owner's hand steps in [../owner-launch-steps.md](../owner-launch-steps.md). |
| 2026-12-19 | P8-PL-10: `tests/load/launch-target.js` runs the owner's target; checked at 5 % scale locally; `public-reads.js` reads a list when the catalogue has no tags. Still waits for staging. |
| 2026-12-19 | The six Dependabot pull requests reviewed: all safe to merge after `@dependabot rebase`; the owner merges them (decision 0037). The branch rule on `main` could not be set from here (the proxy refuses the rulesets API), so it is an owner step. |
| 2026-12-19 | Area plan: P8-BE-19 ticked (owner's answer 21): the policy pages are written in full, from a review of comparable game sites' legal pages and the code, with `[OWNER: …]` placeholders for the legal name, address, country, contact email, minimum age, governing law, courts, hosting provider, EU and UK representative and copyright agent. The lawyer's review is still needed before the six legal pages are published. |
| 2026-12-19 | Area plans: Cookiebot built as the consent tool (owner's answer 9): P8-BE-18, P8-FE-13 and P8-AD-17 ticked ([FE-0036](../frontend/decisions/FE-0036-cookiebot-consent-adapter.md)). Works with ads switched off. The owner's Cookiebot account and Domain Group ID are steps in [../owner-launch-steps.md](../owner-launch-steps.md) section 3.1. |
| 2026-12-19 | P8-PL-15 added and built (owner's choice: no second domain, no paid certificate; games by ID): every host one label under `zappyo.games`, staging `staging.`/`staging-…` with `s` game keys, the Cloudflare setup rewritten for the free plan, new isolation checks; decision 0039 supersedes the `play.` level and the Public Suffix List entry of decision 0016, whose blocked row is removed. Ticked after CI's production stack check. |
| 2026-12-19 | P8-PL-15 ticked: CI run 50494790523 passed the production stack check with the new isolation checks; the admin test helper for public posts also clears the shared public per-minute limit (a `429` in that run's admin Chromium job). |
| 2026-12-20 | The owner set the branch rule on `main` and asked the team to merge the Dependabot pull requests (decision 0037, dated note). Pull request 7 merged with every check green (nginx 1.31, Mailpit 1.35.1; `tech-stack.md` and `deployment.md` updated); 1, 2, 3, 4 and 6 brought up to date with `main` and merged once their checks are green. |
| 2026-12-20 | All six Dependabot pull requests merged (1, 2, 3, 4, 6 and 7), each a squash merge with every required check green on the current `main`; 6 needed one re-run of its scenarios job (a Phone WebKit analytics report showed its error state twice; the same test passed on every browser in 1's run on the same Node 24.24.0). The branch rule on `main` is set, so it no longer blocks P8-PL-06. |
| 2026-12-27 | A new high advisory in `mysql2` (GHSA-f763-mv98-7rv9, pinned by Prisma's command line, unused here) turned the dependency audit red; 3.27.0 is set under `overrides` (`security.md` section 9.5). |
