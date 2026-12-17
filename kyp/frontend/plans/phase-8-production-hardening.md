# Phase 8 — Production Hardening · Frontend

| | |
|---|---|
| **Status** | In progress |
| **Area** | Frontend |
| **Depends on** | Frontend Phases 1 to 7 done. A production-like environment from the Phase 8 overview plan (real domains or staging domains, CDN in front). |
| **Last updated** | 2026-12-17 |

## Goal

At the end of this plan the public website is ready for real visitors: it meets the Core Web Vitals targets
on a production-like setup, passes an accessibility review, works across the browser and device matrix,
enforces its security policy, reports client errors before launch, and is safe for search engines to crawl.
Nothing new is built here; everything is measured, fixed and proven.

## Read first

- [../performance.md](../performance.md)
- [../testing.md](../testing.md)
- [../security.md](../security.md)
- [../seo.md](../seo.md)
- [../ui-ux-design-system.md](../ui-ux-design-system.md) (section 10, accessibility)
- [../../deployment.md](../../deployment.md), [../../security.md](../../security.md)
- Root decision [0011](../../decisions/0011-monitoring-and-ad-reports-come-later.md)

## Checked against the code (P7-PL-04, 2026-12-17)

The Phase 7 phase review read this plan against the code. What already exists is named in each step's
"Checked against the code" line. In short: Lighthouse runs in CI on three pages with layout shift as the
only gate; layout shift, axe (in 15 of the website's test files) and CSP violations are checked in the
Playwright tests; fonts are self-hosted; every third party sits behind an adapter and, for ads and Google
Analytics, behind consent; the CSP is built per request but still report-only, with nowhere to send
reports; every engine but Construct and Unity's decompression fallback is verified with a real build; the
sitemaps, `robots.txt`, the indexing switch and a site crawl exist. Missing: a bundle-size check, client
error monitoring and an enforcing CSP. The owner questions and team choices for the phase are in
[../../plans/phase-8-production-hardening.md](../../plans/phase-8-production-hardening.md).

## In scope / Out of scope

- **In:** performance measurement and fixes, CI budgets, accessibility review, cross-browser and device
  testing, enforcing the CSP and running frontend security tests, client error monitoring, SEO launch
  checks, final engine verification, final docs.
- **Out:** server load testing, backups, infrastructure hardening (overview and backend plans); new
  features.

## Steps

### Performance

- [ ] **P8-FE-01 — Performance pass on key pages**
  - **Do:** On a production build behind the CDN, measure home, a category page, a game page (before
    Play), a blog post and search with Lighthouse on a throttled phone profile and on desktop. Find the
    LCP element of each, fix what misses the targets (image priority and sizes, font loading, long tasks,
    late islands), and re-measure. Record before and after numbers.
  - **Where:** all of `apps/web`; results in the change log of this plan and in
    [../performance.md](../performance.md).
  - **Depends on:** production-like environment.
  - **Done when:** each key page shows LCP 2.5 s or less, CLS 0.1 or less and no long task over 200 ms
    from our code, on the phone profile.
  - **Tests:** Lighthouse runs saved as artifacts; the Playwright layout-shift test passes with ads on.
  - **Checked against the code (P7-PL-04, 2026-12-17):** `pnpm lighthouse` (`scripts/lighthouse.ts`, CI job
    "Lighthouse (website)", decision 0024) measures the home, category and game pages on the phone and
    desktop profiles against the demo catalogue; the baseline is in [../performance.md](../performance.md)
    section 11 (every page met LCP and CLS; the phone homepage's blocking time was just over 200 ms). A blog
    post and search are not measured yet (`scripts/src/lighthouse/lighthouse-config.ts`). Layout-shift tests
    with ads on exist (`apps/web/tests/site-wide/ads.spec.ts`, `game-page-content.spec.ts`). Measuring
    "behind the CDN" needs P8-PL-05.

- [ ] **P8-FE-02 — Budgets in CI**
  - **Do:** Add Lighthouse CI on the key pages and a bundle-size check with the budgets from
    [../performance.md](../performance.md). A regression fails the build.
  - **Where:** CI workflow, `apps/web` config.
  - **Depends on:** P8-FE-01.
  - **Done when:** a deliberate regression (a big import in the shell) fails CI.
  - **Tests:** the deliberate-regression check, then revert.
  - **Plan change (P3-PL-05 review, 2026-12-16):** at the end of Phase 3 every page loads 279 KiB of
    gzipped JavaScript against the 110 kB shared budget ([../performance.md](../performance.md) section 11):
    about 155 KiB is the framework, about 54 KiB Zod and the website's schemas. Before the check can pass,
    cut the shared JavaScript (for example Zod's smaller `zod/mini` on the client, or checking API answers
    only on the server) or record a new budget with a decision. Measure it the same way: every
    `<script src>` of a page, gzipped.
  - **Checked against the code (P7-PL-04, 2026-12-17):** no bundle-size check exists, and Lighthouse fails
    only on layout shift; the overview's P8-PL-11 turns the other numbers into errors, so do the two
    together. The 279 KiB was measured at the end of Phase 3 and not since; Phases 4 to 7 added the consent
    state, the ad slots and providers, the bot check and the analytics client, so measure again first.
    `instrumentation-client.ts` already runs Zod without `eval` in the browser (`jitless` in `z.config`).
  - **Decided (P8-PL-01, 2026-12-17):** measure the shared JavaScript first; cut it to the budget or record a
    new budget in a website decision ([decision 0031](../../decisions/0031-phase-8-production-rules.md)
    section 3).

- [ ] **P8-FE-03 — Image, font and third-party audit**
  - **Do:** Check every image use has `sizes` and dimensions and never requests an oversized file; confirm
    only the LCP image has priority; confirm fonts are self-hosted and preloaded correctly; list every
    third-party request the site can make and confirm each is behind consent and an adapter.
  - **Where:** all of `apps/web`.
  - **Depends on:** P8-FE-01.
  - **Done when:** the audit list has no open item.
  - **Tests:** Playwright — no image is served more than twice its displayed size on the key pages; no
    third-party request before consent; no request to the game domain before Play.
  - **Checked against the code (P7-PL-04, 2026-12-17):** fonts are self-hosted through `next/font/local`
    (`apps/web/lib/fonts.ts`), and `apps/web/tests/global-styles.spec.ts` checks every request of the page
    goes to our own origin. `apps/web/tests/game-page.spec.ts` checks the game is not downloaded before
    Play. The third parties are behind adapters: ad providers in `@zappyo/ad-providers`, Google Analytics
    only with an id and consent (`apps/web/features/analytics/components/google-analytics.tsx`), and the
    Turnstile widget only on the pages with a protected form
    ([FE-0030](../decisions/FE-0030-bot-check-adapter-and-per-page-csp-sources.md)). The widget does not
    wait for consent (`features/bot-check` reads no consent state): record that as a deliberate exception or
    change it.

### Accessibility

- [ ] **P8-FE-04 — Accessibility review**
  - **Do:** Run the full manual review: keyboard-only pass through every flow (browse, search, play,
    fullscreen and exit, favorites, account, submit a game, contact, report); screen reader pass on one
    desktop and one phone reader for the key flows; 200% zoom; reduced motion; contrast of every token
    pair in both themes; focus order and focus return for dialogs and the drawer. Fix every finding or
    record an accepted exception with a reason.
  - **Where:** all of `apps/web` and `packages/ui`.
  - **Depends on:** none.
  - **Done when:** no serious or critical issue remains and axe passes on every page flow in both themes.
  - **Tests:** axe in every Playwright flow (already required); new regression tests for each fixed issue;
    the manual checklist saved with the date and the tester's name in the change log.
  - **Checked against the code (P7-PL-04, 2026-12-17):** 15 of the website's Playwright files run axe
    (`@axe-core/playwright`), several in both themes, so the automatic part exists per page; the full manual
    review has not been done. The player's screens are drawn by `packages/game-adapters`, which **Where**
    does not name: review it too.

### Compatibility

- [ ] **P8-FE-05 — Cross-browser and device matrix**
  - **Do:** Run the full Playwright matrix (Chromium, Firefox, WebKit on desktop; Chromium and WebKit phone
    profiles). Then test by hand on real devices: a recent iPhone (Safari), a mid-range Android phone
    (Chrome), an iPad, and current Chrome, Firefox, Safari and Edge on desktop. Play one HTML5, one Phaser
    and one Unity game on each. Check fullscreen, orientation prompts, touch controls, the drawer, and
    uploads on `/submit-game`.
  - **Where:** `apps/web/tests`, manual.
  - **Depends on:** none.
  - **Done when:** every flow passes on the automated matrix and the manual table has no failing cell that
    is not written down as a known limitation.
  - **Tests:** the full matrix run in CI; the manual results table added to [../testing.md](../testing.md).
  - **Checked against the code (P7-PL-04, 2026-12-17):** `apps/web/playwright.config.ts` defines Desktop
    Chromium, Firefox and WebKit and Phone Chromium and WebKit, but CI runs only the Chromium projects for
    the website's own tests (the scenarios run on all five). Screenshot baselines exist only for Desktop and
    Phone Chromium (`apps/web/tests/__screenshots__/`). The HTML5, Phaser and Unity play tests are in
    `tests/e2e/real-builds/game-page.spec.ts`, not in `apps/web/tests`. No real device has been used yet
    (README: "Not checked: a test on a real phone").

- [ ] **P8-FE-06 — Final engine verification**
  - **Do:** Run a real build of every engine the site claims to support through upload, publish and play:
    Unity WebGL, HTML5 Canvas, Phaser, Construct, Godot, PlayCanvas, Three.js, and an external iframe
    game. Update the "engines verified" table. Engines without a tested real build are listed as "not yet
    verified" on `/submit-game` wording and in the docs. Most are verified already (check line): what is
    left is Construct and a Unity build with the decompression fallback.
  - **Where:** `tests/fixtures`, `tests/e2e/real-builds/`, [../game-player.md](../game-player.md).
  - **Depends on:** real builds from the owner.
  - **Done when:** the table is complete and honest.
  - **Tests:** one Playwright play test per engine with its real build.
  - **Checked against the code (P7-PL-04, 2026-12-17):** most of this is done
    ([../game-player.md](../game-player.md) section 14): HTML5 Canvas and Phaser (2026-12-12); Godot,
    PlayCanvas and Three.js with open-source samples (2026-12-14); Unity with Brotli, and Gzip and
    uncompressed re-packed from it (2026-12-15); the external game loads in our frame in CI (scenario 15).
    Left: Construct and a Unity build with the decompression fallback, which wait for the owner; the owner
    also offered a Unity build made with our Unity bridge ([../../README.md](../../README.md) open question
    3). The tests are in `tests/e2e/real-builds/`; **Do**, **Where** and the Blocked row are corrected.
  - **Decided (P8-PL-01, 2026-12-17):** the site launches without a Construct build and without a Unity build
    with the decompression fallback; those are listed as "not yet verified" ([decision
    0031](../../decisions/0031-phase-8-production-rules.md) section 4).

### Security

- [ ] **P8-FE-07 — Enforce the CSP and run the frontend security checks**
  - **Do:** Collect CSP reports first (the policy has no `report-uri` or `report-to` yet; where they go is
    a team choice in the overview plan), review them, fix the causes, and switch the policy from
    report-only to enforcing. Run every test in section 8 of [../testing.md](../testing.md). Add the build check that
    scans the client bundle for secret-looking values and for server-only module names. Confirm source
    maps are not public. Take part in the project security review for the frontend items.
  - **Where:** `apps/web` CSP builder, CI.
  - **Depends on:** Phases 5 and 7 (provider hosts known).
  - **Done when:** the CSP enforces in the production-like environment with zero violations on all flows,
    including ads in test mode, consent and a playing game.
  - **Tests:** Playwright — all flows run with CSP enforcing and report no violation; framing the site is
    refused; the bundle scan passes; the message-origin, sandbox-token, rich-text and redirect tests pass.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the policy is built per request with a nonce
    (`apps/web/lib/security-headers.ts`, `apps/web/proxy.ts`) and is report-only through one flag,
    `CONTENT_SECURITY_POLICY_REPORT_ONLY = true`. It has no `report-uri` or `report-to`, so "the reports
    collected so far" do not exist: **Do** is corrected to collect them first. Today the violations are
    caught in the tests from the browser console (`apps/web/tests/security-headers.spec.ts`,
    `contact.spec.ts`, `bot-check.spec.ts`, `site-wide/ads.spec.ts`, `site-wide/submit-game.spec.ts`).
    Framing is refused by `X-Frame-Options: DENY` while `frame-ancestors` is report-only. Provider hosts are
    added only while enabled (ads, Google Analytics, the Turnstile widget per page). No client bundle scan
    exists; five files import `server-only`, which stops them from reaching the client bundle. Source maps:
    `productionBrowserSourceMaps` is not set, so Next.js's default (off) applies.
  - **Decided (P8-PL-01, 2026-12-17):** reports go to our own `POST /v1/security/csp-reports` (directive,
    blocked host, page path; no query string, no IP), never to a third party ([decision
    0031](../../decisions/0031-phase-8-production-rules.md) section 3).
  - **Reports collected (built 2026-12-17), the step stays open:** the policy carries
    `report-uri {WEB_ORIGIN}/api/v1/security/csp-reports` and `report-to csp`, with
    `Reporting-Endpoints: csp="…"` on every page and the maintenance page (`cspReportEndpointOf`,
    `reportingEndpointsHeaderOf` in `apps/web/lib/security-headers.ts`, `proxy.ts`); the API's
    `POST /v1/security/csp-reports` keeps directive, blocked host and page path and counts them in Sentry
    ([FE-0032](../decisions/FE-0032-browser-error-tracking-after-consent-and-csp-reports.md),
    [BE-0041](../../backend/decisions/BE-0041-operations-health-check-and-csp-reports.md)).
    `productionBrowserSourceMaps: false` is now written out in `next.config.ts`. Still to do: review real
    reports, enforce, the bundle scan and the section 8 tests.
  - **Tests (passed, 2026-12-17):** `apps/web/lib/security-headers.test.ts` and `apps/web/proxy.test.ts` (the
    report target in the policy and the header); `apps/web/tests/security-headers.spec.ts` (Playwright,
    Desktop Chromium: the page's policy has `report-uri` and `report-to csp`, the `Reporting-Endpoints`
    header names the same address, and a report posted there through `/api` answers `204`);
    `apps/api/src/modules/security/csp-reports.routes.integration.test.ts` (both content types, a foreign
    page dropped, `400`, `413`, `415` elsewhere, its own rate limit) and the service's unit tests.

### Monitoring

- [ ] **P8-FE-08 — Client error monitoring**
  - **Do:** Add the error tracking tool chosen in the Phase 8 overview plan to the website: unhandled
    errors, error-boundary catches, and API contract errors, with the release version and the request id.
    Scrub personal data, cookies and query strings. Do not load it before consent if the tool sets
    cookies or identifiers. Upload source maps privately to the tool only.
  - **Where:** `apps/web` instrumentation, CSP builder.
  - **Depends on:** the tool decision in the overview plan.
  - **Done when:** a forced error in staging appears in the tool with a readable stack trace and no
    personal data.
  - **Tests:** unit — the scrubber removes cookies, emails and query values. Manual — forced error visible
    in the tool; nothing sent when the tool is disabled.
  - **Checked against the code (P7-PL-04, 2026-12-17):** nothing is reported yet. The error boundaries exist
    (`apps/web/app/error.tsx`, `global-error.tsx`). The consent state is in `apps/web/features/consent/`, so
    a tool that sets identifiers can wait for it as Google Analytics does. Which tool is an owner question
    in the overview plan.
  - **Decided (P8-PL-01, 2026-12-17):** hosted Sentry; the browser SDK loads only after consent, and nothing is
    sent without `SENTRY_DSN` ([decision 0031](../../decisions/0031-phase-8-production-rules.md) section 5).
  - **Built (2026-12-17), not ticked:** the staging check and the source-map upload wait for the owner's
    Sentry project (Blocked items). `instrumentation.ts` starts the server's tracker
    (`@zappyo/monitoring/node`, service `web`) and reports `onRequestError` (route, route type, digest);
    `app/error.tsx` and `global-error.tsx` report what they catch (`features/monitoring`, `reportError`);
    `services/api-client.ts` reports every `ApiContractError` with the API path and the API's request id;
    `BrowserErrorMonitoring` in the root layout loads Sentry's browser SDK only with a DSN and analytics
    consent and stops it when the consent is withdrawn; Sentry's ingest origin is in `connect-src` only
    with a DSN; every event goes through the shared scrubber and carries `SENTRY_RELEASE`
    ([FE-0032](../decisions/FE-0032-browser-error-tracking-after-consent-and-csp-reports.md),
    [BE-0040](../../backend/decisions/BE-0040-error-tracking-through-one-scrubbing-package.md)).
  - **Tests (passed, 2026-12-17):** the scrubber's unit tests in `packages/monitoring/src/scrub.test.ts`
    (cookies, emails, IPs, query values, headers, bodies) and `browser.test.ts` (a browser event through the
    recording transport is scrubbed; no DSN starts nothing);
    `apps/web/features/monitoring/components/browser-error-monitoring.test.tsx` (4: no DSN, no consent,
    refused consent load nothing; consent given starts it, withdrawn stops it); `apps/web/lib/config.test.ts`
    and `proxy.test.ts` (the ingest origin only with a DSN); the whole web unit suite and `next build`. Not
    run: a forced error on staging seen in Sentry with a readable stack.

### Launch checks

- [ ] **P8-FE-09 — SEO launch check**
  - **Do:** On the production configuration: confirm `noindex` and "disallow all" are **off** for
    production and **on** for every other environment; the canonical host is the final domain everywhere
    (canonical tags, sitemap, Open Graph, JSON-LD); sitemaps validate; sample pages pass the structured
    data validators; the internal-link crawl is clean; 404 and redirects behave; the game domain serves
    `noindex` for build files.
  - **Where:** configuration; the SEO tests `apps/web/tests/seo-metadata.spec.ts`, `sitemaps.spec.ts`,
    `structured-data.spec.ts`, `site-wide/crawl.spec.ts` and `tests/e2e/public-site/seo-checks.spec.ts`.
  - **Depends on:** the production configuration on the final domains (the names are decided; the
    environment waits for the owner's hosting choice).
  - **Done when:** the checklist in [../seo.md](../seo.md) passes on the production configuration.
  - **Tests:** Playwright/crawl against the production-like environment — no `noindex` on indexable pages;
    no staging host in any canonical, sitemap or JSON-LD value; crawl reports zero broken links.
  - **Checked against the code (P7-PL-04, 2026-12-17):** built: the indexing switch (`WEB_ALLOW_INDEXING`,
    `apps/web/lib/config.ts`: only production sets `true`, every other environment sends `noindex`), the
    sitemaps and `robots.txt` (P4-FE-04, P4-FE-05), structured data (P4-FE-03), the crawl
    (`apps/web/tests/site-wide/crawl.spec.ts`), and `X-Robots-Tag: noindex` on every game file from the
    proxy (`infrastructure/proxy/README.md`). The `apps/web/tests/seo` folder does not exist; **Where** now
    names the real files. Checking samples in Google's validators needs a person with a browser (P4-FE-03
    Blocked item). The domain names are decided; the Blocked row is corrected.

- [ ] **P8-FE-10 — Final documentation pass**
  - **Do:** Read every file in `kyp/frontend` against the code. Fix anything out of date. Remove "target
    design" notes that are now real. Update the current-state lines.
  - **Where:** `kyp/frontend/`.
  - **Depends on:** all steps above.
  - **Done when:** a new person can follow the docs and find the code exactly as described.
  - **Tests:** the kyp link check passes; a second person reviews the docs against the code.
  - **Checked against the code (P7-PL-04, 2026-12-17):** no kyp link check exists in the repository yet
    (none in `scripts/`, `lefthook.yml` or CI): write one for all of `kyp/` once, with P8-BE-14.
  - **Decided (P8-PL-01, 2026-12-17):** one link check for all of `kyp/`, `pnpm kyp:check-links`, run in CI
    ([decision 0031](../../decisions/0031-phase-8-production-rules.md) section 3).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Performance | Core Web Vitals on key pages, bundle budgets, image and third-party audit | Lighthouse CI, Playwright |
| Accessibility | Automatic checks on all flows; manual keyboard, screen reader, zoom, motion, contrast | axe, manual |
| Compatibility | Full browser matrix; real devices; real builds of every engine | Playwright, manual |
| Security | Enforcing CSP on all flows, bundle scan, message, sandbox, rich text and redirect tests | Playwright, Vitest, build check |
| Manual checks | Real-device play tests; error visible in the monitoring tool; SEO validators | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] Core Web Vitals targets met in the lab on the phone profile; real-user reporting is live to confirm
      them at the 75th percentile after launch.
- [ ] No serious accessibility issue open.
- [ ] CSP enforcing.
- [ ] kyp docs updated (see below).

## Docs to update when this plan is finished

- Every file in `kyp/frontend/` (step P8-FE-10).
- [../performance.md](../performance.md) — measured numbers and final budgets.
- [../testing.md](../testing.md) — the real-device results table.
- [../game-player.md](../game-player.md) — the final "engines verified" table.
- [../security.md](../security.md) — the enforced CSP.
- [README.md](./README.md), [../README.md](../README.md) and the root roadmap — status and current state.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P8-FE-06 | A Construct build and a Unity WebGL build with the decompression fallback from the owner (open question 3 in [../../README.md](../../README.md)); Godot, PlayCanvas and Three.js are verified with open-source samples since 2026-12-14 (decision 0023) | 2026-12-04 |
| P8-FE-09 | A production-like environment on the final domains, which waits for the owner's hosting choice (open question 7); the names `zappyo.games` and `play.zappyo.games` are decided | 2026-12-04 |
| P8-FE-08 | The owner's Sentry project and DSN (a forced error on staging seen in the tool) and its upload token (source maps from CI) | 2026-12-17 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | P8-FE-02: plan note from the Phase 3 review — the shared JavaScript is 279 KiB against the 110 kB budget. |
| 2026-12-17 | P7-PL-04: checked against the code after Phase 7; added "Checked against the code" and a check line on every step. Corrected: P8-FE-06 has only Construct and the Unity decompression fallback left, and its tests are in `tests/e2e/real-builds/`; P8-FE-07 first collects CSP reports, because the policy has no reporting address yet; P8-FE-09 names the real SEO test files (there is no `apps/web/tests/seo`) and waits for the production environment, not for the domain names, which are decided; both Blocked rows follow. No step ticked; the status stays Not started. |
| 2026-12-17 | P8-PL-01: reviewed at phase start against the code (the P7-PL-04 check lines stand); decision 0031 settles the team choices this plan names. Status In progress. |
| 2026-12-17 | P8-FE-08 built and tested locally (not ticked: the staging check and source-map upload wait for the Sentry project, Blocked row added); P8-FE-07's first part done: the policy reports to our own API (FE-0032). |
