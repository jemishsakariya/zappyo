# Phase 8 — Production Hardening · Admin panel

| | |
|---|---|
| **Status** | Not started |
| **Area** | Admin panel |
| **Depends on** | Admin Phases 1–7 done. Root Phase 8 platform steps (production stack, real domains, Cloudflare). |
| **Last updated** | 2026-12-05 |

## Goal

No new features. This phase proves the admin panel is safe, accessible, fast enough and consistent before
real staff use it on the live site, and leaves a short guide a non-technical admin can follow.

## Read first

- [../security.md](../security.md), [../testing.md](../testing.md), [../roles-and-permissions.md](../roles-and-permissions.md)
- [../ui-ux.md](../ui-ux.md), [../screens.md](../screens.md)
- [../../security.md](../../security.md), [../../deployment.md](../../deployment.md)
- [../../plans/phase-8-production-hardening.md](../../plans/phase-8-production-hardening.md) — the phase overview

## In scope / Out of scope

- **In:** permission audit per role, accessibility audit, browser and device check, security review,
  performance pass, consistency sweep of states and messages, admin guide, full regression run.
- **Out:** new screens or features. Anything found that needs new work gets its own plan step first.

## Steps

### Permissions

- [ ] **P8-AD-01 — Permission audit per role**
  - **Do:** Complete the role matrix test so it covers **every** route in [../screens.md](../screens.md) and
    every gated button, for each built-in role and one custom single-permission role. For each forbidden
    route, also call its API endpoints directly with that role's session and expect `403`. Compare
    [../roles-and-permissions.md](../roles-and-permissions.md) with the backend's permission list and fix
    any difference.
  - **Where:** `tests/e2e/admin/role-matrix/`, `lib/navigation.ts`, kyp docs
  - **Depends on:** Phases 1–7.
  - **Done when:** the matrix has no route or action without an expectation, and it passes.
  - **Tests:** end-to-end — full role matrix; a test fails if a route exists in the app but not in the matrix.

- [ ] **P8-AD-02 — Session and two-factor hardening check**
  - **Do:** Verify in the production-like stack: idle timeout and maximum lifetime, sign-out everywhere after
    password change, two-factor optional per admin and enforced at sign-in once on (decision 0019), recovery codes single-use, rate-limit messages,
    re-authentication for sensitive actions.
  - **Where:** `tests/e2e/admin/auth/`
  - **Depends on:** P8-AD-01
  - **Done when:** each behaviour has a passing test.
  - **Tests:** end-to-end — one test per behaviour listed above.

### Accessibility and devices

- [ ] **P8-AD-03 — Accessibility audit**
  - **Do:** Run the automated axe scan on every screen in both themes and fix every issue. Do a manual
    keyboard-only pass of the ten most used flows (login, games list, game editor, upload, preview, publish,
    categories reorder, page editor, submission review, settings). Do a screen-reader pass of login, one
    table, one form and one dialog. Check contrast, focus rings, labels, error links, live announcements for
    build status and toasts, reduced motion.
  - **Where:** all of `apps/admin`, `tests/e2e/admin/accessibility/`
  - **Depends on:** Phases 1–7.
  - **Done when:** zero automated violations at the agreed level (WCAG 2.1 AA) and the manual checklist is
    signed off in this plan's change log.
  - **Tests:** end-to-end — axe scan per route per theme runs in CI and fails on new violations.

- [ ] **P8-AD-04 — Browser and device check**
  - **Do:** Run the main flows in Chromium, Firefox and WebKit at desktop, tablet and phone widths. Check on
    one real phone and one real tablet: login with two-factor, hide a game, review a submission, read the
    dashboard. Fix layout breaks.
  - **Where:** `tests/e2e/` configuration, affected components
  - **Depends on:** P8-AD-03
  - **Done when:** the flow suite passes on all three engines; the real-device checklist is signed off.
  - **Tests:** end-to-end — browser and viewport projects in CI.

### Security

- [ ] **P8-AD-05 — Security review of the admin panel**
  - **Do:** Go through [../security.md](../security.md) line by line against the built app in the
    production-like stack:
    - headers on every response (final CSP with no unsafe allowances, `frame-ancestors`, noindex, `no-store`);
    - cookie attributes of `__Host-zappyo_admin`;
    - CSRF: a state-changing request without the token or with a foreign Origin is refused;
    - no third-party requests from any admin screen (assert on the network log);
    - `dangerouslySetInnerHTML` appears in exactly one file;
    - untrusted text renders as text on the submission, contact and report screens;
    - preview: no admin cookie to the game domain, token required, messages from other origins ignored,
      a request from the previewed game to the admin API refused;
    - secrets never appear in responses, the query cache, logs or the audit drawer;
    - upload: a signed URL cannot be used for another key or after expiry;
    - browser storage holds only UI preferences;
    - source maps are not public; development helpers are off;
    - dependency vulnerability scan is clean or each finding is recorded with a reason.
  - **Where:** `tests/e2e/admin/security/`, `apps/admin/next.config.ts`, kyp docs
  - **Depends on:** Phases 1–7.
  - **Done when:** every line has a passing automated test or a signed manual check; findings are fixed or
    recorded as decisions.
  - **Tests:** end-to-end — one test per bullet where it can be automated.

