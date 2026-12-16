# Admin Panel — Plans

The admin panel's detailed steps for each of the 8 phases. The rules for plans (status words, step ids, the
template, how to change a plan) are in the root [plans README](../../plans/README.md). Read it first.

- Step ids here are `P<phase>-AD-<number>`, for example `P2-AD-14`.
- Each admin plan depends on the backend plan of the same phase: a screen cannot be finished before its
  endpoints and schemas exist. Each step names what it needs.
- **Re-check each plan when its phase starts.** These plans were written before any code existed.

## Admin plans

Update the status column whenever a plan changes state.

| Phase | Plan | What the admin panel gains | Status |
|---|---|---|---|
| 1 | [Foundation](./phase-1-foundation.md) | The app, the layout shell, login with two-factor, guards, permission helper, API client, table/form/dialog building blocks, admin users and roles | Done |
| 2 | [Universal Game Management](./phase-2-game-management.md) | Categories, tags, media library, games list and editor, upload, processing status, preview, build history, activate and rollback | In progress |
| 3 | [Public Gaming Experience](./phase-3-public-experience.md) | Homepage sections, collections, featured and ordering controls that drive the public site | Done (2026-12-16) |
| 4 | [SEO and CMS](./phase-4-seo-cms.md) | SEO settings and tabs, redirects, robots, reports, CMS pages with revisions, blog, FAQs, navigation | In progress |
| 5 | [Advertising and Monetization](./phase-5-advertising.md) | Providers, placements, units, campaigns, ads.txt, consent, test mode, emergency off, reports (blocked on provider approval) | In progress: every screen built and component-tested (P5-AD-02 and 04 done); the rest wait for the frontend Phase 5 checks, consent and reports for the owner and the providers |
| 6 | [Developer Submission System](./phase-6-developer-submissions.md) | Submissions queue and review, convert to draft, contact and game-report inboxes | Every step built and tested (2026-12-16): the notes thread and status timeline (P6-AD-01), the submissions queue, review screen with its own preview route, review actions and convert to draft (P6-AD-02 to 05), the inboxes (P6-AD-06, 07), the counts (P6-AD-08), the Phase 6 browser suite (P6-AD-09), the settings (P6-AD-10) and the developers (P6-AD-11); waits for the phase review and CI |
| 7 | [Analytics and Administration](./phase-7-analytics-admin.md) | Real dashboard, analytics reports, audit log, global settings, feature flags, jobs and storage | Not started |
| 8 | [Production Hardening](./phase-8-production-hardening.md) | Permission audit, accessibility, browsers, security review, performance, admin guide | Not started |

## Before starting any admin step

1. Read [../README.md](../README.md), [../conventions.md](../conventions.md) and [../ui-ux.md](../ui-ux.md).
2. Check the screen is listed in [../screens.md](../screens.md).
3. Check the step's backend dependency is done.
4. After the step: tick it, update the plan's status and change log, and update any admin doc the change
   made out of date.
