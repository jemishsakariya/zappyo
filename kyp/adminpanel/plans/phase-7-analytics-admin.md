# Phase 7 — Analytics and Administration · Admin panel

| | |
|---|---|
| **Status** | In progress |
| **Area** | Admin panel |
| **Depends on** | Admin Phase 6 done. Backend Phase 7 (analytics aggregation and report endpoints, audit log endpoint, settings and feature flags, job and storage status endpoints). |
| **Last updated** | 2026-12-17 |

## Goal

Admins see how the platform is doing and control how it behaves: a dashboard with real numbers, analytics
reports with filters, the audit log, every global setting, feature flags, background jobs with failed
uploads, and storage usage. After this phase nothing an admin should control is left in code or env files,
except secrets that belong to the server.

## Read first

- [../screens.md](../screens.md) — Dashboard, Insights and System sections
- [../ui-ux.md](../ui-ux.md) — section 10 (charts)
- [../security.md](../security.md) — sections 10 and 11 (secrets in the UI, audit trail)
- [../conventions.md](../conventions.md)
- [../../backend/api-design.md](../../backend/api-design.md)
- [../../plans/phase-7-analytics-admin.md](../../plans/phase-7-analytics-admin.md) — the phase overview

## In scope / Out of scope

- **In:** chart and date-range building blocks (finishing what Phase 5 started), full dashboard, analytics
  overview and sub-reports, game Analytics tab, audit log viewer, settings groups, feature flags, jobs and
  failed uploads, storage usage.
- **Out:** provider revenue reports (Phase 5, blocked). External monitoring dashboards such as Sentry or
  Grafana (decided before launch, see the root decisions). Real-time live counters.

## Checked against the code (P6-PL-05, 2026-12-16)

The Phase 6 phase review read this plan against the code; each step has a "Checked against the code" line.
In short: the dashboard page, five settings screens, the `DataTable`, the pickers and the permissions are
built; there are no charts, no date-range picker, no Insights group in the sidebar and no System items for
jobs, storage, flags or the audit log. New sidebar items go in `apps/admin/lib/navigation.ts` and new
addresses in `apps/admin/lib/routes.ts`; the role matrix is `apps/admin/tests/role-matrix.spec.ts`. Open
questions are listed in [../../plans/phase-7-analytics-admin.md](../../plans/phase-7-analytics-admin.md);
P7-PL-01 settles them.

## Steps

### Building blocks

- [ ] **P7-AD-01 — Chart and date-range building blocks**
  - **Do:** Finish the shared pieces: `DateRangePicker` (presets: today, 7, 28, 90 days, custom; kept in the
    URL), `StatCard` (value, change against the previous period, small trend line), `LineChartCard`,
    `BarChartCard`, each with title, tooltip, "View as table" toggle and the four states. Load Recharts lazily.
  - **Where:** `components/charts/`, `components/pickers/date-range-picker.tsx`
  - **Depends on:** Phase 5 minimal versions.
  - **Done when:** a chart card can be added with a query hook and a series definition only.
  - **Tests:** component — empty data shows "No data for this period"; table toggle shows the same numbers;
    date range round-trips through the URL; charts are reachable and readable by keyboard.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the "Phase 5 minimal versions" were not built:
    there is no `components/charts/` and no date-range picker, and Recharts is in `kyp/tech-stack.md` but
    not yet in `apps/admin/package.json`. `/ads/reports` (`features/ads/components/reports-screen.tsx`) has
    its own from and to date fields and range check (`rangeProblem`, `features/ads/lib/report-format.ts`).
    Build the pieces here, take the range rule from that screen, and move the ad reports onto
    `DateRangePicker` so there is one picker.

### Dashboard

