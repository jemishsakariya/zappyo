# Phase 8 — Production Hardening · Platform overview

| | |
|---|---|
| **Status** | Not started |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phases 1–7 done (blocked ad items excepted) |
| **Last updated** | 2026-12-05 |

## Goal

At the end of Phase 8 Zappyo is live and safe to operate: a production server and a staging copy exist,
deploys are automated and reversible, backups are running and a restore has been tested, monitoring and
alerts are on, a security review and a load test are done, all 23 end-to-end scenarios pass on staging, and
the launch checklist is complete.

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

## Steps

- [ ] **P8-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 8 plans against the finished code and correct them. Walk through every
    `Blocked` item in every earlier plan and decide: unblock now, or launch without it and say so.
  - **Where:** `kyp/plans/`, area `plans/` folders.
  - **Depends on:** Phases 1–7.
  - **Done when:** each plan's change log has a "reviewed at phase start" line and there is one list of what
    launches and what does not.
  - **Tests:** none (documentation step).

- [ ] **P8-PL-02 — Collect the owner's inputs**
  - **Do:** Confirm the domains (`zappyo.games`; games under `play.zappyo.games`), and get the hosting
    provider and server size, the Cloudflare account (with a certificate for `*.play.zappyo.games`), the
    Gmail address and app password for email, and off-server backup storage. Book the professional legal
    review of the policy pages (decided 2026-12-05; scope in [../security.md](../security.md) section 6).
  - **Where:** [../README.md](../README.md) open questions; [../deployment.md](../deployment.md).
  - **Depends on:** the owner.
  - **Done when:** every open question needed for launch is answered and recorded.
  - **Tests:** none (outside dependency).

- [ ] **P8-PL-03 — Provision and harden the server**
  - **Do:** Write a repeatable setup script: create a non-root deploy user, SSH keys only, firewall allowing
    80/443 from Cloudflare addresses only, automatic security updates, Docker, attached block storage
    mounted for Garage data, time sync, log rotation.
  - **Where:** `infrastructure/`, `scripts/`.
  - **Depends on:** P8-PL-02.
  - **Done when:** a fresh server reaches the ready state by running the script, with no manual steps left
    undocumented.
  - **Tests:** run the script on a throwaway server; a port scan from outside shows only 80 and 443.

- [ ] **P8-PL-04 — Production Compose stack and proxy**
  - **Do:** Write `docker-compose.prod.yml` with resource limits, restart policies, health checks,
    read-only file systems where possible and private networking for the data stores. Write the production
    proxy config for all host types with TLS, the game header table and the security headers, including
    the upload host for browser uploads to storage (`STORAGE_PUBLIC_ENDPOINT`, added in P2-PL-01) and the
    quarantine bucket's CORS rule for the production origins.
  - **Where:** `docker-compose.prod.yml`, `infrastructure/proxy/`.
  - **Depends on:** P8-PL-03.
  - **Done when:** the stack runs on staging and every host type answers correctly.
  - **Tests:** the automated header test from Phase 2 run against staging (publish
    `game-header-samples.zip`, then run `infrastructure/proxy/test/game-headers.integration.test.ts` with
    `GAME_HEADERS_TEST_BASE_URL` set to its build folder); a security-header check for each
    host type; PostgreSQL, Redis and Garage unreachable from outside the server.

