# Frontend Plans

The detailed frontend steps for each of the 8 phases.

- **Rules, status words, step ids and the plan template** are in the root
  [../../plans/README.md](../../plans/README.md). Read it first. Frontend step ids are `P<phase>-FE-<nn>`.
- Each phase also has an overview plan at the root (platform steps, order across areas, exit criteria), and
  matching backend and admin panel plans.
- **No code without a plan step.** Tick a step only when its tests pass, and update the status here and in
  the root roadmap in the same commit.
- At the start of each phase, re-read its plan and correct anything the earlier phases changed.

## Frontend plan files

| Phase | Name | Plan | Main frontend result | Status |
|---|---|---|---|---|
| 1 | Foundation | [phase-1-foundation.md](./phase-1-foundation.md) | App skeleton, tokens, base components, shell, theme, API client | Done |
| 2 | Universal Game Management | [phase-2-game-management.md](./phase-2-game-management.md) | Player core, adapters, SDK v1, minimal game page with real builds | Done, with exceptions accepted by the owner (2026-12-19, decision 0038 point 14: Construct, Unity's decompression fallback and the Unity bridge are not verified, no build) |
| 3 | Public Gaming Experience | [phase-3-public-experience.md](./phase-3-public-experience.md) | Home, lists, full game page, search, favorites, recently played, accounts | Done (2026-12-16) |
| 4 | SEO and CMS | [phase-4-seo-cms.md](./phase-4-seo-cms.md) | Metadata, sitemaps, structured data, CMS pages, blog, FAQ, dynamic navigation | Blocked (P4-FE-03's validator check, the owner's) |
| 5 | Advertising and Monetization | [phase-5-advertising.md](./phase-5-advertising.md) | Ad slots, provider adapters, consent, in-game ads | Blocked (live ads wait for Google's approval and the owner's consent tool; every other step is done) |
| 6 | Developer Submission System | [phase-6-developer-submissions.md](./phase-6-developer-submissions.md) | `/submit-game`, contact form, report dialog | Blocked (every step built and tested, CI green 2026-12-16; real email delivery waits for the owner's Gmail details) |
| 7 | Analytics and Administration | [phase-7-analytics-admin.md](./phase-7-analytics-admin.md) | Analytics client, optional Google Analytics, real trending data | Blocked (built and tested, CI green 2026-12-17; ad revenue numbers and the per-region consent rule wait) |
| 8 | Production Hardening | [phase-8-production-hardening.md](./phase-8-production-hardening.md) | Performance, accessibility, cross-browser, monitoring | In progress |

## What the frontend needs from other areas

A frontend step can only be finished when the API it calls exists. Each plan lists these needs under
"Depends on". When the backend step is not ready, mark the frontend step `Blocked` and say which step it
waits for; do not build against made-up data.

| Phase | Needs from backend | Needs from the owner |
|---|---|---|
| 1 | Health endpoint, public settings and navigation resources (may return seed data) | Confirm Proposed frontend decisions |
| 2 | Playable game data for a published game; game files served on the game domain with correct headers | Real Unity, Phaser and HTML5 builds |
| 3 | Public catalogue, search, homepage sections, votes, favorites and history sync, player auth | — (the logo arrived on 2026-12-05) |
| 4 | SEO fields, sitemap data, redirects, CMS pages, blog, FAQ, navigation; revalidation calls | — |
| 5 | Public ad configuration; in-game ad frequency rules | AdSense and H5 Games Ads approval; consent tool choice |
| 6 | Submission, upload session, contact and report endpoints | SMTP details (for verification emails) |
| 7 | Analytics ingestion endpoint; trending and popular data | Google Analytics id (optional) |
| 8 | — | The hosting choice and a production-like environment (the names `zappyo.games` and `play.zappyo.games` are decided); the Sentry project; a Construct and a Unity build; people with real devices for the manual reviews |
