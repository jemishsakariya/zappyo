# Phase 7 — Analytics and Administration · Admin panel

| | |
|---|---|
| **Status** | Not started |
| **Area** | Admin panel |
| **Depends on** | Admin Phase 6 done. Backend Phase 7 (analytics aggregation and report endpoints, audit log endpoint, settings and feature flags, job and storage status endpoints). |
| **Last updated** | 2026-12-12 |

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

### Dashboard

- [ ] **P7-AD-02 — Full dashboard**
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

### Administration

- [ ] **P7-AD-06 — Audit log viewer**
  - **Do:** Build `/system/audit-log`: table (time, admin, action, resource, summary), filters (admin,
    action, resource type, date range), search by resource id. Drawer with the full entry: before and after
    values, reason, request id, IP where the server records it. Read-only: no edit, no delete.
  - **Where:** `features/audit-logs/`, `app/(panel)/system/audit-log/`
  - **Depends on:** Phase 1 `DataTable`; backend audit log endpoint.
  - **Done when:** any sensitive action done in the panel can be found within seconds.
  - **Tests:** component — four states; secret values never appear in before/after (shown as "changed");
    gated by `audit-logs.view`. End-to-end — publish a game, then find the entry.

- [ ] **P7-AD-07 — Global settings**
  - **Do:** Build `/system/settings/[group]` with a settings sub-navigation and one form per group, each
    validated by its shared schema:
    General and branding (site name, logo, favicon) · Contact and social · Theme (default theme, selected
    theme options) · Email (sender name and address, SMTP details as write-only secrets, "Send test email") ·
    Game uploads (max ZIP size, max extracted size, max file count, allowed game types) · Game player
    defaults (loading timeout, fullscreen default) · Submissions (open or closed, message when closed) ·
    Registration (player accounts on or off) · Maintenance mode (switch, message; typed confirmation; top-bar
    chip while on) · Storage retention (inactive builds, temporary files) · Analytics (own analytics on or
    off, optional Google Analytics identifier) · Consent (link to the ads consent screen).
  - **Where:** `features/settings/`, `app/(panel)/system/settings/`
  - **Depends on:** Phase 1 form blocks, Phase 2 media picker; backend settings endpoints.
  - **Done when:** each setting changes real behaviour (checked per group) and nothing here needs a redeploy.
  - **Tests:** component — one test per group for validation; secrets are write-only; maintenance mode needs
    typed confirmation. End-to-end — change the site name and see it on the public site; lower the upload
    limit and see the upload widget refuse a larger file.
  - **Plan change (admin P2-AD-26, 2026-12-12):** the screen starts in Phase 2 with its **Games** group
    (trusted external domains, build retention) at `/system/settings/games` and the settings
    sub-navigation. Add the other groups beside it; "Storage retention (inactive builds …)" is already
    there.

- [ ] **P7-AD-08 — Feature flags**
  - **Do:** Build `/system/feature-flags`: list of flags with a plain description of what each controls,
    current state, who changed it last. Toggle with confirm.
  - **Where:** `features/settings/` (flags), `app/(panel)/system/feature-flags/`
  - **Depends on:** backend feature flags endpoints.
  - **Done when:** toggling a flag changes the behaviour it guards without a redeploy.
  - **Tests:** component — confirm before toggle; unknown flags from the server still render safely.

- [ ] **P7-AD-09 — Jobs and failed uploads**
  - **Do:** Build `/system/jobs`: a card per queue (waiting, active, failed, completed counts), a jobs table
    with status filter, a drawer with the job log and error, **Retry** for failed jobs, and a "Failed
    uploads" view linking each failure to its game and build.
  - **Where:** `features/jobs/`, `app/(panel)/system/jobs/`
  - **Depends on:** Phase 1 `DataTable`; backend jobs status endpoints.
  - **Done when:** an admin can see why a build failed and retry it from here.
  - **Tests:** component — four states; Retry hidden without `builds.upload`; job payloads are shown without
    secrets.

- [ ] **P7-AD-10 — Storage usage**
  - **Do:** Build `/system/storage`: total used, by bucket (quarantine, games, media), largest games,
    inactive builds that the retention rule will clean with the space they would free, temporary files.
    Action **Clean inactive builds now** with typed confirmation.
  - **Where:** `features/settings/` (storage), `app/(panel)/system/storage/`
  - **Depends on:** P7-AD-01; backend storage usage endpoints.
  - **Done when:** numbers match the build history sizes; cleanup removes only inactive builds.
  - **Tests:** component — active builds are never listed for cleanup; typed confirmation enforced.

### End-to-end

- [ ] **P7-AD-11 — Phase 7 end-to-end suite**
  - **Do:** Generate known activity (page views, launches, a failed load) through the public site, then
    check the dashboard and reports show it for the right date range. Audit log search. Settings changes
    reaching the public site. Feature flag toggle. Retry a failed job. Extend the role matrix (Analytics
    Viewer sees reports and nothing else). Accessibility scan of new screens, including charts.
  - **Where:** `tests/e2e/admin/`
  - **Depends on:** all steps above; frontend Phase 7 event collection.
  - **Done when:** the suite passes in CI.
  - **Tests:** this step is the tests.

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
| P7-AD-07 ("Send test email" against a real server) | The owner's Gmail address and app password (Gmail is the chosen SMTP server) | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-12 | P7-AD-07: the settings screen starts in Phase 2 with the Games group (admin P2-AD-26). |
