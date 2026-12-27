# Phase 8 — Production Hardening · Frontend

| | |
|---|---|
| **Status** | In progress |
| **Area** | Frontend |
| **Depends on** | Frontend Phases 1 to 7 done. A production-like environment from the Phase 8 overview plan (real domains or staging domains, CDN in front). |
| **Last updated** | 2026-12-27 |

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

  - **Measured and fixed locally (2026-12-17), not ticked:** `pnpm lighthouse` now measures the five key
    pages (search and a blog post added; the demo seed adds one blog post), on a local production build with
    the demo catalogue, medians of three runs. Phone profile: homepage LCP 1.1 s, CLS 0, TBT 237 ms
    (runs 135, 237 and 320 ms); category 1.1 s, 0, 101 ms; game page 1.2 s, 0.001, 186 ms; search 1.1 s, 0,
    167 ms; blog post 0.9 s, 0, 92 ms. Desktop: every page 100, LCP 0.3 s, TBT 23 ms or less. Every page
    meets LCP and CLS. The LCP element (Lighthouse's LCP breakdown, one phone run each): on the homepage,
    the category page and search the first tile's picture, the one with high priority (P8-FE-03); on the
    game page the cover picture of the player's start screen (no high priority, and 1.2 s all the same);
    on the blog post a paragraph of text. The fix that touched these numbers is the JavaScript
    cut of P8-FE-02 (about 49 KiB less on every page). An earlier run while load tests shared the machine
    measured the blog post at 3.4 s and 603 ms; the quiet run above is the same build. Table in
    [../performance.md](../performance.md) section 12. Left: the measurement on the production build behind
    the CDN (P8-PL-05, Blocked row), where the phone homepage's blocking time (over 200 ms in two of three
    runs here) is checked again.
  - **Tests (passed, 2026-12-17):** `scripts/src/lighthouse/lighthouse-config.test.ts` (14) and
    `scripts/src/demo/demo-catalog.test.ts`; `scripts/src/demo/seed-demo-blog.integration.test.ts` (2: the
    demo post is published once and never written over an admin's post); the Lighthouse run itself
    (`pnpm lighthouse`, exit 0, only the homepage's blocking-time warning); the layout-shift tests with ads
    on in `tests/site-wide/ads.spec.ts` (Site-wide Chromium).

- [x] **P8-FE-02 — Budgets in CI**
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
  - **Built (2026-12-17):** measured first: every page loaded 276.7 KiB of shared JavaScript, because each
    feature's `index.ts` pulled all its client components into every route. `"sideEffects"` in
    `apps/web/package.json` (243.0 KiB), then the phone drawer and the report dialog on demand
    (`sidebar-drawer-loader.tsx`, `report-game-provider.tsx`) brought it to 228.0 KiB. React and Next.js
    alone are about 131 KiB, so the 110 kB figure is replaced by a decision
    ([FE-0033](../decisions/FE-0033-javascript-budget-and-lighthouse-gates.md)): 240 KiB shared, 30 KiB more
    per page, 40 KiB more for the game page. `pnpm js:budget` (`scripts/javascript-budget.ts`) measures six
    pages and fails over budget; CI runs it in the Lighthouse job. Lighthouse now also measures search and a
    blog post (the demo seed adds one blog post), and LCP over 2.5 s and an accessibility score under 0.95
    fail it beside layout shift; blocking time and the performance score warn (FE-0033 says why). Both checks
    stay on every pull request; the nightly run (`.github/workflows/nightly.yml`, P8-FE-05) holds only the
    other browsers.
  - **Tests (passed, 2026-12-17):** `scripts/src/lighthouse/javascript-budget.test.ts` (8) and
    `lighthouse-config.test.ts` (14); `apps/web/features/game-report/components/report-game-dialog.test.tsx`
    (12, the dialog now loads on first opening); the shell specs in the full Chromium Playwright run. The
    deliberate regression: `import { icons } from 'lucide-react'` used in the header's theme toggle made
    `pnpm js:budget` report 414.8 KiB shared against 240 KiB and exit 1; reverted, the final run measured 228.0 KiB and exit 0.

- [x] **P8-FE-03 — Image, font and third-party audit**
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
  - **Built (2026-12-17):** the audit list is in [../performance.md](../performance.md) section 12, with no
    open item. Pictures go through `GameArt` and `PostImage` with `sizes` and the media variants; only the
    first tile of a list page and a blog post's picture ask for high priority; both fonts are self-hosted
    with `next/font/local` and preloaded. Every third party is behind an adapter, and all but one wait for
    consent: the bot-check widget loads on the pages with a protected form (and on the game page only once
    the report dialog opens), recorded as the one accepted exception in
    [FE-0034](../decisions/FE-0034-enforced-content-security-policy.md).
  - **Tests (passed, 2026-12-17):** `apps/web/tests/third-parties-and-images.spec.ts` (Playwright, Desktop
    and Phone Chromium, Desktop Firefox, Desktop and Phone WebKit): on the homepage, the games list, a game
    page, search, the blog, a category and a blog post, before consent and Play, no request leaves our
    origin and the media host, none reaches the game domain, no picture is more than twice its drawn size
    (or the 320-pixel variant), and at most one picture has high priority.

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
  - **Automatic part built (2026-12-17), not ticked:** `apps/web/tests/accessibility.spec.ts` runs axe on the
    whole page of every page type in both themes and walks find, open, favorite and play with the keyboard
    alone. It found one problem, fixed: on a page Next.js draws in the browser (a 404, and the account pages
    while accounts are closed) the inline theme script does not run, so a visitor who chose light saw dark;
    the theme toggle now applies the saved choice when it mounts (`restoreStoredTheme`). Left: the manual
    review (screen readers on a computer and a phone, 200% zoom, a person's keyboard pass, the player's
    screens in `packages/game-adapters`), which needs a person (Blocked row).
  - **Tests (passed, 2026-12-17):** `apps/web/tests/accessibility.spec.ts` on Desktop and Phone Chromium,
    Desktop Firefox, Desktop and Phone WebKit (the keyboard test on the computers);
    `apps/web/features/theme/components/theme-toggle.test.tsx` (3, two new: the saved theme applied when the
    inline script did not run, nothing done for an invalid saved value).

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
  - **Automated matrix built (2026-12-17), not ticked:** `.github/workflows/nightly.yml` runs every website
    flow on Desktop Firefox, Desktop WebKit and Phone WebKit each night (and by hand); pull requests keep
    the Chromium projects. The three set `ignoreSnapshots`: the approved images are Chromium's. The first
    local run of the three found test problems only, fixed: the Share test asked for Chromium-only clipboard
    permissions (Firefox and WebKit now record the page's own copy); the SDK examples counted Firefox's
    warning that it skips the `autoplay` feature as an error; the framing test expected Chromium's error
    page. Known limitations, skipped with the reason in the test: headless Firefox crashes while axe reads
    the contact form and the report dialog with their field messages (both pass in Chromium and WebKit, and
    the pages pass axe in Firefox in `accessibility.spec.ts`), and Playwright cannot look into the frame
    Firefox refuses (the headers that refuse it are checked in every browser). Left: the real devices and
    desktop browsers by hand (Blocked row).
  - **Tests (passed, 2026-12-17):** the whole website suite on Desktop Firefox, Desktop WebKit and Phone
    WebKit (292 passed; the 13 failures were the test problems above), then the fixed specs again on all five
    browser projects (`game-actions`, `player/sdk-examples`, `security-headers`, `contact`, `game-report`),
    and at the end, with the final code on all five: `security-headers`, `bot-check`, `contact` and
    `game-report` (125 passed, 5 skipped with their reason; the new soft-navigation test failed on a game
    another spec had removed and now picks a link that answers), then `security-headers`, `accessibility`
    and `third-parties-and-images` (67 passed, 3 skipped with their reason).

- [x] **P8-FE-06 — Final engine verification**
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
  - **Wording done (2026-12-17), the step stays Blocked:** `/submit-game` lists Construct as "not yet verified
    with a real build" and Unity WebGL with "the decompression fallback is not yet verified"
    (`NOT_YET_VERIFIED`, `technologyText` in `apps/web/features/submissions/lib/submission-labels.ts`); the
    table in [../game-player.md](../game-player.md) section 14 says the same. The real-build tests were not
    run again: nothing they cover changed.
  - **Tests (passed, 2026-12-17):** `apps/web/features/submissions/lib/submission-labels.test.ts` (2) and the
    submissions feature's tests (69).
  - **Done (2026-12-19), with the owner's exceptions:** the owner launches with the tested open-source samples
    ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14). Construct, Unity's
    decompression fallback and a build made with our Unity bridge stay "Not verified: no build" in
    [../game-player.md](../game-player.md) section 14 and on `/submit-game`; the table is complete and honest.
  - **Tests (passed, 2026-12-19):** CI run 50470290464 (commit 2d75caa): `tests/e2e/real-builds/` 88 passed,
    12 skipped (WebGL in headless Firefox), every engine with a build among them, and scenario 15 (the
    external game) in the five projects.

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
  - **Enforced (built 2026-12-17), not ticked:** the policy is enforced
    (`CONTENT_SECURITY_POLICY_REPORT_ONLY = false`; no report-only copy), with `upgrade-insecure-requests`
    only when `WEB_ORIGIN` is HTTPS (`servedOverHttps`, so local and CI runs over HTTP still work). Every
    Playwright test now fails on a policy violation: the specs import `test` and `expect` from
    `apps/web/tests/support/csp-test.ts`, whose automatic fixture listens to `securitypolicyviolation`.
    Enforcing found one real problem, fixed: the bot-check and upload origins were added per page, but a page
    reached by one of our links keeps the first page's policy, so a game page opened from the homepage
    could not load its report dialog's widget; both origins are now on every page (`formCspSources`,
    FE-0034). Tests that turn AdSense or Google Analytics on wait until the policy names them
    (`tests/support/policy-state.ts`; the proxy rereads the settings every second in the tests). No
    test failed on a policy violation in the whole suite on the five browser projects, the account and
    site-wide projects (ads in test mode, consent, a playing game): the last runs were Desktop and Phone Chromium whole (277
    passed; failed: eight screenshots that differ only on this shared development database, its extra test
    categories and games, then four homepage tests did not run after them in their serial group; and one
    header test that still expected no bot-check host, updated and passing since), Accounts
    and Site-wide Chromium (54 passed), and the policy, form and page-type specs on all five browser
    projects. `pnpm web:bundle-scan` (`scripts/client-bundle-scan.ts`)
    runs after the build in CI: no source map, no secret value, no secret-looking string, no server-only
    module ([FE-0034](../decisions/FE-0034-enforced-content-security-policy.md)). Left: the same with zero
    violations on the production-like environment, and a look at the real reports after launch (Blocked
    row).
  - **Tests (passed, 2026-12-17):** `apps/web/lib/security-headers.test.ts`, `google-analytics-csp.test.ts`,
    `page-csp-sources.test.ts` and `apps/web/proxy.test.ts` (the enforced header, no report-only copy,
    HTTPS-only `upgrade-insecure-requests`, the form sources on every page); `apps/web/tests/security-headers.spec.ts` (enforced on four page
    kinds; the fixture fails a test whose page breaks the policy; the policy stops a script it does not
    allow and reports it; framing refused; every page allows the forms' origins; a game page reached by a
    link from the homepage loads the report dialog's widget); `scripts/src/client-bundle-scan/client-bundle-scan.test.ts` (6)
    and `pnpm web:bundle-scan` on the built website ("48 files, no secret, server-only code or source map");
    the section 8 tests of [../testing.md](../testing.md): `host-messenger.test.ts` and
    `frame-builder.test.ts` in the `packages/game-adapters` suite (537), and
    `sanitize-rich-text.test.ts`, `rich-text.test.tsx`, `site-json-ld.test.ts` and `safe-next-path.test.ts`
    in the website suite (977).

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
  - **Checked locally (2026-12-17), the step stays Blocked:** the launch checklist is in
    [../seo.md](../seo.md) section 14, with what passed here and what needs the production configuration.
    The indexing switch defaults to off in every template (`.env.example`, `docker-compose.prod.yml`,
    `infrastructure/production/production.env.example`); production must set `WEB_ALLOW_INDEXING=true` on
    launch day, which the checklist names.
  - **Tests (passed, 2026-12-17):** `apps/web/tests/seo-metadata.spec.ts`, `sitemaps.spec.ts`,
    `structured-data.spec.ts` (Desktop Chromium) and `tests/site-wide/crawl.spec.ts` (Site-wide Chromium)
    against the local production build. Not run: `tests/e2e/public-site/seo-checks.spec.ts` (the cross-app
    suite needs the admin build and the game host; it runs in CI) and the structured-data validators
    (a person with a browser).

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
  - **Built (2026-12-17), the link check:** `pnpm kyp:check-links` (`scripts/kyp-check-links.ts`, logic and
    unit tests in `scripts/src/kyp-links/`) reads every Markdown file in `kyp/` except the owner's
    `kyp/reference/`: each relative link must lead to a file or folder, each `#section` to a heading of the
    Markdown file it names; code and web addresses are skipped. It runs in CI's checks job. First run: 212
    files, no broken link. **Open:** the docs pass itself.
  - **Tests (passed, 2026-12-17):** `kyp-links.test.ts` (7 tests); `pnpm kyp:check-links` passes, and fails
    with both a missing file and a missing section added on purpose.
  - **Built (2026-12-17), the docs pass:** the twelve area docs, `prototype/README.md`, the decision records
    and their index, and the plans README were read against `apps/web` and the five frontend packages; every
    backticked file path and code name in them was checked against `git ls-files` and the code (a few names
    that are gone on purpose, such as `loading.tsx` and `placements.ts`, are kept where a record explains
    them). The plan files of Phases 1 to 7 are history and were not rewritten. Fixed:
    - `README.md`: the current state, phase by phase, with what each open phase waits for; the
      `packages/upload-client` row; the cookie names over HTTP and HTTPS; uploads go from the browser to
      storage through signed links.
    - `routing-and-rendering.md`: the reserved slugs (`admin`, `preview`; the list lives in
      `@zappyo/validation`), the `/ads.txt` row, the root layout's real contents, slugs on the device lists.
    - `folder-structure.md`: the tree as built (`robots.txt/` and `manifest.webmanifest/` route handlers,
      `preview/`, the missing features, services, lib and test support files, the five browser projects and
      the two extra ones); a new section 6 for `packages/upload-client`.
    - `game-player.md`, `ads-and-consent.md`: "planned" notes that are built; the Unity fallback and
      Construct wait for the owner's builds; the real `createShowAdBreak` file.
    - `conventions.md`: section 10's example is now the real category page and favorite button; the
      `SENTRY_*` variables; no `NEXT_PUBLIC_` variable is used.
    - `seo.md`, `performance.md`, `security.md`, `testing.md`: status lines; things not built said plainly
      (animated previews, prefetch limits on dense grids, AVIF, `next/script`, a language setting, a
      sitemap-sections setting); the nonce's users; the storage origin on every page; 16 of the 48 website
      Playwright files run axe, not every flow; the test data and fixtures as they are; the real commands.
    - `prototype-reference.md`, `ui-ux-design-system.md`: component names that did not exist
      (`SidebarNavItem`, `SidebarCategoryItem`, `RelatedRow`, `LoginButton`) replaced by the real ones;
      favorites are slugs; test ads instead of "placeholders in development"; the footer's "Cookie
      settings"; the accent setting is not built (nothing sets `data-accent`).
    - Decisions: all are `Accepted`; FE-0032 now says FE-0034 changed it, FE-0009 says its accent setting
      is not built, FE-0001 says the logo arrived; the index is in number order, its FE-0030 and FE-0032
      lines name FE-0034, and the paragraph about `Proposed` decisions is corrected.
    - `plans/README.md`: Phase 8 needs from the owner the hosting choice and environment, the Sentry
      project, the two engine builds and people for the manual reviews, not "final domains".
    - **Open:** the second person's review (Blocked row).
  - **Tests (passed, 2026-12-17):** `pnpm kyp:check-links` (212 files, every link leads somewhere); the path
    and name checks above by script and grep. No unit or browser test was run: no code changed.

### Follow-ups (2026-12-19)

- [x] **P8-FE-11 — The accent on the website**
  - **Do:** The root layout sets `data-accent` on `<html>` from the public settings' `accent` (P8-BE-16);
    purple, the default, sets nothing. The tokens exist (`tokens.css`).
  - **Where:** `apps/web/app/layout.tsx` and the settings reader.
  - **Depends on:** P8-BE-16.
  - **Done when:** an accent chosen in the admin panel shows on the website.
  - **Tests:** a unit test of the attribute for each accent and for purple; a Playwright test that sets
    `green` through the API, sees `data-accent="green"` and the green `--acc` on a page, and sets purple back.
  - **Built (2026-12-19):** `apps/web/features/theme/lib/site-accent.ts`: `loadSiteAccent()` reads `accent`
    from the cached public settings (purple when the API cannot answer, like `loadDefaultTheme`) and
    `accentAttributeOf()` gives the `data-accent` value (none for purple). The root layout
    (`app/layout.tsx`) sets `data-accent` on `<html>` next to `data-theme`. The inline theme script and
    `global-error.tsx` (its own `<html>`, always dark) are unchanged: the accent is the same for every
    visitor, so nothing has to be applied before paint, and the error page stays purple. The Playwright
    test sets the setting as the other site-wide tests do: written to the stored `general` group as an
    admin save writes it, the API's cached public settings dropped and the website's `settings` tag
    refreshed (`tests/support/accent-state.ts`); the admin save through the API is P8-AD-14's test. The
    comment above the accents in `packages/ui/src/tokens/tokens.css` now says where they are set.
  - **Tests (passed, 2026-12-19):** unit `features/theme/lib/site-accent.test.ts` (8: no attribute for
    purple, the name for coral, blue, violet and green, every accent covered; the accent from the settings,
    purple when the API fails) with the files whose settings samples gained `accent` and the settings
    service test (5 files, 33 passed); then the whole `apps/web` unit suite (165 files, 984 passed).
    Playwright `tests/site-wide/accent.spec.ts` in "Site-wide Chromium" (`--no-deps`): with `green` stored,
    `<html>` has `data-accent="green"` and its `--acc` paints the dark theme's green token, then with purple
    stored the attribute is gone and `--acc` is purple; the `general` group is put back (1 passed; the first
    run failed because the build writes the tokens in `lab()`, so the colours are now compared painted on a
    canvas). `tests/theme.spec.ts` and `tests/visual-review.spec.ts` in Desktop Chromium (11 passed, with
    `--update-snapshots none`: purple adds no attribute, so no approved picture changed). The other
    screenshot files (`home`, `shell`, `gallery`, `category`, `game-page-content`) were not run.
    `packages/ui` `src/tokens` unit tests (78 passed, after the comment change). `apps/web` typecheck;
    eslint and prettier on the changed files; `pnpm kyp:check-links`.

- [x] **P8-FE-12 — Cross-origin isolated games, verified**
  - **Do:** Prove the per-game cross-origin isolation option with a threaded game of our own (a worker that
    shares memory through `SharedArrayBuffer` and `Atomics`, as [../../testing.md](../../testing.md)
    section 5 allows), and build what the website needs for it: the game page of an isolated game is
    itself cross-origin isolated (its own `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`),
    with ads off and no other cross-origin frames there, and arriving on it is a full page load. The game
    page of any other game does not change. A decision record for the headers and the trade-offs.
  - **Where:** `apps/web` (game page, headers), `packages/test-fixtures`, [../game-player.md](../game-player.md),
    [../../backend/game-pipeline.md](../../backend/game-pipeline.md), [../../security.md](../../security.md).
  - **Depends on:** —
  - **Done when:** the threaded game runs on the website with isolation on, and the docs no longer call it
    unverified.
  - **Tests:** Playwright in each browser the website suite runs: with isolation on, the game reports
    `crossOriginIsolated` true and a result its worker wrote to shared memory; with it off, the game reports
    false and the page is unchanged; a game page reached by a client-side link is isolated too. Unit tests
    for the header rule. The existing game-page, CSP and ads tests still pass.
  - **Measured before (2026-12-19):** with the option on, the game page sent no COOP or COEP, and the
    threaded test game reported `crossOriginIsolated` false and no shared memory in Desktop Chromium,
    Firefox and WebKit (the new spec's "on" and "link" tests failed in all three on the old code).
  - **Built (2026-12-19):** our threaded test game `tests/fixtures/samples/threaded-worker/` (a page and a
    same-origin worker sharing a `SharedArrayBuffer` through `Atomics`; it shows and reports by a request to
    its own host whether it is isolated and the worker's answer, 42), registered as
    `sample-threaded-worker.zip` (`threadedSampleFiles()`). The page mode
    ([FE-0035](../decisions/FE-0035-cross-origin-isolated-game-pages.md)): `proxy.ts` sends
    `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` to
    `/games/{slug}` of a hosted game with the option on, and to no other page, from a 30-second per-game
    cache (`lib/cross-origin-isolation.ts`, `services/game-isolation.service.ts`), and tells the render by
    `x-zappyo-page-isolation`; that page has no ad slots and no ad breaks; `CrossOriginIsolatedPage`
    (`features/game/lib/isolated-page-navigation.ts`) makes arriving and leaving full page loads. The proxy
    serves an isolated game's HTML document with CORP `cross-origin` (other files `same-origin`) and media
    files with CORP `same-site`. Docs: [../game-player.md](../game-player.md) section 6,
    [../security.md](../security.md), [../../security.md](../../security.md) section 5,
    [../../backend/game-pipeline.md](../../backend/game-pipeline.md) sections 10 and 15 (no longer
    "Not verified yet"), BE-0007's dated note, `infrastructure/proxy/README.md`, the fixture tables.
  - **Tests (passed, 2026-12-19):** `tests/e2e/real-builds/cross-origin-isolation.spec.ts` (3 tests: on,
    off, reached by a link and left by one) in Desktop Chromium, Desktop Firefox and Desktop WebKit (9
    passed) and in Phone Chromium and Phone WebKit (6 passed). Unit: `lib/cross-origin-isolation.test.ts`
    (17), `services/game-isolation.service.test.ts` (4), `features/game/lib/isolated-page-navigation.test.ts`
    (16), `features/game/components/cross-origin-isolated-page.test.tsx` (1), 11 new in `proxy.test.ts`
    (27 in the file); the whole web unit suite 168 files, 1025 tests. Fixtures: `fixtures.test.ts` 2 new
    (3 files, 78 tests). Proxy integration (`infrastructure/proxy`, `proxy.integration.test.ts` with the
    new CORP checks): 2 files, 66 tests. Website Playwright on Desktop Chromium: `game-page.spec.ts` and
    `security-headers.spec.ts` 14 passed (one new: ordinary pages send no COOP or COEP);
    `site-wide/ads.spec.ts` in Site-wide Chromium 16 passed (one new: an isolated game page shows no ad and
    no pre-game advert); `tests/e2e/real-builds/game-page.spec.ts` on Desktop Chromium 11 passed.
  - **Not verified:** a real threaded Unity or Godot export (none of our samples is threaded); the consent
    tool, Google Analytics and the bot check on an isolated page (tests never reach Google or Cloudflare);
    the admin preview is not isolated by design (FE-0035).
  - **Fixed after review (2026-12-19):** the production media host (`assets.`) already added
    `Cross-Origin-Resource-Policy: same-site` for the whole server, and production nginx keeps a server's
    headers in its locations (`add_header_inherit merge`), so with the new line in the media locations every
    media file would have carried the header twice, which browsers ignore: an isolated game page would then
    have lost its images. The server-level line is gone; the media locations send it once. Test (passed,
    2026-12-19): `scripts/src/proxy/production-headers.test.ts` (5 tests) joins the production config with
    its snippets and shared files the way nginx does and fails on any header a block would send twice; it
    failed on the old config.

### Follow-ups (owner answers, 2026-12-19)

Work the owner's answers of 2026-12-19 call for.

- [x] **P8-FE-13 — The website loads and listens to Cookiebot**
  - **Do:** When Cookiebot is the chosen tool and its id is a UUID, the root layout loads its script
    (`https://consent.cookiebot.com/uc.js` with `data-cbid`, the request's nonce, and the attributes chosen
    in a decision record). A Cookiebot adapter reads `window.Cookiebot` (`hasResponse`,
    `consent.statistics`, `consent.marketing`) after its documented events (`CookiebotOnLoad`,
    `CookiebotOnConsentReady`, `CookiebotOnAccept`, `CookiebotOnDecline`) and maps it onto the existing
    Consent Mode signals: statistics to `analytics_storage`, marketing to `ad_storage`, `ad_user_data` and
    `ad_personalization`. Consent Mode stays denied until it answers; "Cookie settings" calls
    `Cookiebot.renew()`. Withdrawing consent stops Google Analytics and Sentry as the stub flow does. The
    policy names Cookiebot's hosts only while it is the chosen tool. Works with ads switched off.
  - **Where:** `apps/web/features/consent`, `apps/web/app/layout.tsx`, `packages/ad-providers/src/csp-sources.ts`,
    `apps/web/tests/support/policy-state.ts`; [../ads-and-consent.md](../ads-and-consent.md) section 6,
    [../security.md](../security.md) section 3.
  - **Depends on:** P8-BE-18.
  - **Done when:** a visitor's answer in Cookiebot decides analytics on the website, and the tests below
    pass without ever reaching Cookiebot, Google or Cloudflare.
  - **Tests:** unit tests of the mapping (no Cookiebot yet and no answer are pending, an object that is not
    Cookiebot's is a failed tool, each combination of statistics and marketing), of the adapter (events
    re-read, stop listening, `renew` for Cookie settings, the same reading object while nothing changed), of
    the script tag (id, `data-cbid`, attributes, nonce; none without a valid id), of the provider with
    Cookiebot, and of the policy rule (Cookiebot's hosts only with Cookiebot). Playwright (Site-wide
    Chromium) with a fake `uc.js` served by route interception that fires Cookiebot's events: with ads off
    and a measurement id, accepting loads Google Analytics (faked) and declining does not; withdrawing
    through Cookie settings stops page views; the policy names Cookiebot's hosts; no policy violation. The
    existing consent, analytics and security-header specs still pass.
  - **Built (2026-12-19):** [FE-0036](../decisions/FE-0036-cookiebot-consent-adapter.md).
    `features/consent/lib/cookiebot.ts` (`cookiebotReading`, `cookiebotSignals`,
    `createCookiebotConsentAdapter`, `COOKIEBOT_EVENTS`) and `components/cookiebot-script.tsx`
    (`data-blockingmode="none"`, `data-consentmode="disabled"`, the nonce, `async`); the root layout renders it
    after `ConsentModeScript` only with `COOKIEBOT`. `ConsentProvider` picks the page's adapter (stub or
    Cookiebot) and reads it with `useSyncExternalStore`; the stub and Cookiebot adapters keep the same reading
    object while the answer is unchanged (`keepSameReading`). `CONSENT_TOOL_CSP_SOURCES.COOKIEBOT` in
    `@zappyo/ad-providers`; `policy-state.ts` waits for consent hosts too; the Google tag fake moved to
    `tests/support/google-tag-fake.ts` for both specs.
  - **Tests (passed, 2026-12-19):** `apps/web` `features/consent` and `lib/security-headers.test.ts` 7 files,
    67 (whole unit suite 170 files, 1,051); Playwright `tests/site-wide/cookiebot.spec.ts` 2 ("Site-wide
    Chromium", a fake `uc.js`; every Cookiebot, Google and Cloudflare host is routed, none reached), with
    `analytics-settings.spec.ts` and `ads.spec.ts` 22 in all; `security-headers`, `analytics` and
    `third-parties-and-images` (Desktop Chromium) 18, one of them the expected failure. Two mutations were
    caught: listening to `CookiebotOnLoad` only failed the accept test, and no Cookiebot hosts in the policy
    failed the first. Typecheck and lint clean. **Not verified:** the real Cookiebot (its banner's styles,
    its frame and its requests under the enforced policy) is checked on staging with the owner's Domain
    Group ID; Sentry's stop on withdrawal is covered by the existing unit tests, not by this spec; only the
    `.com` hosts are allowed, not Cookiebot's EU CDN.

### Follow-ups (owner's review of the header, 2026-12-27)

- [x] **P8-FE-14 — Header search beside the logo, a heart without a number**
  - **Do:** From 640px the search box starts where the open sidebar ends (232px), right after the logo, and
    stays there in the rail; the header menu's links follow it. The header's heart is a 40×40 icon button
    without a number on every screen size; `FavoritesCount` is removed
    ([FE-0037](../decisions/FE-0037-header-search-beside-the-logo-and-a-plain-heart.md)).
  - **Where:** `apps/web/features/navigation/components/`, `apps/web/features/favorites/`.
  - **Depends on:** —
  - **Done when:** the header looks as the owner described at every width, with no sideways scroll.
  - **Tests:** Playwright: the search box's left edge equals the open sidebar's right edge and does not move
    in the rail; the heart is 40×40, on the theme button's line and without text, with and without
    favorites; the header at 360px with "Log in"; the header menu; new approved `shell` and `gallery` images.
  - **Built (2026-12-27):** `SiteHeader` puts the menu button and logo in a fixed `w-50.5` box and the search
    box after it (`justify-start`, at least 160px); `HeaderNav` follows. `FavoritesButton` is an `IconButton`
    link. The approved `shell` and `gallery` images are CI's own with only the header row redrawn.
  - **Tests (passed, 2026-12-27):** the website's unit suite 171 files, 1,052; Playwright (Desktop and Phone
    Chromium) `shell`, `gallery`, `favorites`, `responsive`, `search`, `home`, `category` and `visual-review`,
    `accounts.spec.ts` 11 and `site-wide/navigation.spec.ts` 2; measured by hand at 360, 640, 800, 1024, 1440
    (open and rail) and 1920px. Not comparable on the build computer, whose older footer menu and extra demo
    games differ from the seed: the phone `gallery` and `shell` images and the homepage image. CI compares
    those.

- [x] **P8-FE-15 — No hydration error from browser extensions**
  - **Do:** `suppressHydrationWarning` on `<body>` in the root layout. Browser extensions (ColorZilla's
    `cz-shortcut-listen`, seen by the owner) add attributes to `<body>` before React starts, and a
    development build reports that as a hydration error. The property covers only `<body>`'s own attributes;
    a real mismatch inside the page still warns.
  - **Where:** `apps/web/app/layout.tsx`.
  - **Depends on:** —
  - **Done when:** the development site shows no hydration error with such an attribute on `<body>`.
  - **Tests:** a unit test of the layout's `<html>` and `<body>` (`app/layout.test.tsx`; a production build
    never reports the error, so Playwright cannot see it); by hand, the development site with the attribute
    added before React starts, before and after the fix.
  - **Built and tested (2026-12-27):** reproduced first: with `cz-shortcut-listen` added before hydration the
    development site logged the error; with the fix it logs none. `app/layout.test.tsx` 1 passed, and fails
    against a copy of the layout without the property. `app/global-error.tsx` needs nothing: it is drawn in
    the browser, never hydrated.

- [x] **P8-FE-16 — `Select` with a themed list, `Checkbox` and `Radio`**
  - **Do:** (owner, 2026-12-27) The browser's own controls drawn in our look
    ([FE-0038](../decisions/FE-0038-themed-select-checkbox-and-radio.md)); the website's submission and report
    forms use them.
  - **Where:** `packages/ui` (`components/select.tsx`, `checkbox.tsx`, `radio.tsx`, `lib/open-select.ts`,
    `tokens/theme.css`), `packages/config/eslint/react.js` (the label rule knows the controls),
    `apps/web/features/submissions`, `apps/web/features/game-report`.
  - **Depends on:** —
  - **Done when:** both apps use them, and Esc, scrolling and typed names work in an open list, also in a dialog.
  - **Tests:** `packages/ui/src/components/choice-controls.test.tsx`; the website's form tests; the admin's
    browser tests of P8-AD-20.
  - **Built and tested (2026-12-27):** `packages/ui` 142 unit tests and `packages/config` 37 passed; contact,
    game report, submission and gallery browser tests: 131 passed in Chromium, Firefox and WebKit.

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
| P8-FE-09 | A production-like environment on the final domains, which waits for the owner's hosting choice (open question 7); the names are decided: every host one label under `zappyo.games`, games `{gameKey}.zappyo.games` (decision 0039, 2026-12-19) | 2026-12-04 |
| P8-FE-08 | The owner's Sentry project and DSN (a forced error on staging seen in the tool) and its upload token (source maps from CI) | 2026-12-17 |
| P8-FE-01 | The production build behind the CDN (P8-PL-05, waiting for the owner's hosting choice): the Lighthouse numbers on it, and the phone homepage's blocking time (just over 200 ms here) | 2026-12-17 |
| P8-FE-04 | A person for the manual review: keyboard-only pass, a desktop and a phone screen reader, 200% zoom, the player's screens (checklist in [../testing.md](../testing.md) section 5) | 2026-12-17 |
| P8-FE-05 | A person with the real devices and desktop browsers (table in [../testing.md](../testing.md) section 4) | 2026-12-17 |
| P8-FE-07 | The production-like environment: the enforced policy with zero violations there, and the real reports read after launch | 2026-12-17 |
| P8-FE-10 | A second person's review of `kyp/frontend` against the code (the docs pass itself is done) | 2026-12-17 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | P8-FE-02: plan note from the Phase 3 review — the shared JavaScript is 279 KiB against the 110 kB budget. |
| 2026-12-17 | P7-PL-04: checked against the code after Phase 7; added "Checked against the code" and a check line on every step. Corrected: P8-FE-06 has only Construct and the Unity decompression fallback left, and its tests are in `tests/e2e/real-builds/`; P8-FE-07 first collects CSP reports, because the policy has no reporting address yet; P8-FE-09 names the real SEO test files (there is no `apps/web/tests/seo`) and waits for the production environment, not for the domain names, which are decided; both Blocked rows follow. No step ticked; the status stays Not started. |
| 2026-12-17 | P8-PL-01: reviewed at phase start against the code (the P7-PL-04 check lines stand); decision 0031 settles the team choices this plan names. Status In progress. |
| 2026-12-17 | P8-FE-08 built and tested locally (not ticked: the staging check and source-map upload wait for the Sentry project, Blocked row added); P8-FE-07's first part done: the policy reports to our own API (FE-0032). |
| 2026-12-17 | P8-FE-02 and P8-FE-03 done and ticked. P8-FE-02: shared JavaScript 276.7 → 228.0 KiB (`"sideEffects"`, the phone drawer and the report dialog on demand); new budgets 240 KiB shared, 30 KiB per page, 40 KiB for the game page ([FE-0033](../decisions/FE-0033-javascript-budget-and-lighthouse-gates.md)); `pnpm js:budget` in the CI Lighthouse job; Lighthouse measures five pages and fails on LCP, layout shift and accessibility. P8-FE-03: audit list in [../performance.md](../performance.md) section 12 with no open item; `tests/third-parties-and-images.spec.ts`. |
| 2026-12-17 | P8-FE-01 measured locally (not ticked, Blocked row: the CDN and production build): every key page meets LCP and CLS on both profiles; the phone homepage's blocking time warns. The demo seed adds a blog post (`five-games-for-a-coffee-break`). P8-FE-04 automatic part (not ticked, Blocked row: the manual review): `tests/accessibility.spec.ts`; it found the light theme lost on pages Next.js draws in the browser, fixed in the theme toggle (`restoreStoredTheme`). P8-FE-05 automatic part (not ticked, Blocked row: real devices): `.github/workflows/nightly.yml` runs Firefox, WebKit and Phone WebKit each night; the first run's 13 failures were test problems, fixed or skipped with a reason. P8-FE-06 wording: `/submit-game` and [../game-player.md](../game-player.md) say Construct and the Unity decompression fallback are not yet verified (stays Blocked on the owner's builds). |
| 2026-12-17 | P8-FE-07 enforced (not ticked, Blocked row: the production-like environment and real reports): the policy is enforced with HTTPS-only `upgrade-insecure-requests`; every Playwright test fails on a violation (`tests/support/csp-test.ts`); `pnpm web:bundle-scan` in CI ([FE-0034](../decisions/FE-0034-enforced-content-security-policy.md)). Enforcing showed that a link keeps the first page's policy, so the bot-check and upload origins are now on every page (`formCspSources`; changes decision 0028 section 8 and FE-0030). P8-FE-09 checked locally (stays Blocked): launch checklist in [../seo.md](../seo.md) section 14. Overview P8-PL-11: the Lighthouse gates part is done here. |
| 2026-12-17 | The kyp link check built (`pnpm kyp:check-links`, in CI) for this plan's final docs step, which stays open until the docs pass is done. |
| 2026-12-17 | P8-FE-10 docs pass done (not ticked, Blocked row: the second person's review): every `kyp/frontend` doc read against the code and corrected; see the step's "Built" note. |
| 2026-12-18 | The six Phone Chromium gallery pictures (`gallery`, `game-surfaces`, `sections`, dark and light) replaced by the ones CI drew: the seed footer's new Contact us link (P8-PL-14) adds a row to the Company column on phones, 44 px. The desktop pictures did not change. |
| 2026-12-19 | Added the follow-ups that need nothing from the owner: P8-FE-11 (the accent on the website) and P8-FE-12 (cross-origin isolated games, verified with a threaded test game). |
| 2026-12-19 | P8-FE-11 ticked: the root layout sets `data-accent` on `<html>` from the public settings' accent; purple sets nothing. |
| 2026-12-19 | P8-FE-12 done and ticked: the game page of a game with cross-origin isolation on is isolated (COOP `same-origin`, COEP `require-corp`), with no ads, and arriving and leaving are full page loads ([FE-0035](../decisions/FE-0035-cross-origin-isolated-game-pages.md)); verified with our threaded test game (`sample-threaded-worker.zip`) in the five browser projects. |
| 2026-12-19 | P8-FE-12 fix: the production media host sent `Cross-Origin-Resource-Policy` twice on media files (server and location, merged); the server-level line is removed, and `scripts/src/proxy/production-headers.test.ts` now fails on any header the production config would send twice. |
| 2026-12-19 | `features/ads/components/ad-slot.test.tsx` failed once in CI (run 50467622800): the test said "off screen" before the emptied slot had made its observer (an effect that can run just after the slot shows `emptied`), so nothing collapsed. The test now waits for that observer first. No product change. |
| 2026-12-19 | P8-FE-13 ticked: the website loads Cookiebot (`uc.js`, the Domain Group ID, the nonce, no automatic blocking, its Consent Mode off) and maps its answer onto Consent Mode; its hosts are in the policy only while chosen ([FE-0036](../decisions/FE-0036-cookiebot-consent-adapter.md)). |
| 2026-12-19 | P8-FE-06 ticked: the owner launches with the open-source engine samples (decision 0038 point 14); Construct, Unity's decompression fallback and the Unity bridge stay "Not verified: no build". Its Blocked row is removed. |
| 2026-12-27 | P8-FE-14 and P8-FE-15 added and built: the header's search box starts where the open sidebar ends and the heart has no number (owner, [FE-0037](../decisions/FE-0037-header-search-beside-the-logo-and-a-plain-heart.md)); attributes that browser extensions add to `<body>` no longer cause a hydration error in development. |
| 2026-12-27 | P8-FE-16 added and built: `Select` draws its open list in our look, and `Checkbox` and `Radio` join `packages/ui` (owner, [FE-0038](../decisions/FE-0038-themed-select-checkbox-and-radio.md)). |