- [x] **P7-AD-02 — Full dashboard**
  - **Do:** Replace the welcome page content with the real dashboard: games by status (total, published,
    draft, hidden, archived), pending submissions, total categories, total game launches, active users,
    popular games, recent activity (from the audit log), processing jobs, failed uploads, storage usage,
    advertising performance and revenue summary **only where provider data exists** (otherwise the honest
    "not connected" note). Date-range filter. Each card shows only to users with the matching permission and
    links to its detail screen.
  - **Where:** `features/dashboard/`, `app/(panel)/page.tsx`
  - **Depends on:** P7-AD-01; backend dashboard endpoint.
  - **Done when:** every number matches its detail screen for the same date range.
  - **Tests:** component — each card's four states; cards hidden without the permission; no revenue number is
    shown without provider data. End-to-end — numbers match after creating known activity.
  - **Checked against the code (P6-PL-05, 2026-12-16):** `/` (`app/(panel)/page.tsx`) is more than a
    welcome page now: `WelcomeScreen` with the shortcuts the admin's permissions allow, "Waiting for you"
    (`WaitingForYou`, from `GET /v1/admin/inbox-counts`: submissions pending review, open contact messages
    and game reports; P6-AD-08) and `DashboardNumbers` (games by status, builds in progress and failed, the
    newest builds; `dashboard.view`), all in `features/dashboard/`, tested in `apps/admin/tests/dashboard.spec.ts`.
    Extend this page; do not replace it. Pending submissions are already in "Waiting for you"; processing
    jobs and failed uploads are the builds numbers. For the revenue card, reuse the ad reports' empty text
    ("Revenue reports appear here after the ad provider approves the site and reporting is connected.",
    `reports-screen.tsx`). Whether "recent activity" also needs `audit-logs.view` is a team choice for
    P7-PL-01.
  - **Decided (P7-PL-01, 2026-12-17):** "Recent activity" shows only for admins with `audit-logs.view`. No web
    vitals anywhere ([decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md)).
  - **Built (2026-12-17):** `FullDashboard` (`features/dashboard/components/full-dashboard.tsx`) replaces
    `DashboardNumbers` on `/` and reads `GET /v1/admin/dashboard` once for the chosen days (one loading shape,
    one failure with Try again). **Games and builds** as before (now given the data); **Activity** with a
    **Days shown** select (7, 28, 90 days, `?days=` in the address; `lib/dashboard-range.ts`), **Game
    activity** (totals and one row per day with a CSS bar), **Popular games** and **Ad performance** (the ad
    reports' waiting words while `WAITING_FOR_PROVIDER_APPROVAL`, never a number; provider numbers once they
    report); **Operations** with **Pending submissions**, **Job queues**, **Storage** and **Recent
    activity**. Each card links to its screen (`routes.analytics`, `adReports`, `submissions`, `jobs`,
    `storage`, `auditLog`: the last four added to `lib/routes.ts` with the names the other Phase 7 screens
    use). A `null` part hides its card (`lib/dashboard-parts.ts`, `partView`), and a section with no card is
    hidden; a part in `unavailable` keeps its card with "We could not read … just now." and Try again
    ([BE-0033](../../backend/decisions/BE-0033-dashboard-parts-and-a-part-that-fails.md)). P7-AD-01's charts and
    `DateRangePicker` were not used (built at the same time elsewhere): the bars are plain HTML and the
    range a select, both easy to swap. "Total categories" is not on the dashboard: the contract has no such
    number.
  - **Tests (passed, 2026-12-17):** component `full-dashboard.test.tsx` (14: loading; one failure with the
    request id and Try again; only games and builds without any Phase 7 permission; the last 7 days asked
    by default, a chosen range written to the address and asked for, a range read from the address; the
    activity numbers, each day and the popular games with their links; empty activity; popular games without
    links without `games.view`; ads waiting with no number; provider numbers once reported; pending,
    queues, storage and recent activity with their links; each operations card's empty words; recent
    activity hidden without `audit-logs.view`; an unavailable part's card and its Try again),
    `dashboard-numbers.test.tsx` (now given the data), `dashboard-range.test.ts`, `dashboard-parts.test.ts`,
    `dashboard.api.test.ts`, `app/(panel)/page.test.tsx`; the admin unit suite (253 files, 1844 tests).
    Playwright `tests/dashboard.spec.ts` (7, Desktop Chromium, real API): a Super Admin sees every card, the
    numbers shown equal the API's for the same range (launches, pending submissions, the newest audit entry,
    the ads' waiting state and storage's state when so), each card's link, and the days kept in the address
    and after a reload; a Content Manager sees only Games and builds and Job queues, an Analytics Viewer the
    activity, ads and queues but no submissions, storage or audit log; axe on the full dashboard in both
    themes and for the Analytics Viewer; `accessibility.spec.ts` and `role-matrix.spec.ts` still pass. "Numbers
    match after creating known activity" is checked in the API's integration test with seeded summaries
    (P7-BE-08); creating the activity through the public site is P7-AD-11's and P7-PL-03's scenario.

