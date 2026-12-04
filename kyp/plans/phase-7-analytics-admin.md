# Phase 7 — Analytics and Administration · Platform overview

| | |
|---|---|
| **Status** | Not started |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phase 3 done (pages and player exist to measure). Best done after Phases 4–6 |
| **Last updated** | 2026-12-04 |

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
| Frontend | [frontend/plans/phase-7-analytics-admin.md](../frontend/plans/phase-7-analytics-admin.md) | The analytics event client, optional Google Analytics behind consent, popular and trending surfaces fed by real data, maintenance mode page |
| Admin panel | [adminpanel/plans/phase-7-analytics-admin.md](../adminpanel/plans/phase-7-analytics-admin.md) | Dashboard with real data, analytics reports, audit log viewer, global settings, feature flags, jobs and storage screens |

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
3. Frontend: event client on existing pages and player → consent-aware Google Analytics → maintenance mode
   Admin panel: dashboard → reports → audit log → settings → jobs and storage
4. Platform: PL-02 → PL-04     (data correctness check, e2e, phase review)
```

## Steps

- [ ] **P7-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 7 plans against the code from Phases 1–6 and correct them. Confirm the
    `Proposed` decisions this phase depends on. Agree with the owner: which events are collected, how long
    raw events are kept, and the default trending window.
  - **Where:** `kyp/plans/`, area `plans/` folders, [../backend/analytics.md](../backend/analytics.md).
  - **Depends on:** Phase 3.
  - **Done when:** each plan's change log has a "reviewed at phase start" line and the retention periods are written down.
  - **Tests:** none (documentation step).

- [ ] **P7-PL-02 — Analytics correctness check**
  - **Do:** Build a scripted "known traffic" run: a fixed number of page views, launch attempts, successful
    loads, failed loads and sessions for known games and devices, plus bot-like traffic that must be
    filtered. Run the rollup jobs and compare every reported number with the known input.
  - **Where:** `tests/e2e/` or an integration test with the worker.
  - **Depends on:** backend ingestion and rollup steps; frontend event client.
  - **Done when:** reported numbers match the known input exactly; bot traffic is excluded; running the
    rollup twice does not double the numbers.
  - **Tests:** this step is the test. It also asserts that iframe loads, launch attempts and real gameplay
    are counted as three separate numbers.

- [ ] **P7-PL-03 — End-to-end scenarios for analytics and settings**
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

- [ ] **P7-PL-04 — Phase review and kyp update**
  - **Do:** Update the roadmap and "Current state". Confirm that every setting in spec section 21 is
    present in the settings screens, and that no public settings endpoint returns a secret. Review the
    Phase 8 plans.
  - **Where:** `kyp/`.
  - **Depends on:** all other Phase 7 steps.
  - **Done when:** `kyp` matches the code.
  - **Tests:** an integration test lists the public settings response and fails if any key marked sensitive
    appears.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Popularity and trending formulas, bot filter rules, date-window calculations, settings validation, flag evaluation (in the area plans) | Vitest |
| Integration | Ingest → queue → batch write → rollup; idempotent rollups; report queries with filters; settings persistence | Vitest + real services |
| End-to-end | Dashboard and reports show real activity; settings and flags take effect; audit log entries | Playwright |
| Manual checks | Google Analytics receives events only after consent (when configured) | — |

## Exit criteria — Phase 7 is done when

- [ ] All steps that are not blocked are ticked in this plan and the three area plans.
- [ ] The correctness check passes: reported numbers equal known input.
- [ ] No analytics write happens synchronously inside a page request.
- [ ] Popular and trending lists come from real, filtered activity with configurable windows.
- [ ] Every setting in spec section 21 is editable, validated and stored; secrets never leave the server.
- [ ] Revenue figures are shown only if they come from a provider; otherwise the screen says they are not available.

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