- [ ] **P8-AD-06 — Admin host protection in production**
  - **Do:** With the platform step, apply the extra protection chosen in
    [../../deployment.md](../../deployment.md) for the admin subdomain (for example firewall access rules),
    and confirm the admin panel is not linked from, or discoverable through, the public site or sitemap.
  - **Where:** `infrastructure/proxy`, Cloudflare configuration (documented), kyp docs
  - **Depends on:** root Phase 8 platform steps; real domains.
  - **Done when:** the admin host answers only as intended and is absent from every sitemap and robots allow list.
  - **Tests:** end-to-end against staging — the sitemap contains no admin URL; admin pages answer with noindex.

### Quality

- [ ] **P8-AD-07 — Performance pass**
  - **Do:** Measure bundle size per route and the time to a usable screen for the games list, game editor and
    dashboard. Confirm TipTap and Recharts load only where used (uploads use our own small client, AD-0009). Test tables and pickers with a large
    seeded catalogue (thousands of games, hundreds of categories and tags). Fix slow queries with the backend.
    Set a size budget per route in CI.
  - **Where:** `apps/admin`, CI configuration
  - **Depends on:** Phases 1–7; a large seed script (platform or backend step).
  - **Done when:** budgets are met and recorded in [../testing.md](../testing.md); lists stay responsive
    with the large seed.
  - **Tests:** CI — bundle budget check; end-to-end — games list filter and page change complete within the
    agreed time on the large seed.

- [ ] **P8-AD-08 — Consistency sweep**
  - **Do:** Check every screen in [../screens.md](../screens.md) against [../ui-ux.md](../ui-ux.md) and
    [../conventions.md](../conventions.md): the four states exist; one primary action; confirm dialogs name
    the action; status badges use the shared component; messages are plain and free of internal words;
    tables keep state in the URL; forms use the shared pattern; both themes look right. Fix every deviation.
    Simulate an API outage and confirm every screen shows a useful error state with a request id.
  - **Where:** all of `apps/admin`
  - **Depends on:** P8-AD-03
  - **Done when:** the checklist is complete for every screen and recorded in this plan's change log.
  - **Tests:** end-to-end — with the API stopped, each route shows the error state and no blank page;
    screenshot comparison of the building blocks in both themes.

- [ ] **P8-AD-09 — Admin guide**
  - **Do:** Write a short guide for non-technical admins in plain language with screenshots: signing in and
    two-factor, adding a game from a ZIP, previewing, publishing, updating and rolling back, hiding a game in
    an emergency, turning all ads off, reviewing a submission, editing a page, who to ask for access.
  - **Where:** `kyp/adminpanel/admin-guide.md` (linked from [../README.md](../README.md))
  - **Depends on:** P8-AD-08
  - **Done when:** a person who has never seen the panel can publish a game by following the guide.
  - **Tests:** manual — one person outside the team follows the guide end to end; note the result in the change log.

### Final run

- [ ] **P8-AD-10 — Full regression on the production-like stack**
  - **Do:** Run the whole admin end-to-end suite (all admin-driven spec scenarios in
    [../testing.md](../testing.md), role matrix, accessibility, security) against the production-like
    Docker stack with real domains and Cloudflare in front, on desktop and mobile browsers. Record what is
    implemented, tested and blocked.
  - **Where:** CI and staging
  - **Depends on:** all steps above.
  - **Done when:** the run is green, or every failure is fixed and the run repeated.
  - **Tests:** this step is the tests.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | No new units; existing suites must stay green | Vitest |
| Integration | Session, CSRF, upload-URL and preview-token behaviour on the production-like stack | Playwright |
| End-to-end | Full role matrix, accessibility per route and theme, security checks, three browser engines, three widths, API-outage behaviour, full regression | Playwright |
| Manual checks | Keyboard and screen-reader passes, real phone and tablet, guide walkthrough by an outside person | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI and on staging.
- [ ] Lint and type-check pass.
- [ ] Every admin feature in kyp is labelled implemented, tested or blocked — nothing is called done without tests.
- [ ] kyp docs updated: [../security.md](../security.md), [../testing.md](../testing.md),
      [../roles-and-permissions.md](../roles-and-permissions.md), [../screens.md](../screens.md), [../README.md](../README.md).

## Docs to update when this plan is finished

- [../security.md](../security.md) — replace "target design" with the verified state and the final header values.
- [../testing.md](../testing.md) — performance budgets and the final browser list.
- [../README.md](../README.md) — current state and a link to the admin guide.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P8-AD-06, P8-AD-10 (real-domain parts) | Final domain names and hosting choice from the owner | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | Recorded decision 0016: the preview review also checks that a previewed game's request to the admin API is refused. |