### Analytics

- [ ] **P7-AD-03 — Analytics overview**
  - **Do:** Build `/analytics`: page views, game player loads, launch attempts, successful loads, failed
    loads, average load time, sessions and session time, favourites, ratings; top games and categories;
    device split; traffic sources. Filters in the URL: date range, game, category, device, country where
    permitted, traffic source, game type. Label clearly the difference between a player load, a launch
    attempt and real gameplay.
  - **Where:** `features/analytics/`, `app/(panel)/analytics/`
  - **Depends on:** P7-AD-01, Phase 3 game picker; backend analytics report endpoints.
  - **Done when:** every filter changes every card consistently.
  - **Tests:** component — filters update the URL and all queries; metric definitions are available as help
    text; four states per card.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the sidebar has no Insights group yet
    (`apps/admin/lib/navigation.ts`); add it with Analytics (`analytics.view`), which the Analytics Viewer
    role expects (roles-and-permissions.md section 4). The game picker and category picker exist
    (`components/pickers/game-picker.tsx`, `category-picker.tsx`).
  - **Decided (P7-PL-01, 2026-12-17):** visitor numbers are labelled "estimated" (per-tab visitors per day).

- [ ] **P7-AD-04 — Analytics sub-reports**
  - **Do:** Build `/analytics/games` (per-game table with launches, load success rate, load time, sessions,
    favourites, ratings, error rate), `/analytics/search` (search terms, counts, terms with no results) and
    `/analytics/errors` (games with the highest failure rates and reasons).
  - **Where:** `features/analytics/`, `app/(panel)/analytics/games|search|errors/`
  - **Depends on:** P7-AD-03
  - **Done when:** tables sort and page on the server and share the overview's filters.
  - **Tests:** component — four states; rates are shown as percentages with the underlying counts in a tooltip.

- [ ] **P7-AD-05 — Game Analytics tab**
  - **Do:** Add the Analytics tab to the game editor: launches, successful and failed loads, load time and
    sessions for that game over a date range, with a link to the full report filtered to the game.
  - **Where:** `features/games/`, `app/(panel)/games/[gameId]/analytics/`
  - **Depends on:** P7-AD-03
  - **Done when:** the tab shows the same numbers as the report filtered to the game.
  - **Tests:** component — tab visible only with `analytics.view`.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the tabs are listed in
    `features/games/lib/editor-tabs.ts` (Basic to Advertising, the last added in P5-AD-07); add `analytics`
    there with its folder beside the others under `app/(panel)/games/[gameId]/`.

### Administration

