# Phase 7 — Analytics and Administration · Platform overview

| | |
|---|---|
| **Status** | Blocked (built and tested, CI green 2026-12-17; ad revenue numbers wait for the providers' approval, the per-region consent rule for the legal review) |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phase 3 done (pages and player exist to measure). Best done after Phases 4–6 |
| **Last updated** | 2026-12-17 |

## Goal

At the end of Phase 7 the platform measures itself: privacy-conscious events flow from the site into daily
summaries; "popular" and "trending" are calculated from real activity; the admin dashboard and reports show
real numbers; the audit log is browsable; and every global setting and feature flag is managed from the
admin panel.

## Read first

- [../project-understanding.md](../project-understanding.md) — sections 5.5 (dashboard), 5.11 and 5.12
- [../backend/analytics.md](../backend/analytics.md), [../backend/jobs-and-worker.md](../backend/jobs-and-worker.md)
- [../architecture.md](../architecture.md) — section 9
- [../security.md](../security.md) — section 5, Data

## Area plans for this phase

| Area | Plan | Builds |
|---|---|---|
| Backend | [backend/plans/phase-7-analytics-admin.md](../backend/plans/phase-7-analytics-admin.md) | Event ingestion, batching, daily rollups, popularity and trending, dashboard and report data, audit-log queries, global settings, feature flags |
| Frontend | [frontend/plans/phase-7-analytics-admin.md](../frontend/plans/phase-7-analytics-admin.md) | The analytics event client, optional Google Analytics behind consent, checks that popular and trending surfaces follow the real data (the maintenance page was built in Phase 4, P4-FE-13) |
| Admin panel | [adminpanel/plans/phase-7-analytics-admin.md](../adminpanel/plans/phase-7-analytics-admin.md) | Dashboard with real data, analytics reports, audit log viewer, the remaining settings screens, feature flags, jobs and storage screens |

## In scope / Out of scope

- **In:** first-party analytics, rollups, reports, trending, the complete settings module, the audit log
  viewer, operational screens (processing jobs, failed uploads, storage usage).
- **Out:** ad **revenue** reporting unless providers have approved the site by now — otherwise those report
  screens show "not available yet" and their steps stay `Blocked`
  ([decision 0011](../decisions/0011-monitoring-and-ad-reports-come-later.md)). A separate analytics
  database is also out.

## Order of work

```text
1. Platform: PL-01              (phase review)
2. Backend: ingestion and batching → rollup jobs → popularity and trending → report queries → settings and flags → audit-log queries
3. Frontend: event client on existing pages and player → consent-aware Google Analytics → list checks
   Admin panel: dashboard → reports → audit log → settings → jobs and storage
4. Platform: PL-02 → PL-04     (data correctness check, e2e, phase review)
```

## Checked against the code (P6-PL-05, 2026-12-16)

The Phase 6 phase review read the four Phase 7 plans against the code after Phases 1–6. Each step that
needed it has a "Checked against the code" line. What already exists, so Phase 7 builds on it and does
not build it again:

- **Settings:** the engine and 13 groups (`general`, `branding`, `maintenance`, `uploads`, `games`,
  `registration`, `player`, `seo`, `ads`, `consent`, `submissions`, `email`, `contact`;
  `packages/validation/src/settings/settings.schemas.ts`). Admin screens: Games, Players, Submissions,
  Email and Contact form under `apps/admin/app/(panel)/system/settings/`; SEO, ads and consent have their
  own screens. No `social`, `theme`, `storage`, `analytics` or `features` group exists.
- **Maintenance mode:** done end to end except its admin screen: the API closes visitor routes
  (`settings.maintenance-mode.ts`) and the website shows the maintenance page (P4-FE-13).
- **Audit log:** the table and the writer (139 actions) since Phase 1; no read route, no viewer.
- **Dashboard:** `GET /v1/admin/dashboard` (games by status, builds in progress and failed, newest builds),
  `GET /v1/admin/inbox-counts` and the "Waiting for you" card (pending submissions, contact, reports).
- **Popularity:** `plays_count`, `popularity_score` and `trending_score` columns with indexes, all still 0;
  lists use `sort=popular|trending` with the Phase 3 rule (BE-0013); search already breaks ties
  with `popularity_score`; the website takes every order, count and badge from the API.
- **Events:** none sent. The hooks exist: player events (`packages/game-adapters/src/player/`), the ad
  outcome callback (`apps/web/features/ads/lib/ad-outcome-report.ts`), the consent state with
  `analyticsAllowed` and Consent Mode defaults (`apps/web/features/consent/`), the `analytics` queue and
  the `analytics-ingest` rate-limit bucket.
- **Permissions:** `analytics.view`, `audit-logs.view`, `settings.manage` and `dashboard.view` are seeded,
  with the Analytics Viewer role (`packages/validation/src/permissions/permissions.ts`).
- **Decisions:** no `Proposed` decision record is left in any area; every one is `Accepted`.

## Open questions for the owner (P7-PL-01)

1. **Which events are collected.** analytics.md section 2 and the frontend plan disagree (no
   `game_completed` in the Game SDK; `unsupported`, tag opened, share, related game, in-game ad outcome
   and web vitals are not in the list). The final list, and whether web vitals are reported in the panel.
2. **How long raw events are kept.** analytics.md proposes 90 days; daily summaries are kept.
3. **The trending window.** Proposed defaults: Trending over 7 days with a 2-day half-life, Popular over
   30 days, and a minimum number of visitors to appear (all settings, changeable later).
4. **What the browser may store for counting visitors, and when.** A daily first-party visitor id (as
   analytics.md section 4 says) or only a per-tab id (as P7-FE-01 says), and whether it waits for consent.
   The rule per region also waits for the legal review (Blocked row in the backend plan).
5. **Which features get a feature flag.** Registration and submissions already have their own switches.
6. **Public contact information.** Spec section 21 lists it; only the contact form's inquiry types are
   stored. Is an address or email to show on the site wanted?

**Answered by the owner (2026-12-17), recorded in
[decision 0030](../decisions/0030-phase-7-analytics-and-administration-rules.md):** 1 the core event list,
no web vitals (P7-FE-05 dropped); 2 raw events 90 days; 3 left to the team (7 days, half-life 2, Popular
30 days, 5 visitors minimum, all settings); 4 nothing stored on the device, a per-tab id in memory, no
consent needed for counting; 5 flags for ratings, favorites and game reports; 6 no public contact
information (the form only).

## Choices for the team at P7-PL-01

Write each one into its step, or in a decision record where it is a real choice.

- A test-only way for Playwright's automated browsers through the client's "no automated browsers" rule
  and the server's headless-browser bot rule, for P7-PL-02, P7-PL-03 and the frontend tests.
- One sender per event: the search page is rendered on the website's server, so `search_performed` must
  come from the browser, not the API (BE-0025).
- How `analytics_events` (partitioned) lives beside the Prisma schema.
- How `compute-trending` and the final rollup refresh the API's cached reads (`games:list`, `homepage`) and
  the website: an `/internal/*` route, as BE-0010 does for other maintenance work.
- The `HOT` and `TOP` badge rules (BE-0013 leaves them to this phase).
- Where storage retention and default player behaviour live (new groups or fields of existing ones), and
  where `measure-storage-usage` keeps its result.
- Branding in the panel: speak media ids as the SEO settings do (decision 0026), or not.
- Whether "recent activity" on the dashboard needs `audit-logs.view`, whether `audit_logs` gets the
  `forbid_update()` trigger, and whether **Clean inactive builds now** gets an admin route or is dropped.
- `web-vitals` (not in the tech stack) or Next.js's `useReportWebVitals`.

**Settled (P7-PL-01, 2026-12-17)** in decision 0030: `ANALYTICS_COUNT_AUTOMATED_BROWSERS` (website) and
`ANALYTICS_TEST_TRAFFIC=allow` (API, refused in production); `search_performed` from the browser; a
day-partitioned `analytics_events` made by raw SQL in a migration (details in a BE decision record);
cache refresh through an API `/internal/*` route; `HOT` = top 12 by trending, `TOP` = top 12 by
popularity, one badge per card (`HOT`, `NEW`, `TOP`); player defaults as `games` fields, no `storage`
group, storage usage in a daily snapshot table; branding speaks media ids; recent activity needs
`audit-logs.view`; `audit_logs` gets `forbid_update()`; "Clean inactive builds now" dropped; no web
vitals.

## Steps

- [x] **P7-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 7 plans against the code from Phases 1–6 and correct them. Confirm the
    `Proposed` decisions this phase depends on. Agree with the owner: which events are collected, how long
    raw events are kept, and the default trending window.
  - **Where:** `kyp/plans/`, area `plans/` folders, [../backend/analytics.md](../backend/analytics.md).
  - **Depends on:** Phase 3.
  - **Done when:** each plan's change log has a "reviewed at phase start" line and the retention periods are written down.
  - **Tests:** none (documentation step).
  - **Checked against the code (P6-PL-05, 2026-12-16):** the plans were read against the code once already
    (the "Checked against the code" lines); this step still does the full review at phase start. No
    `Proposed` decision record is left to confirm. It answers the owner questions and settles the team
    choices listed above.
  - **Built (2026-12-17):** owner answers taken; decision 0030 written; analytics.md sections 2, 4, 5, 6
    and 8 corrected; the four Phase 7 plans corrected (P7-FE-05 dropped, P7-AD-09's "Clean inactive builds
    now" dropped, retention written down).
  - **Tests:** none (documentation step).

- [x] **P7-PL-02 — Analytics correctness check**
  - **Do:** Build a scripted "known traffic" run: a fixed number of page views, launch attempts, successful
    loads, failed loads and sessions for known games and devices, plus bot-like traffic that must be
    filtered. Run the rollup jobs and compare every reported number with the known input.
  - **Where:** `tests/e2e/` or an integration test with the worker.
  - **Depends on:** backend ingestion and rollup steps; frontend event client.
  - **Done when:** reported numbers match the known input exactly; bot traffic is excluded; running the
    rollup twice does not double the numbers.
  - **Tests:** this step is the test. It also asserts that iframe loads, launch attempts and real gameplay
    are counted as three separate numbers.
  - **Checked against the code (P6-PL-05, 2026-12-16):** Playwright's browsers are automated and headless,
    so the client sends nothing for them (P7-FE-01) and the server flags them as bots (P7-BE-03). The
    known-traffic run needs the test-only way through (team choice above), or it sends its events straight
    to `POST /v1/analytics/events` with ordinary browser user agents. Worker integration tests live beside
    their jobs (for example `apps/worker/src/maintenance/*.integration.test.ts`), so an integration test
    would sit in `apps/worker/src/analytics/`.
  - **Built (2026-12-17):** `apps/worker/src/analytics/analytics-correctness.integration.test.ts`, a worker
    integration test that starts the real API as a child process on its own database
    (`apps/worker/test/helpers/api-server.ts`, [BE-0035](../backend/decisions/BE-0035-the-correctness-check-runs-the-real-api.md)).
    It posts known traffic to `POST /v1/analytics/events` with ordinary browser user agents and fixed tab ids:
    two games in two categories, yesterday and today (UTC), desktop and phone, direct, search-engine and
    campaign arrivals, a country kept (DE) and one summed as `OTHER`; page views, player loads, launch
    attempts, loads by both signals, failures for two reasons, sessions, SDK starts and game overs,
    favourites, category views and searches (one found nothing). Beside it: a crawler and a headless browser
    (stored as suspected bots, the API running without `ANALYTICS_TEST_TRAFFIC`), events 25 hours old and 10
    minutes ahead, a request without a browser user agent, and a visitor with 12 loads of one game (10
    count). It runs flush, rollup, the final run (as just after midnight) and the scores, and compares every
    number of the overview (also filtered by country), the games report, both games' reports, the
    categories, search, devices and traffic-sources reports and the whole dashboard answer with numbers
    written by hand; the rollup and the final run then run twice more and every report and `plays_count`
    stay the same. Player loads (4), launch attempts (16), successful loads (12) and SDK game starts (1) are
    separate numbers. A worker test could drive the whole path, so nothing went to `tests/e2e/`.
  - **Tests (passed, 2026-12-17):** `pnpm exec vitest run --config vitest.integration.config.ts` in
    `apps/worker` for the new file alone (3 tests, three runs), for `src/analytics/` (2 files, 14 tests) and
    for the whole worker suite (17 files, 194 tests); once with `ANALYTICS_TEST_TRAFFIC=allow` it failed as it
    should (the headless browser then counts). Worker typecheck and eslint clean.

- [x] **P7-PL-03 — End-to-end scenarios for analytics and settings**
  - **Do:** Write Playwright scenarios: a visitor plays a game and, after the rollup, the dashboard and the
    game's report show it; trending order changes after scripted activity; a user with only
    `analytics.view` can open reports but nothing else; changing the site name in settings changes the
    public site; turning on maintenance mode shows the maintenance page to visitors while admins still
    work; a sensitive action (publish, role change, settings change) appears in the audit log with who and
    when; switching a feature flag hides the feature.
  - **Where:** `tests/e2e/`.
  - **Depends on:** all backend, frontend and admin steps of this phase.
  - **Done when:** the scenarios pass in CI.
  - **Tests:** the scenarios themselves.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the permission names are right and seeded
    (`analytics.view`, `audit-logs.view`, `settings.manage`), and the audit actions to look for exist
    (`games.published`, `roles.updated`, `settings.updated` in `AUDIT_ACTIONS`).
    Maintenance mode is already tested on the website with the setting stored directly
    (`apps/web/tests/site-wide/maintenance.spec.ts`, P4-FE-13); this scenario drives it from the new admin
    screen instead. Changing the site name or maintenance mode changes the whole site, so these scenarios
    run in the "Site-wide Chromium" project (listed in `SITE_WIDE_TESTS`, `tests/e2e/playwright.config.ts`),
    one at a time, like
    `tests/e2e/public-site/homepage-and-settings.spec.ts`, which already opens registration from the
    Players screen. The feature flag scenario uses a flag chosen at P7-PL-01. Admin-only checks (the role
    matrix) stay in `apps/admin/tests/`; P7-AD-11 refers to these scenarios rather than repeating them.
  - **Built (2026-12-17):** `tests/e2e/analytics-and-settings/` (added to the config's `testMatch`) with
    `tests/e2e/fixtures/analytics.ts`, which runs the worker's analytics jobs with `pnpm run-job` (BE-0034,
    the test API as `API_INTERNAL_URL`, one test at a time through an advisory lock), posts scripted visits to
    the ingest route and reads the game report and the dashboard. In every browser project:
    `a-visitor-play-reaches-the-reports.spec.ts` (a real build of the Canvas SDK example played on the
    website until ready, the page left; after flush and rollup the game's Analytics tab for today shows 1
    launch attempt, 1 successful load (100.0%), 0 failed and 1 session, the API's report 1 player load and 1
    SDK-confirmed load, and the dashboard's launches for today, on its per-day table, at least one more than
    before the play); `trending-follows-activity.spec.ts` (two games in a new category; one more visitor
    than the trending minimum for the one listed second, each launching, loading and adding it to
    favourites; after flush, rollup and `compute-trending` it leads the category's Trending order on the
    website); `analytics-viewer-sees-only-reports.spec.ts` (a role made through the API with only
    `analytics.view`: all seven reports open, seven other screens go to `/no-access`, the API answers the
    overview and refuses games, the dashboard, the audit log and a settings save; the role is deleted
    after). In "Site-wide Chromium" (`SITE_WIDE_TESTS`), `site-settings-reach-the-website.spec.ts`: the site
    name saved on the General settings screen becomes the website's header link and `og:site_name`, and
    back; maintenance mode turned on on its screen (typed `MAINTENANCE`) makes the website answer `503` with
    the maintenance page and the test's message while the panel's Games screen and admin API work, and
    turned off on the same screen opens it again; a publish, a role change (`PATCH` of a role made for the
    test) and a General settings save on its screen are in the audit log filtered to the admin, each with
    the admin's name and email, its action and a time within the test; the `ratings` flag switched off on
    the Feature flags screen removes Like and Dislike from a game page (Add to favorites stays) and the API
    answers a like with `403 FEATURE_DISABLED`, then on again (the buttons back, the rating read `200`).
    Each site-wide test holds its group's lock (`@admin-tests/settings`) and puts the group back; the
    scenarios that read today's numbers are skipped in the last minutes of a UTC day.
  - **Tests (passed, 2026-12-17):** in `tests/e2e`, each under the shared test lock with
    `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium` and `--trace off`: the three browser-project files
    on Desktop Chromium (3 passed); the whole suite through `--project="Site-wide Chromium"` (which runs the
    browser projects first: the new files passed on all five, 15 of 15; two older tests failed once, the
    Canvas SDK fullscreen test on Desktop Chromium with "aborted" and scenario 17 on Desktop Firefox at its
    status page, and both passed when run again alone); the site-wide file with `--no-deps` (4 passed); then
    the three files on all five browser projects with `--repeat-each 2` (30 passed) and the site-wide file
    with `--repeat-each 2` (8 passed). No flaky result in the new files. The stored `general`,
    `maintenance` and `features` groups were checked afterwards: as before. e2e typecheck, eslint and
    prettier clean.

- [x] **P7-PL-04 — Phase review and kyp update**
  - **Do:** Update the roadmap and "Current state". Confirm that every setting in spec section 21 is
    present in the settings screens, and that no public settings endpoint returns a secret. Review the
    Phase 8 plans.
  - **Where:** `kyp/`.
  - **Depends on:** all other Phase 7 steps.
  - **Done when:** `kyp` matches the code.
  - **Tests:** an integration test lists the public settings response and fails if any key marked sensitive
    appears.
  - **Checked against the code (P6-PL-05, 2026-12-16):** today no group has a secret field
    (`SETTINGS_SECRET_FIELDS` is empty; SMTP stays in environment variables, decision 0028 section 6) and
    `GET /v1/settings` is built field by field (`PublicSettingsSchema`). Write the test against the secret
    field list anyway, so a secret added later is caught. Spec section 21 against the code: name, logo,
    favicon, default theme, upload limits, allowed game types (submissions), submission and registration
    availability, maintenance mode, email, SEO, advertising and consent are stored; homepage and social
    links have their own screens; storage retention is partly stored; analytics settings, default player
    behaviour, feature flags and public contact information are not (P7-BE-10).
  - **Built (2026-12-17):** the roadmap, "Current state" in `kyp/README.md` and the area plan READMEs say
    what was built. Spec section 21 against the settings screens: website name (General), logo and favicon
    (Branding), social media accounts (Navigation), default theme (General), homepage (Homepage), default
    SEO (SEO settings), email (Email), advertising (Ads settings), upload limits (Uploads), allowed game types,
    submission availability and the rejected-submission retention (Submissions), registration (Players),
    maintenance mode (Maintenance), storage retention (build retention on Games, raw analytics events on
    Analytics; inbox items and expired tokens keep fixed periods, BE-0034), analytics (Analytics), consent
    (Ads consent), default player behaviour (Player defaults) and feature flags (Feature flags). Contact
    information is the contact form only: the owner chose no public contact details (decision 0030).
    Every group is validated by its schema in `@zappyo/validation` and stored in `site_settings`. The
    Phase 8 plans were checked against the code: each has a "Checked against the code (P7-PL-04)" section.
  - **Tests (passed, 2026-12-17):** `apps/api/src/modules/settings/settings.public-secrets.integration.test.ts`
    (3 passed): it lists every key of the raw `GET /v1/settings` answer at every depth and fails on a field
    marked secret (`SETTINGS_SECRET_FIELDS`, `AD_PROVIDER_SECRET_FIELDS`), a secret-looking name or a storage
    key; the top-level fields are listed in full. Checked that it fails when a pattern matches a real field.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Popularity and trending formulas, bot filter rules, date-window calculations, settings validation, flag evaluation (in the area plans) | Vitest |
| Integration | Ingest → queue → batch write → rollup; idempotent rollups; report queries with filters; settings persistence | Vitest + real services |
| End-to-end | Dashboard and reports show real activity; settings and flags take effect; audit log entries | Playwright |
| Manual checks | Google Analytics receives events only after consent (when configured) | — |

## Exit criteria — Phase 7 is done when

- [x] All steps that are not blocked are ticked in this plan and the three area plans.
- [x] The correctness check passes: reported numbers equal known input.
- [x] No analytics write happens synchronously inside a page request.
- [x] Popular and trending lists come from real, filtered activity with configurable windows.
- [x] Every setting in spec section 21 is editable, validated and stored; secrets never leave the server.
- [x] Revenue figures are shown only if they come from a provider; otherwise the screen says they are not available.

## Docs to update when this plan is finished

- [../backend/analytics.md](../backend/analytics.md), [../backend/api-design.md](../backend/api-design.md),
  [../backend/database-design.md](../backend/database-design.md), [../backend/jobs-and-worker.md](../backend/jobs-and-worker.md),
  [../adminpanel/screens.md](../adminpanel/screens.md), [../security.md](../security.md) (retention),
  [../README.md](../README.md), [README.md](./README.md).

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| Ad revenue report screens | AdSense and H5 Games Ads approval and reporting API access | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | P6-PL-05: checked against the code after Phase 6; added "Checked against the code" (what exists), "Open questions for the owner (P7-PL-01)" and "Choices for the team at P7-PL-01", and a check line on every step. The maintenance page left the frontend's list (built in P4-FE-13); the admin settings work is now "the remaining settings screens". P7-PL-01 stays open. |
| 2026-12-17 | P7-PL-01: reviewed at phase start. Owner answers taken (core events, no web vitals, raw events 90 days, per-tab in-memory visitor id, no public contact information); team choices settled in decision 0030; retention written down. Status In progress. |
| 2026-12-17 | P7-PL-02 done: the correctness check is a worker integration test driving the real API process (BE-0035); every report and the dashboard equal the known traffic, bots and out-of-range events are left out, a second rollup and final run change nothing. Decision 0030 section 6 now names the browser scenario as the user of both test switches. |
| 2026-12-17 | P7-PL-03 done: `tests/e2e/analytics-and-settings/`: a real play reaching the game's Analytics tab and the dashboard after `run-job` flush and rollup; the trending order following scripted visits; an `analytics.view`-only admin limited to the reports; and, in "Site-wide Chromium", the site name, maintenance mode and the `ratings` flag changed on their screens reaching the website, and a publish, a role change and a settings change in the audit log with who and when. |
| 2026-12-17 | P7-PL-04 done: spec section 21 checked against the settings screens, the public settings secret test added, the Phase 8 plans checked against the code, roadmap and current state updated. Every step is ticked; the status stays In progress until the whole phase passes CI (pushing waits for GitHub write access). |
| 2026-12-17 | CI run 50001488450 on a7c1d62: 8 of 9 jobs passed; the admin Firefox and WebKit job hit its 30-minute limit (the admin suite grew to 259 tests). It is now one job per browser. |
| 2026-12-17 | CI run 50009358209 on 4cfc7bb: 8 of 10 jobs passed; on Firefox and WebKit the dashboard test for a limited role looked for the "Games by status" card, which an empty CI database replaces with "No games yet". The test now checks the "Games and builds" section, which shows in both cases. |
| 2026-12-17 | CI run 50013349272 on adfa342 green on all 10 jobs. Status Blocked: only the ad revenue numbers (provider approval) and the per-region consent rule (legal review) are left. |
