# Phase 8 — Production Hardening · Frontend

| | |
|---|---|
| **Status** | Not started |
| **Area** | Frontend |
| **Depends on** | Frontend Phases 1 to 7 done. A production-like environment from the Phase 8 overview plan (real domains or staging domains, CDN in front). |
| **Last updated** | 2026-12-04 |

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

- [ ] **P8-FE-03 — Image, font and third-party audit**
  - **Do:** Check every image use has `sizes` and dimensions and never requests an oversized file; confirm
    only the LCP image has priority; confirm fonts are self-hosted and preloaded correctly; list every
    third-party request the site can make and confirm each is behind consent and an adapter.
  - **Where:** all of `apps/web`.
  - **Depends on:** P8-FE-01.
  - **Done when:** the audit list has no open item.
  - **Tests:** Playwright — no image is served more than twice its displayed size on the key pages; no
    third-party request before consent; no request to the game domain before Play.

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

- [ ] **P8-FE-06 — Final engine verification**
  - **Do:** Run a real build of every engine the site claims to support through upload, publish and play:
    Unity WebGL, HTML5 Canvas, Phaser, Construct, Godot, PlayCanvas, Three.js, and an external iframe
    game. Update the "engines verified" table. Engines without a tested real build are listed as "not yet
    verified" on `/submit-game` wording and in the docs.
  - **Where:** `tests/fixtures`, `apps/web/tests/player`, [../game-player.md](../game-player.md).
  - **Depends on:** real builds from the owner.
  - **Done when:** the table is complete and honest.
  - **Tests:** one Playwright play test per engine with its real build.

### Security

- [ ] **P8-FE-07 — Enforce the CSP and run the frontend security checks**
  - **Do:** Review CSP reports collected so far, fix the causes, and switch the policy from report-only to
    enforcing. Run every test in section 8 of [../testing.md](../testing.md). Add the build check that
    scans the client bundle for secret-looking values and for server-only module names. Confirm source
    maps are not public. Take part in the project security review for the frontend items.
  - **Where:** `apps/web` CSP builder, CI.
  - **Depends on:** Phases 5 and 7 (provider hosts known).
  - **Done when:** the CSP enforces in the production-like environment with zero violations on all flows,
    including ads in test mode, consent and a playing game.
  - **Tests:** Playwright — all flows run with CSP enforcing and report no violation; framing the site is
    refused; the bundle scan passes; the message-origin, sandbox-token, rich-text and redirect tests pass.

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

### Launch checks

- [ ] **P8-FE-09 — SEO launch check**
  - **Do:** On the production configuration: confirm `noindex` and "disallow all" are **off** for
    production and **on** for every other environment; the canonical host is the final domain everywhere
    (canonical tags, sitemap, Open Graph, JSON-LD); sitemaps validate; sample pages pass the structured
    data validators; the internal-link crawl is clean; 404 and redirects behave; the game domain serves
    `noindex` for build files.
  - **Where:** configuration, `apps/web/tests/seo`.
  - **Depends on:** final domains from the owner.
  - **Done when:** the checklist in [../seo.md](../seo.md) passes on the production configuration.
  - **Tests:** Playwright/crawl against the production-like environment — no `noindex` on indexable pages;
    no staging host in any canonical, sitemap or JSON-LD value; crawl reports zero broken links.

- [ ] **P8-FE-10 — Final documentation pass**
  - **Do:** Read every file in `kyp/frontend` against the code. Fix anything out of date. Remove "target
    design" notes that are now real. Update the current-state lines.
  - **Where:** `kyp/frontend/`.
  - **Depends on:** all steps above.
  - **Done when:** a new person can follow the docs and find the code exactly as described.
  - **Tests:** the kyp link check passes; a second person reviews the docs against the code.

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
| P8-FE-06 | Real builds of Godot, Construct, PlayCanvas and Three.js games from the owner (open question 3) | 2026-12-04 |
| P8-FE-09 | Final domain names from the owner (open question 1) | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | P8-FE-02: plan note from the Phase 3 review — the shared JavaScript is 279 KiB against the 110 kB budget. |