- [ ] **P7-AD-06 — Audit log viewer**
  - **Do:** Build `/system/audit-log`: table (time, admin, action, resource, summary), filters (admin,
    action, resource type, date range), search by resource id. Drawer with the full entry: before and after
    values, the reason where the entry has one, request id. Read-only: no edit, no delete.
  - **Where:** `features/audit-logs/`, `app/(panel)/system/audit-log/`
  - **Depends on:** Phase 1 `DataTable`; backend audit log endpoint.
  - **Done when:** any sensitive action done in the panel can be found within seconds.
  - **Tests:** component — four states; secret values never appear in before/after (shown as "changed");
    gated by `audit-logs.view`. End-to-end — publish a game, then find the entry.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the server never records the IP address, only
    `ip_hash` (`AuditLog` in `schema.prisma`), so the drawer shows no IP; there is no reason column (a
    reason is in `details` where the action has one); the request id is stored. The action filter's list
    is `AUDIT_ACTIONS` (139 actions, now in `apps/api/src/common/audit/audit-log.ts`; P7-BE-09 moves it to
    `@zappyo/validation`). `components/data-table/` exists. The sidebar's System group has no Audit log
    item yet.
  - **Decided (P7-PL-01, 2026-12-17):** `audit_logs` is append-only (`forbid_update()`); the action filter reads
    `AUDIT_ACTIONS` from `@zappyo/validation`.

- [ ] **P7-AD-07 — Global settings**
  - **Do:** Build the remaining settings screens, one page per group beside the built ones, each in the
    settings sub-navigation and validated by its shared schema:
    General (site name, tagline, default theme) · Branding (logo, icon, favicon) · Maintenance mode
    (switch, message, retry time; typed confirmation; top-bar chip while on) · Game uploads (archive,
    extracted, single-file and media sizes, file count, compression ratio, forbidden file types, upload
    lifetime) · Analytics (own analytics on or off, its thresholds, optional Google Analytics identifier) ·
    and what P7-PL-01 settles for storage retention and game player defaults. Link the settings that other
    screens own: SEO, ad rules, consent, social links (navigation) and the homepage.
  - **Where:** `features/settings/`, `app/(panel)/system/settings/<group>/`
  - **Depends on:** Phase 1 form blocks, Phase 2 media picker; backend settings endpoints.
  - **Done when:** each setting changes real behaviour (checked per group) and nothing here needs a redeploy.
  - **Tests:** component — one test per new group for validation; secrets are write-only (if a group gets
    one); maintenance mode needs typed confirmation. End-to-end — change the site name and see it on the
    public site; lower the upload limit and see the upload widget refuse a larger file.
  - **Plan change (admin P2-AD-26, 2026-12-12):** the screen starts in Phase 2 with its **Games** group
    (trusted external domains, build retention) at `/system/settings/games` and the settings
    sub-navigation. Add the other groups beside it; "Storage retention (inactive builds …)" is already
    there.
  - **Checked against the code (P6-PL-05, 2026-12-16):** five screens are built, each a page of its own
    (there is no `[group]` route): Games (P2-AD-26), Players (`registration` and `player`, P3-AD-10),
    Submissions (open or closed, allowed game types, limits), Email (sender name, Reply-To, staff addresses,
    **Send a test email**) and Contact form (inquiry types) (P6-AD-10). `/system/settings` opens Games.
    The sub-navigation is `SettingsNav` with `SETTINGS_SECTIONS` in
    `features/settings/components/games-settings-screen.tsx`, with the `SettingsGroup` type in
    `lib/routes.ts`. The old list asked for things that are built or decided otherwise: Email is done, and
    the sender address and SMTP stay environment variables (decision 0028 section 6), so there are no SMTP
    secrets here; there is no "message when closed" for submissions and no "theme options" (the default
    theme is part of `general`); social links are the navigation's `SOCIAL` menu (`/navigation`); consent
    is `/ads/consent`. Branding stores storage keys (`logoKey`, `iconKey`, `faviconKey`) while the media
    picker gives ids; SEO solved the same problem by speaking ids
    ([decision 0026](../../decisions/0026-admin-seo-settings-speak-media-ids.md)): choose the same way at
    P7-PL-01. Maintenance mode already works on the website and in the API (P4-FE-13, Phase 1); the
    top-bar chip can sit beside the ads chips (`features/ads/components/ads-status-chips.tsx`) and read
    `maintenance.isEnabled` from the public `GET /v1/settings`, because only `settings.manage` may read the
    group itself. The upload widget reads `GET /v1/admin/upload-limits`, so the upload-limit test works as
    written; the site-name test changes the whole site, so it runs one at a time (P7-PL-03).
  - **Decided (P7-PL-01, 2026-12-17):** new screens for the `analytics` group (fields in [decision 0030](../../decisions/0030-phase-7-analytics-and-administration-rules.md) section 4) and the
    default player behaviour (fields of `games`); Branding speaks media ids, as the SEO settings do
    (decision 0026). No public contact information setting.
  - **Contracts (2026-12-17, [BE-0030](../../backend/decisions/BE-0030-phase-7-contract-details.md)):** the
    groups `analytics` (`AnalyticsSettingsSchema`) and `features` (`FeaturesSettingsSchema`) and
    `games.playerDefaults` (`PlayerDefaultsSchema`) exist. `playerDefaults` has a schema default, so today's
    Games screen still saves (it stores the defaults); once a screen edits the player defaults, every screen
    that saves `games` must send the loaded `playerDefaults` back.

