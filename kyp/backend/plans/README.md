# Backend Plans

The backend's step-by-step work for each of the 8 phases. Rules for plans, status words, step ids and the
plan template are in [../../plans/README.md](../../plans/README.md). Read that first.

- Step ids here look like `P<phase>-BE-<number>`, for example `P2-BE-17`.
- Each phase also has an overview plan in `kyp/plans/` with the same file name. It holds the order of work
  across areas, the platform steps (`PL`) and the end-to-end tests.
- **No code without a plan step.** Re-check a phase's plan when the phase starts.

## Backend plan files

| Phase | Plan | What the backend builds | Status |
|---|---|---|---|
| 1 | [phase-1-foundation.md](./phase-1-foundation.md) | API and worker skeleton, config, logging, errors, database, admin auth, two-factor, permissions, audit log base, settings engine, storage package | Done |
| 2 | [phase-2-game-management.md](./phase-2-game-management.md) | Categories, tags, media, games, upload sessions, the build pipeline, preview, activate and rollback, publication workflow | Done, with exceptions accepted by the owner (2026-12-19, decision 0038 point 14: Construct and Unity's decompression fallback are not verified, no build) |
| 3 | [phase-3-public-experience.md](./phase-3-public-experience.md) | Public read endpoints, search, collections, homepage sections, cache refresh, player accounts, favorites, ratings, recently played | Done (2026-12-16) |
| 4 | [phase-4-seo-cms.md](./phase-4-seo-cms.md) | SEO settings, redirects, sitemap data, CMS pages, blog, FAQs, navigation, revisions, scheduled publishing | Done (2026-12-16) |
| 5 | [phase-5-advertising.md](./phase-5-advertising.md) | Ad providers, placements, units, campaigns, public ad config, `ads.txt`, consent settings; reporting is blocked on provider approval | Blocked (P5-BE-11 waits for provider approval and reporting access; every other step is done) |
| 6 | [phase-6-developer-submissions.md](./phase-6-developer-submissions.md) | Submissions, email verification, review workflow, developers, email jobs, contact form, game reports | Blocked (every step built and tested, CI green 2026-12-16; real email delivery waits for the owner's Gmail details) |
| 7 | [phase-7-analytics-admin.md](./phase-7-analytics-admin.md) | Analytics ingestion and rollups, popularity and trending, reports, dashboard, audit-log views, full settings, feature flags | Blocked (built and tested, CI green 2026-12-17; ad revenue numbers and the per-region consent rule wait) |
| 8 | [phase-8-production-hardening.md](./phase-8-production-hardening.md) | Security review, load test, query tuning, backups, monitoring hooks, runbooks | In progress |

Update the status column here and in the plan file whenever a plan changes state.