- [ ] **P8-PL-05 — Cloudflare configuration**
  - **Do:** Configure DNS (including the game wildcard), TLS in full strict mode with an origin
    certificate, the cache rules and the firewall rules from [../deployment.md](../deployment.md#5-cloudflare),
    and write them down so they can be recreated.
  - **Where:** Cloudflare; documented in `infrastructure/` and [../deployment.md](../deployment.md).
  - **Depends on:** P8-PL-02, P8-PL-04.
  - **Done when:** game files are served from Cloudflare's cache, `/api/*` and admin are never cached, and
    preview hosts bypass the cache.
  - **Tests:** scripted requests check the cache status header for a game file (hit on the second request),
    an API call (never cached) and a preview URL (bypass); a pre-compressed Unity file arrives with the
    right encoding and is not compressed twice.

- [ ] **P8-PL-06 — Deployment pipeline**
  - **Do:** Extend CI: on merge to `main`, build images tagged with the commit, push to a registry, deploy
    to staging, run migrations, run the full end-to-end suite. On a release tag, deploy the same images to
    production with health checks and automatic rollback on failure.
  - **Where:** `.github/workflows/`.
  - **Depends on:** P8-PL-04.
  - **Done when:** a merge reaches staging without manual steps, and a release reaches production with one action.
  - **Tests:** deploy a harmless change through the whole pipeline; deploy a deliberately broken image to
    staging and confirm the rollback happens.

- [ ] **P8-PL-07 — Backups and restore**
  - **Do:** Schedule daily encrypted PostgreSQL dumps and Garage bucket syncs to off-server storage with the
    retention in [../deployment.md](../deployment.md#11-backups). Write the restore procedure. Alert when a
    backup fails or is older than expected.
  - **Where:** `infrastructure/backup/`, runbook in [../deployment.md](../deployment.md).
  - **Depends on:** P8-PL-04.
  - **Done when:** backups run on schedule and a full restore to a clean server has succeeded.
  - **Tests:** restore the latest backup onto a throwaway server, start the stack, and run the smoke tests;
    confirm a published game plays from restored files.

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

- [ ] **P8-PL-10 — Load test**
  - **Do:** Script realistic traffic against staging: homepage, category, search, game page, analytics
    events, and several large uploads being processed at once. Find the first bottleneck; fix what is cheap;
    write down the measured capacity and the next scaling step.
  - **Where:** `tests/load/`, results in [../deployment.md](../deployment.md).
  - **Depends on:** P8-PL-04, P8-PL-05.
  - **Done when:** the site meets its response-time targets at the agreed traffic level, and game
    processing does not slow page responses.
  - **Tests:** the load test itself, kept in the repository so it can be rerun.

- [ ] **P8-PL-11 — Full end-to-end run and quality gates on staging**
  - **Do:** Run all 23 scenarios on staging on every browser and mobile viewport. Turn the Lighthouse
    report into a hard gate at the Core Web Vitals targets. Run the full accessibility check. Add a
    nightly CI run of every browser suite on every project, including the website's own tests on
    Firefox, WebKit and Phone WebKit, which pull requests skip ([../testing.md](../testing.md) section 8;
    those browsers need their own screenshot baselines).
  - **Where:** `tests/e2e/`, `.github/workflows/`.
  - **Depends on:** P8-PL-06 and the area hardening plans.
  - **Done when:** everything passes, or each failure is a known `Blocked` item with a written reason.
  - **Tests:** the full suite.

- [ ] **P8-PL-12 — Disaster-recovery rehearsal and runbooks**
  - **Do:** Rehearse the recovery outline in [../deployment.md](../deployment.md#12-disaster-recovery) from
    nothing to a working site and time it. Write the runbooks: deploy, roll back, restore, rotate a secret,
    disable a game in an emergency, switch off all ads, handle a suspected admin account theft.
  - **Where:** [../deployment.md](../deployment.md), [../security.md](../security.md).
  - **Depends on:** P8-PL-07.
  - **Done when:** the rehearsal meets the recovery targets and each runbook has been followed once by
    someone who did not write it.
  - **Tests:** the rehearsal.

- [ ] **P8-PL-13 — Launch**
  - **Do:** Complete the launch checklist in [../deployment.md](../deployment.md#14-launch-checklist).
    Deploy to production. Submit the sitemap. Watch logs, errors and alerts closely for the first days.
    Update `kyp` to say the site is live.
  - **Where:** production; `kyp/`.
  - **Depends on:** every other step.
  - **Done when:** the checklist is fully ticked and the site is serving real visitors.
  - **Tests:** production smoke tests after deploy; the header test against production.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit / Integration | Regression tests for every security and performance finding | Vitest |
| End-to-end | All 23 scenarios on staging, all browsers and viewports | Playwright |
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
| P8-PL-02 and everything after it | Hosting choice, Cloudflare account, backup storage from the owner (the domains are decided) | 2026-12-04 |
| Launch checklist: policy pages | The owner delegated the policy text to the team: we write these pages from standard practice for a games site with ads. Pages with legal weight are published only after a professional legal review, decided on 2026-12-05 and done before launch (scope in `kyp/security.md` section 6). | 2026-12-04 |
| Launch checklist: real ads | Provider approval (the site can launch without ads) | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: hosting is decided after the build; Gmail for email; policy text is written by the team. |
| 2026-12-05 | Recorded the owner's answers of 2026-12-05: games under `play.zappyo.games` (decision 0016) — certificate, protection tests and the Public Suffix List application added; the professional legal review is decided and booked in P8-PL-02. |
| 2026-12-05 | P8-PL-11 also adds the nightly CI run and the website's own tests on the other browsers (found missing in the Phase 1 review, P1-PL-11). |
| 2026-12-06 | P8-PL-04 also sets up the upload host for browser uploads (found in the Phase 2 review, P2-PL-01). |
| 2026-12-06 | P8-PL-04's header test is the one built in P2-PL-04; how to point it at staging is in its test step. |