- [ ] **P7-AD-08 — Feature flags**
  - **Do:** Build `/system/feature-flags`: list of flags with a plain description of what each controls,
    current state, who changed it last. Toggle with confirm.
  - **Where:** `features/settings/` (flags), `app/(panel)/system/feature-flags/`
  - **Depends on:** backend feature flags endpoints.
  - **Done when:** toggling a flag changes the behaviour it guards without a redeploy.
  - **Tests:** component — confirm before toggle; unknown flags from the server still render safely.
  - **Checked against the code (P6-PL-05, 2026-12-16):** no flags exist yet, and which ones there will be
    is open (P7-BE-11). Registration and submissions already have their switches on the Players and
    Submissions screens, so they are not flags here. A settings group keeps one `updatedAt` for all its
    values, so "who changed it last" per flag must come from the audit log's `settings.updated` entries.
  - **Decided (P7-PL-01, 2026-12-17):** three flags, `ratings`, `favorites`, `gameReports`, on by default.

- [ ] **P7-AD-09 — Jobs and failed uploads**
  - **Do:** Build `/system/jobs`: a card per queue (waiting, active, failed, completed counts), a jobs table
    with status filter, a drawer with the job log and error, **Retry** for failed builds, and a "Failed
    uploads" view linking each failure to its game and build.
  - **Where:** `features/jobs/`, `app/(panel)/system/jobs/`
  - **Depends on:** Phase 1 `DataTable`; backend jobs status endpoints.
  - **Done when:** an admin can see why a build failed and retry it from here.
  - **Tests:** component — four states; Retry hidden without `builds.upload`; job payloads are shown without
    secrets.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the `system` routes are read-only except retry,
    which is the build's own `POST /v1/admin/games/{gameId}/builds/{buildId}/retry` (`builds.upload`,
    api-design.md); there is no retry for other jobs, so Retry shows on failed builds only. `send-email`
    payloads hold one-time links (P7-BE-08): never show them. The page opens with `games.view`
    (roles-and-permissions.md); the System group has no Jobs item yet.

- [ ] **P7-AD-10 — Storage usage**
  - **Do:** Build `/system/storage`: total used, by bucket (quarantine, games, media), largest games,
    inactive builds that the retention rule will clean with the space they would free, temporary files.
    (The **Clean inactive builds now** action was dropped at P7-PL-01: the nightly job does it.)
  - **Where:** `features/settings/` (storage), `app/(panel)/system/storage/`
  - **Depends on:** P7-AD-01; backend storage usage endpoints.
  - **Done when:** numbers match the build history sizes.
  - **Tests:** component — active builds are never listed for cleanup.
  - **Checked against the code (P6-PL-05, 2026-12-16):** the retention rule is the Games settings
    (`keptInactiveBuilds`, `inactiveBuildMinAgeDays`) and the daily `purge-inactive-builds`; there is no
    admin route for **Clean inactive builds now** yet (P7-BE-08 adds one or the button goes, P7-PL-01).
    Build sizes are `game_builds.total_size_bytes`. Temporary files are each worker's own folder, so the
    figure covers the worker that measured it.
  - **Decided (P7-PL-01, 2026-12-17):** no **Clean inactive builds now** button; numbers come from the latest daily
    `measure-storage-usage` snapshot.

### End-to-end

- [ ] **P7-AD-11 — Phase 7 end-to-end suite**
  - **Do:** Generate known activity (page views, launches, a failed load) through the public site, then
    check the dashboard and reports show it for the right date range. Audit log search. Settings changes
    reaching the public site. Feature flag toggle. Retry a failed job. Extend the role matrix (Analytics
    Viewer sees reports and nothing else). Accessibility scan of new screens, including charts.
  - **Where:** `apps/admin/tests/`
  - **Depends on:** all steps above; frontend Phase 7 event collection.
  - **Done when:** the suite passes in CI.
  - **Tests:** this step is the tests.
  - **Checked against the code (P6-PL-05, 2026-12-16):** there is no `tests/e2e/admin/` (as P5-AD-11
    found). Admin-only checks go in `apps/admin/tests/`: the role matrix (`role-matrix.spec.ts`), the
    accessibility scan (`accessibility.spec.ts`) and the screens. The checks that cross the website and the
    panel (activity reaching the dashboard, settings reaching the site, the audit trail, a flag) are
    P7-PL-03's scenarios in `tests/e2e/`; this step refers to them instead of writing them again. "Retry a
    failed job" means a failed build (P7-AD-09).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Period-over-period change calculation for display, percentage and number formatting, date-range presets | Vitest |
| Integration | Reports, audit log, settings, flags, jobs and storage against the real API (through the end-to-end environment) | Playwright |
| End-to-end | Activity → dashboard and reports; audit trail; settings reach the public site; role matrix | Playwright |
| Manual checks | Read each chart in both themes; check numbers against the database for one day | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] No setting an admin should control is left hardcoded (checked against the settings list in the original spec, section 21).
- [ ] kyp docs updated: [../screens.md](../screens.md), [../roles-and-permissions.md](../roles-and-permissions.md),
      [../security.md](../security.md).

## Docs to update when this plan is finished

- [../screens.md](../screens.md) — final settings groups and report list.
- [../README.md](../README.md), [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P7-AD-02 (revenue card only) | Provider approval and reporting access (see Phase 5) | 2026-12-04 |

"Send test email" is no longer this plan's: it was built in P6-AD-10, and real delivery waits on the
owner's Gmail address and app password in the Phase 6 plans.

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-12 | P7-AD-07: the settings screen starts in Phase 2 with the Games group (admin P2-AD-26). |
| 2026-12-16 | P6-PL-05: checked against the code after Phase 6; a "Checked against the code" line on each step. P7-AD-07 now lists only the groups still to build (General, Branding, Maintenance, Game uploads, Analytics, and what P7-PL-01 settles) and drops the SMTP secrets (decision 0028 section 6); its "Send test email" Blocked row is gone (built in P6-AD-10). P7-AD-02 extends the built dashboard page; P7-AD-06 shows no IP (only a hash is stored); P7-AD-09 retries failed builds only; P7-AD-11 moves to `apps/admin/tests/` and leaves cross-app checks to P7-PL-03. |
| 2026-12-17 | P7-PL-01: reviewed at phase start; owner answers and team choices recorded in decision 0030 and written into the steps as "Decided (P7-PL-01)" lines. "Clean inactive builds now" dropped from P7-AD-10. Status In progress. |
| 2026-12-17 | Phase 7 contracts written ([BE-0030](../../backend/decisions/BE-0030-phase-7-contract-details.md)); a note on P7-AD-07 about `games.playerDefaults`. The dashboard's Phase 7 parts (`AdminDashboardSchema`) are each `null` without their permission. |
| 2026-12-17 | P7-AD-02 ticked: the full dashboard on `/` with the days in the address, a card per Phase 7 part shown only with its permission, an error card for a part the API could not read, and the ad card's waiting words ([BE-0033](../../backend/decisions/BE-0033-dashboard-parts-and-a-part-that-fails.md)). |
