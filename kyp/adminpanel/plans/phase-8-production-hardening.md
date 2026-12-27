# Phase 8 — Production Hardening · Admin panel

| | |
|---|---|
| **Status** | In progress |
| **Area** | Admin panel |
| **Depends on** | Admin Phases 1–7 done. Root Phase 8 platform steps (production stack, real domains, Cloudflare). |
| **Last updated** | 2026-12-27 |

## Goal

No new features. This phase proves the admin panel is safe, accessible, fast enough and consistent before
real staff use it on the live site, and leaves a short guide a non-technical admin can follow.

## Read first

- [../security.md](../security.md), [../testing.md](../testing.md), [../roles-and-permissions.md](../roles-and-permissions.md)
- [../ui-ux.md](../ui-ux.md), [../screens.md](../screens.md)
- [../../security.md](../../security.md), [../../deployment.md](../../deployment.md)
- [../../plans/phase-8-production-hardening.md](../../plans/phase-8-production-hardening.md) — the phase overview

## Checked against the code (P7-PL-04, 2026-12-17)

The Phase 7 phase review read this plan against the code. What already exists is named in each step's
"Checked against the code" line. In short: the admin panel's browser tests are flat files in
`apps/admin/tests/`, not `tests/e2e/admin/…` folders, and every **Where** is corrected to them. The role
matrix covers the eight built-in roles on the screens and API reads of Phases 1–7; axe runs on every screen
in both themes; the security headers, nonce, framing and `robots.txt` are tested; the CSP is enforced; no
ad host is reached; the rich-text editor and the charts load only where used; and the error state shows
the request id. Missing: a custom single-permission role, state-changing calls and gated buttons in the
matrix; tablet and phone widths; a bundle budget; a large seed; the admin guide. The owner questions and
team choices for the phase are in
[../../plans/phase-8-production-hardening.md](../../plans/phase-8-production-hardening.md).

## In scope / Out of scope

- **In:** permission audit per role, accessibility audit, browser and device check, security review,
  performance pass, consistency sweep of states and messages, admin guide, full regression run.
- **Out:** new screens or features. Anything found that needs new work gets its own plan step first.

## Steps

### Permissions

- [x] **P8-AD-01 — Permission audit per role**
  - **Do:** Complete the role matrix test so it covers **every** route in [../screens.md](../screens.md) and
    every gated button, for each built-in role and one custom single-permission role. For each forbidden
    route, also call its API endpoints directly with that role's session and expect `403`. Compare
    [../roles-and-permissions.md](../roles-and-permissions.md) with the backend's permission list and fix
    any difference.
  - **Where:** `apps/admin/tests/role-matrix.spec.ts`, `apps/admin/lib/navigation.ts`,
    `apps/admin/lib/routes.ts`, kyp docs
  - **Depends on:** Phases 1–7.
  - **Done when:** the matrix has no route or action without an expectation, and it passes.
  - **Tests:** end-to-end — full role matrix; a test fails if a route exists in the app but not in the matrix.
  - **Checked against the code (P7-PL-04, 2026-12-17):** `apps/admin/tests/role-matrix.spec.ts` signs in one
    admin per built-in role (eight) and checks every panel route and API read of Phases 1 to 7 by a table
    written by hand, plus a signed-out pass (`401` and the sign-in page). Not there yet: a custom
    single-permission role, the gated buttons, the state-changing API calls, and a test that fails when a
    route exists in the app but not in the matrix (`apps/admin/lib/routes.ts` holds the panel's routes and
    can feed it). The API refuses to start if an admin route has no permission (`permission-guard.ts`),
    which helps the comparison. **Where** was `tests/e2e/admin/role-matrix/` and is corrected.
  - **Built (2026-12-17):** the table moved to `apps/admin/tests/support/panel-routes.ts` (`PANEL_ROUTES`,
    `API_READS`, `API_WRITES`), shared with the security and outage tests. It now covers every route of the app
    (added `/no-access`, the gallery, `/system/settings` and `/games/:game`, which forward), one or more
    state-changing calls per permission (an id that finds nothing or a body the API refuses, so nothing
    changes), the gated controls of the games list, the Publication and Builds tabs, a submission and the
    advertising screens, and a custom role with only `tags.manage` made through the API for the file and
    deleted after it. `appRoutePatterns()` reads the `page.tsx` folders of `apps/admin/app`; a test fails when
    a folder has no row or a row no folder, and another when a permission that changes something has no
    call. [../roles-and-permissions.md](../roles-and-permissions.md) matched the backend's 31 keys and eight
    roles; section 7 named two actions that do not ask for the password again (resetting another admin's
    two-factor, the emergency switches) and is corrected.
  - **Tests (passed, 2026-12-17):** `apps/admin/tests/role-matrix.spec.ts` (9 roles, the two table checks,
    the signed-out pass: 12 tests) in Desktop Chromium, and in the full admin suite on Desktop Chromium (305 passed; the existing game-build-status.spec.ts:101 timed out once under load and passed when run again).

- [x] **P8-AD-02 — Session and two-factor hardening check**
  - **Do:** Verify in the production-like stack: idle timeout and maximum lifetime, sign-out everywhere after
    password change, two-factor optional per admin and enforced at sign-in once on (decision 0019), recovery codes single-use, rate-limit messages,
    re-authentication for sensitive actions (today: changing the password and turning two-factor off ask
    for the password again; any other action that should is a new plan step first).
  - **Where:** `apps/admin/tests/` (`sign-in.spec.ts`, `two-factor.spec.ts`, `account-two-factor.spec.ts`,
    `password-reset.spec.ts`, `account.spec.ts`)
  - **Depends on:** P8-AD-01
  - **Done when:** each behaviour has a passing test.
  - **Tests:** end-to-end — one test per behaviour listed above.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the behaviours are built in the API and tested there:
    idle timeout 2 hours and lifetime 12 hours
    (`apps/api/src/modules/admin-auth/admin-sessions.service.ts`), lockout (`lockout.ts`), a password change
    that ends the other sessions, two-factor with ten single-use recovery codes, and an admin's two-factor
    reset by another admin (`POST /v1/admin/admin-users/:adminUserId/reset-totp`), with integration tests
    beside them. The panel's tests are in `apps/admin/tests/` (the listed files and
    `scenario-1-admin-logs-in.spec.ts`). "Re-authentication for sensitive actions" was open-ended: only
    changing the password and turning two-factor off ask for the password again
    ([../../backend/auth-and-permissions.md](../../backend/auth-and-permissions.md)); **Do** now says so.
    **Where** was `tests/e2e/admin/auth/`.
  - **Built (2026-12-17):** `apps/admin/tests/session-hardening.spec.ts`. The API has no switch to shorten
    its times, so the test moves the session's own `last_seen_at` or `expires_at` back in PostgreSQL and drops
    its 60-second Redis copy, as time passing would: just under two idle hours still works, over two hours
    and past twelve hours end the session (sign-in with `next`, `401`). The panel's idle warning and Sign in
    again run with Playwright's clock. A wrong current password changes nothing; five wrong passwords lock
    the account with the same message as a wrong password. The rate-limit message is shown from the API's
    exact `429`: filling the shared per-address counter would refuse the sign-ins of the tests beside it, and
    the refusal itself is `rate-limiter.integration.test.ts` (testing.md section 8). The other behaviours had
    tests: password change signs out the other sessions (`account.spec.ts`), two-factor asked at sign-in once
    on (`account-two-factor.spec.ts`, `guards.spec.ts`), a recovery code works once (`two-factor.spec.ts`),
    turning two-factor off asks for the password (`account-two-factor.spec.ts`). Not run on the production
    stack: that is P8-AD-10 (P8-PL-11).
  - **Tests (passed, 2026-12-17):** `session-hardening.spec.ts` (7 tests, three times in a row with
    `--repeat-each 3`) and the files named above, in the full admin suite on Desktop Chromium (305 passed; the existing game-build-status.spec.ts:101 timed out once under load and passed when run again).

### Accessibility and devices

- [ ] **P8-AD-03 — Accessibility audit** (automated part built; the screen-reader pass open)
  - **Do:** Run the automated axe scan on every screen in both themes and fix every issue. Do a manual
    keyboard-only pass of the ten most used flows (login, games list, game editor, upload, preview, publish,
    categories reorder, page editor, submission review, settings). Do a screen-reader pass of login, one
    table, one form and one dialog. Check contrast, focus rings, labels, error links, live announcements for
    build status and toasts, reduced motion.
  - **Where:** all of `apps/admin`, `apps/admin/tests/accessibility.spec.ts`
  - **Depends on:** Phases 1–7.
  - **Done when:** zero automated violations at the agreed level (WCAG 2.1 AA) and the manual checklist is
    signed off in this plan's change log.
  - **Tests:** end-to-end — axe scan per route per theme runs in CI and fails on new violations.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the automated part exists:
    `apps/admin/tests/accessibility.spec.ts` runs axe on the screens of Phases 1, 3, 4, 6 and 7 in both
    themes with data loaded, and 44 of the admin test files run axe on their own screens and dialogs (the
    Phase 2 and 5 screens this way). The manual passes have not been done. **Where** was
    `tests/e2e/admin/accessibility/`.
  - **Built (2026-12-17), not ticked:** `accessibility.spec.ts` now walks the role matrix's route table
    (`tests/support/panel-routes.ts`): every screen of Phases 1 to 7 and the not-found page, in both themes,
    with a game, build, category, collection, page, post and submission seeded
    (`tests/support/seeded-items.ts`, shared with the role matrix): zero violations at WCAG 2.1 AA (axe's
    WCAG 2.0 and 2.1 A and AA rules and its best practices). The keyboard pass is automated in
    `keyboard.spec.ts` with `tests/support/keyboard.ts` (Tab and Shift+Tab, Enter, Space and the arrows only;
    every stop must show a focus ring): the ten flows, the error summary moving focus to the field, the
    build status and toasts read by their live regions, and reduced motion, in Chromium, Firefox and WebKit.
    Fixed on the way: focus was left on the page body after a link to another screen (`FocusAfterNavigation`
    in the shell moves it to the main content) and after a button that removes or turns off itself (Next on
    the last page hands it to Previous, a tag added or removed to the tag search, a status action that goes
    to the first one left, `hooks/use-focus-kept-in.ts`); the rich-text editor and the date fields showed no focus ring; the "Add a category"
    select added a category on every change, so moving through it by keyboard added each one (WCAG 3.2.2;
    it now chooses and **Add category** adds); the end of a build (ready or failed) was announced by no live
    region (`BuildStatusPanel` keeps one region for every status); the games list gained the `/` shortcut to
    its search that ui-ux.md section 13 asks for. The screen-reader checklist is in
    [../testing.md](../testing.md) section 8. **Open:** the screen-reader pass and its sign-off by a person
    (Blocked items).
  - **Tests (passed, 2026-12-17):** `accessibility.spec.ts` in Desktop Chromium (105 tests) and in Desktop
    Firefox and Desktop WebKit; `keyboard.spec.ts` (12 tests) in all three desktop engines (36 passed), and
    three times over with the build status specs (45 passed); the admin unit suite (`vitest run`, 270 files,
    1,993 tests); the full admin
    suite on Desktop Chromium (354 passed; the four known local-only screenshot differences of about 3%,
    [../testing.md](../testing.md) section 8, and the upload flow of `keyboard.spec.ts`, which then timed out
    waiting for the file dialog under load: it now listens before the first key, and passed 4 and 3 times
    over after); end-to-end scenarios 2 and 6 (the category select now needs **Add category**).

- [ ] **P8-AD-04 — Browser and device check** (automated part built; real devices open)
  - **Do:** Run the main flows in Chromium, Firefox and WebKit at desktop, tablet and phone widths. Check on
    one real phone and one real tablet: login with two-factor, hide a game, review a submission, read the
    dashboard. Fix layout breaks.
  - **Where:** `apps/admin/playwright.config.ts` (tablet and phone projects), affected components
  - **Depends on:** P8-AD-03
  - **Done when:** the flow suite passes on all three engines; the real-device checklist is signed off.
  - **Tests:** end-to-end — browser and viewport projects in CI.
  - **Checked against the code (P7-PL-04, 2026-12-17):** `apps/admin/playwright.config.ts` has only desktop
    projects (Chromium, Firefox, WebKit); CI runs Chromium on every pull request and Firefox and WebKit on
    `main` only. There is no tablet or phone width, so this step adds those projects
    ([../testing.md](../testing.md) plans responsive runs for Phase 8). No real device has been used.
  - **Built (2026-12-17), automated part:** four projects in `apps/admin/playwright.config.ts` run the main
    flows: **Tablet Chromium** (Galaxy Tab S4 at 768 × 1024, the panel's tablet breakpoint), **Phone
    Chromium** (Pixel 7), **Tablet WebKit** (iPad Mini) and **Phone WebKit** (iPhone 15): sign-in and
    two-factor, the dashboard, a game's status changes (Hide and Disable among them), a submission review,
    and the new `responsive.spec.ts` (no screen scrolls sideways); the tablet also runs `games.spec.ts`, which
    is written for the table. `submissions.spec.ts` now finds the row or, on a phone, the card. Fixed: on a
    phone, the analytics Devices and Traffic sources reports scrolled the whole page sideways, because the
    cells' screen-reader text (absolutely placed) escaped the table's scroll box; every table scroll box is
    now `relative`. The projects are not in the pull-request jobs; the nightly run is P8-PL-11. Firefox has no
    phone emulation, so it runs at desktop width only. **Open:** the check on one real phone and one real
    tablet (manual; Blocked items).
  - **Tests (passed, 2026-12-17):** `--project "Tablet Chromium" --project "Phone Chromium"`: 56 passed;
    `--project "Tablet WebKit" --project "Phone WebKit"`: 56 passed; `responsive.spec.ts` in Desktop
    Chromium.

### Security

- [x] **P8-AD-05 — Security review of the admin panel** (automated checks; the production-stack run is P8-AD-10)
  - **Do:** Go through [../security.md](../security.md) line by line against the built app in the
    production-like stack:
    - headers on every response (final CSP with no unsafe allowance beyond the documented
      `style-src-attr 'unsafe-inline'`, [../security.md](../security.md) section 4; `frame-ancestors`,
      noindex, `no-store`);
    - cookie attributes of `__Host-zappyo_admin`;
    - CSRF: a state-changing request without the token or with a foreign Origin is refused;
    - no third-party requests from any admin screen (assert on the network log);
    - `dangerouslySetInnerHTML` appears only in the files the lint rule allows: the rich-text viewer and the
      fixed theme and sidebar scripts (`packages/config/eslint/react.js`);
    - untrusted text renders as text on the submission, contact and report screens;
    - preview: no admin cookie to the game domain, token required, messages from other origins ignored,
      a request from the previewed game to the admin API refused;
    - secrets never appear in responses, the query cache, logs or the audit drawer;
    - upload: a signed URL cannot be used for another key or after expiry;
    - browser storage holds only UI preferences;
    - source maps are not public; development helpers are off;
    - dependency vulnerability scan is clean or each finding is recorded with a reason.
  - **Where:** `apps/admin/tests/`, `apps/admin/next.config.ts`, kyp docs
  - **Depends on:** Phases 1–7.
  - **Done when:** every line has a passing automated test or a signed manual check; findings are fixed or
    recorded as decisions.
  - **Tests:** end-to-end — one test per bullet where it can be automated.
  - **Checked against the code (P7-PL-04, 2026-12-17):** much is tested already:
    `apps/admin/tests/security-headers.spec.ts` (headers, `noindex` and `no-store` on every screen, a new
    nonce per response, no policy violation, framing refused, `robots.txt`); `advertising.spec.ts` (no ad
    script or ad host); the API's CSRF test (`csrf.integration.test.ts`); a signed part URL cannot write
    another key or read anything (`packages/storage/src/storage.integration.test.ts`; its 300-second expiry
    is checked in `storage.test.ts`, not tried after it ends); `productionBrowserSourceMaps: false`
    (`apps/admin/next.config.ts`); the gallery and the `/api` rewrite are development-only switches
    (`ADMIN_ENABLE_GALLERY`, `ADMIN_API_REWRITE`). Two bullets were wrong and are corrected: the CSP keeps
    `style-src-attr 'unsafe-inline'` on purpose, and `dangerouslySetInnerHTML` is in three files
    (`rich-text-viewer.tsx`, `theme-script.tsx`, `sidebar-script.tsx`), as the lint rule allows.
    [../security.md](../security.md) section 7 names only two of them: fix it in this step. **Where** was
    `tests/e2e/admin/security/`.
  - **Built (2026-12-17):** one test per bullet that can be automated, run against the production build:
    - headers: `security-headers.spec.ts` now checks every route of the role matrix, and that the only
      `'unsafe-…'` source is `style-src-attr 'unsafe-inline'` (a preview route may frame only the game hosts);
    - cookie: `security-review.spec.ts`, `HttpOnly`, `SameSite=Lax`, host-only, `Path=/`, a lifetime of at most
      twelve hours, unreadable from the page (the `__Host-` name and `Secure` over HTTPS are the API's
      integration test; the browser tests run on plain HTTP);
    - CSRF: no token, a wrong token, a foreign, preview or `null` Origin and no Origin each get
      `403 CSRF_FAILED`; the same call with both is accepted;
    - no third-party request on any route (only the panel, the media host and the storage host);
    - `dangerouslySetInnerHTML`: the lint rule and its test (`packages/config/eslint/react.test.js`) allow the
      three files; [../security.md](../security.md) section 7 now names all three;
    - untrusted text: an `<img onerror>` and markup in a contact message and a game report show as text and
      run nothing (with `submissions.spec.ts` and `inboxes.spec.ts`);
    - preview: no admin cookie to the game host (`game-build-preview.spec.ts`, `submissions.spec.ts`), the
      token and the game's request to the admin API refused even with the admin cookie (scenario 5,
      `tests/e2e/scenarios/05-admin-previews-the-game.spec.ts`), messages from other origins ignored
      (`game-preview-frame.test.tsx`);
    - secrets: the AdSense reporting token never in the provider, overview or dashboard answers (so never in
      the query cache, which holds only answers), the audit entry or its drawer; the API's logs redact them
      (`apps/api/src/common/logger/logger.test.ts`);
    - upload: a signed part URL lives at most 15 minutes (the check line's "300 seconds" was a download
      link's unit test), cannot write another key and cannot read; once expired storage refuses it
      (`packages/storage/src/storage.integration.test.ts`, a one-second URL);
    - browser storage: only the theme and sidebar keys, nothing in session storage or IndexedDB, no email or
      CSRF token stored;
    - source maps: no `sourceMappingURL` and every `.map` answers `404`; development helpers off:
      `lib/env.test.ts` (the gallery and the `/api` rewrite only when switched on);
    - dependency scan: the CI job "Dependency audit and secret scan" (`pnpm audit --audit-level=high`) fails
      on a high or critical finding.
    Not run on the production-like stack: P8-AD-10.
  - **Tests (passed, 2026-12-17):** `security-review.spec.ts` (8 tests), `security-headers.spec.ts` (5),
    `pnpm --filter @zappyo/storage test:integration` (14), in the full admin suite on Desktop Chromium (305 passed; the existing game-build-status.spec.ts:101 timed out once under load and passed when run again).

- [ ] **P8-AD-06 — Admin host protection in production**
  - **Do:** With the platform step, apply the extra protection the owner chooses at P8-PL-01 for the admin
    subdomain ([../../deployment.md](../../deployment.md) section 5 offers Cloudflare Access; for example
    firewall access rules),
    and confirm the admin panel is not linked from, or discoverable through, the public site or sitemap.
  - **Where:** `infrastructure/proxy`, Cloudflare configuration (documented), kyp docs
  - **Depends on:** root Phase 8 platform steps; real domains.
  - **Done when:** the admin host answers only as intended and is absent from every sitemap and robots allow list.
  - **Tests:** end-to-end against staging — the sitemap contains no admin URL; admin pages answer with noindex.
  - **Checked against the code (P7-PL-04, 2026-12-17):** no protection is chosen:
    [../../deployment.md](../../deployment.md) section 5 says only "optionally behind Cloudflare Access", so
    **Do** now leaves the choice to the owner (overview open question 3). The admin panel already answers
    `X-Robots-Tag: noindex` and a `robots.txt` that disallows everything (`security-headers.spec.ts`).
  - **Decided (P8-PL-01, 2026-12-17):** still an owner question (P8-PL-02): the Cloudflare plan and whether the
    admin host goes behind Cloudflare Access ([decision
    0031](../../decisions/0031-phase-8-production-rules.md) section 1).

### Quality

- [x] **P8-AD-07 — Performance pass**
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
  - **Checked against the code (P7-PL-04, 2026-12-17):** the rich-text editor loads through `next/dynamic` in
    `apps/admin/components/rich-text/rich-text-field.tsx` and the charts in
    `components/charts/chart-card.tsx`, so the check has something to confirm. No bundle budget exists in
    CI, and no large seed: the demo catalogue is 40 games and 8 categories
    (`scripts/src/demo/demo-catalog.ts`); share the large seed with P8-BE-06.
  - **Built (2026-12-17):** `apps/admin/tests/bundle-budget.spec.ts`, in the pull-request job: the gzipped
    size of every `<script src>` each screen's HTML loads (the website's method), against a budget per
    section about 5% above the size measured (sign-in 372 KiB, most screens 443 to 473, games 545, submissions
    560); the budgets are in [../testing.md](../testing.md) section 8. A second test walks every screen and
    reads the scripts it fetched: ProseMirror (TipTap) only on screens with a rich-text editor, Recharts only
    on the analytics screens. The time to a usable screen and the lists with thousands of games, open at
    first, are built below (large catalogue); the shared JavaScript (about 445 KiB) is recorded, not reduced.
  - **Tests (passed, 2026-12-17):** `bundle-budget.spec.ts` (2 tests) in Desktop Chromium, and in the full admin suite on Desktop Chromium (305 passed; the existing game-build-status.spec.ts:101 timed out once under load and passed when run again).
  - **Built (2026-12-17), large catalogue:** `apps/admin/tests/large-catalogue.perf.ts` with its own config,
    `playwright.large-catalogue.config.ts` (`pnpm --filter @zappyo/admin test:large-catalogue`): the API and
    the production build of the panel on the scratch database of `pnpm db:seed:large` (5,000 games, 400
    tags; the check adds subcategories up to 300 categories) and Redis database 9. It measures in the page,
    median of three after a warm-up, the time to a usable dashboard, games list (page 1 and page 150) and
    game editor (budget 2 s; measured 290 to 460 ms), the games list's status filter, next page, search and
    category filter (budget 1 s; 140 to 340 ms), the tag picker's search (1 s; about 390 ms with its 300 ms
    wait) and Add category (300 ms; 60 ms). Nothing was slow, so no query changed. Not in the pull-request
    job (it needs the scratch database); run by hand, [../testing.md](../testing.md) section 8.
  - **Tests (passed, 2026-12-17):** `test:large-catalogue` (3 tests) twice on `zappyo_perf`, then the
    scratch database dropped; `bundle-budget.spec.ts` again in the full admin suite (354 passed, the same run).

- [x] **P8-AD-08 — Consistency sweep**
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
  - **Checked against the code (P7-PL-04, 2026-12-17):** the error state shows the request id and retries
    (`apps/admin/components/feedback/load-error-state.tsx`, tested in `gallery.spec.ts`). No screenshot
    comparison exists in the admin panel's tests (only the website has baselines), so "screenshot comparison
    of the building blocks" is new work here.
  - **Built (2026-12-17):** `apps/admin/tests/api-outage.spec.ts`: every API call answers `503`
    (`page.route`) and each route shows its heading and the error state with the request id, or (seven forms
    and notices that load nothing) its form; a proxy's HTML `502` still shows the `x-request-id`. Found and
    fixed: eight item screens (an admin, a role, a collection, a page and its revisions, a post and its
    revisions, a category) showed the error with no page heading; they now pass `titleLevel={1}`, as the game,
    developer and submission screens did. `apps/admin/tests/gallery-screenshots.spec.ts` compares the
    gallery's empty states, error state, badges, table, form, drag and drop, skeletons and an open confirm
    dialog in both themes (16 images, drawn here for Desktop Chromium; how CI gets them is in
    [../testing.md](../testing.md) section 8). The screen-by-screen checklist is below.
  - **Tests (passed, 2026-12-17):** `api-outage.spec.ts` (21 tests), `gallery-screenshots.spec.ts` (4, twice
    in a row), in the full admin suite on Desktop Chromium (305 passed; the existing game-build-status.spec.ts:101 timed out once under load and passed when run again).
  - **Checklist (2026-12-17):** every route of [../screens.md](../screens.md) read in code against
    [../ui-ux.md](../ui-ux.md) and [../conventions.md](../conventions.md) (four states, one primary action,
    named confirms, shared badges, plain messages, table state in the URL, the form pattern, tokens only).
    - **Signed-out screens:** pass. Their forms (and the account-security ones) are sign-in flows, not
      create or edit forms: React Hook Form with the shared schema and the `Field` of `@zappyo/ui`, now
      written down as the one exception in [../conventions.md](../conventions.md) section 3.
    - **Account and access:** fixed. My account had three filled buttons (Save name, Change password, Turn
      on two-factor); the last two are now `soft`. The turn-off dialog's "Turn off" is now "Turn off
      two-factor". `/no-access` and the gallery pass.
    - **Dashboard:** fixed. The job queues card drew "Paused" as its own pill; it is now the shared
      `StatusBadge` (new `queue` kind).
    - **Catalogue — Games:** fixed. The status confirms said "Publish", "Hide", "Archive"; now "Publish
      game", "Hide game", "Archive game", and the bulk ones "Publish 3 games" (… "Delete 1 game"). The
      schedule dialog's "Schedule" is "Schedule publishing" (games, pages, posts). The build status panel
      (Builds tab, build details) and both build previews showed a line of text while loading; now skeletons
      (`PreviewSkeleton` for a game frame). The bin, the editor tabs and the lists pass.
    - **Catalogue — Categories, tags, collections, media:** pass.
    - **Submissions:** fixed. The review screen had two filled buttons (Convert to draft game, Add note):
      Add note is now `soft` (also in the inbox drawers). The approve dialog's "Approve" is "Approve
      submission", like "Reject submission". The preview's loading line is a skeleton. Developers pass.
    - **Website:** fixed. Page and post confirms are "Publish page" ("Publish page anyway" while legal review
      waits), "Unpublish page", "Publish post", "Unpublish post"; a revision's "Restore" is "Restore
      revision". Homepage, navigation, the blog's small tables and FAQs pass.
    - **SEO, Advertising, Insights:** pass.
    - **Inbox:** fixed. Add note as above; the game reports table's row label used the raw reason value
      (`NOT_LOADING`) and now uses its label (no row menu or selection reads it yet).
    - **System:** fixed. Feature flags' "Turn off"/"Turn on" are "Turn Ratings off" and the like; a failed
      upload's "Retry" is "Retry build"; the jobs screen's "Paused" is the shared badge. Admin users,
      roles, settings, storage and the audit log pass.
    - **Kept on purpose:** the audit log and the jobs screen show the action key and ids as small code text
      under the plain label (technical records); the unsaved-changes guard uses the browser's own confirm
      (P1-AD-16); the previews' "Getting a private address…" and "Opening the preview…" are steps of work,
      not loading; the On/Off and Shown/Hidden words beside a switch and the "Built-in", "This device" and
      "Private preview" tags are not statuses ([../ui-ux.md](../ui-ux.md) sections 2 and 6 now say so).
    - **Both themes:** nothing changed a colour; every change uses tokens and existing button variants. The
      gallery screenshots of the sections the changes do not touch matched.
  - **Tests (passed, 2026-12-17):** unit: `bulk-actions.test.ts`, `publication.test.ts`,
    `games-screen.test.tsx`, `game-publication-tab.test.tsx`, `page-editor-screen.test.tsx`,
    `page-revisions-screen.test.tsx`, `post-editor-screen.test.tsx`, `post-revisions-screen.test.tsx`,
    `submission-screen.test.tsx`, `submission-preview.test.tsx`, `build-status-panel.test.tsx`,
    `build-preview.test.tsx`, `game-build-preview-tab.test.tsx`, `account.test.tsx` (one primary on My
    account), `two-factor-settings.test.tsx`, `notes-thread.test.tsx`, `status-badge.test.tsx`,
    `jobs-screens.test.tsx`, `full-dashboard.test.tsx`, `feature-flags-screen.test.tsx`, in the whole admin
    unit suite (271 files, 2004 tests). Playwright, Desktop Chromium: `games.spec.ts`,
    `game-publication.spec.ts`, `account-two-factor.spec.ts`, `submissions.spec.ts`, `keyboard.spec.ts`,
    `phase-7-settings.spec.ts`, `phase-7-system.spec.ts`, `inboxes.spec.ts`, `api-outage.spec.ts` and
    `gallery-screenshots.spec.ts`: 62 passed; the 4 screenshot tests failed only on the six images
    [../testing.md](../testing.md) section 8 lists as known local-only differences (status badges, data
    table and confirm dialog, each about 2–3% from CI's narrower text); the other sections matched. The
    scenario and website specs whose confirm labels changed (`tests/e2e`) were type-checked and linted, not
    run here.

- [ ] **P8-AD-09 — Admin guide** (written; the outside reader's walkthrough open)
  - **Do:** Write a short guide for non-technical admins in plain language with screenshots: signing in and
    two-factor, adding a game from a ZIP, previewing, publishing, updating and rolling back, hiding a game in
    an emergency, turning all ads off, reviewing a submission, editing a page, who to ask for access.
  - **Where:** `kyp/adminpanel/admin-guide.md` (linked from [../README.md](../README.md))
  - **Depends on:** P8-AD-08
  - **Done when:** a person who has never seen the panel can publish a game by following the guide.
  - **Tests:** manual — one person outside the team follows the guide end to end; note the result in the change log.
  - **Checked against the code (P7-PL-04, 2026-12-17):** `kyp/adminpanel/admin-guide.md` does not exist yet.
    The actions it describes are all built (emergency disable, all ads off, submission review, page editing,
    versions and rollback).
  - **Built (2026-12-17):** [../admin-guide.md](../admin-guide.md), linked from [../README.md](../README.md):
    signing in and two-factor, adding a game from a ZIP, previewing, publishing, updating and rolling back,
    hiding a game in an emergency, turning all ads off, reviewing a submission, editing a page, who to ask.
    Thirteen pictures (light theme, 1200 × 760, 860 KiB in all) in `kyp/adminpanel/guide-images/`, drawn
    from the real panel by `apps/admin/tests/admin-guide.guide.ts` (`pnpm --filter @zappyo/admin
    guide:images`, the "Admin guide" project, never part of a test run). **Open:** a person outside the team
    follows it end to end (manual; Blocked items).
  - **Tests (passed, 2026-12-17):** the picture script ran (1 passed); the manual walkthrough is not done.

### Final run

- [x] **P8-AD-10 — Full regression on the production-like stack**
  - **Do:** Run the whole admin end-to-end suite (all admin-driven spec scenarios in
    [../testing.md](../testing.md), role matrix, accessibility, security) against the production-like
    Docker stack with real domains and Cloudflare in front, on desktop and mobile browsers. Record what is
    implemented, tested and blocked.
  - **Where:** CI and staging
  - **Depends on:** all steps above.
  - **Done when:** the run is green, or every failure is fixed and the run repeated.
  - **Tests:** this step is the tests.
  - **Checked against the code (P7-PL-04, 2026-12-17):** the suites start their own servers and set
    `BOT_CHECK_MODE=test` and `ANALYTICS_TEST_TRAFFIC=allow` (`apps/admin/playwright.config.ts`), which the
    API refuses in production, and the fixtures read the database. So "against the production-like stack"
    means the release images with test settings, as the overview's P8-PL-11 now says, not production-mode
    staging. It depends on that team choice.
  - **Decided (P8-PL-01, 2026-12-17):** the run uses the release images in the production Compose stack with
    test settings, as the overview's P8-PL-11 ([decision
    0031](../../decisions/0031-phase-8-production-rules.md) section 3).
  - **Built (2026-12-17), not ticked:** [decision 0035](../../decisions/0035-admin-suite-on-the-release-images.md).
    `apps/admin/playwright.config.ts` starts no server with `E2E_EXTERNAL_SERVERS=true` and stops the run
    after `E2E_GLOBAL_TIMEOUT_MINUTES`; the gallery tests skip themselves there ([decision
    0036](../../decisions/0036-release-stack-gallery-and-signed-downloads.md)); the preview and keyboard
    tests take the game hosts' addresses from `tests/support/game-hosts.ts`; `nightly.yml` runs the whole
    suite on the release stack in three jobs (Chromium desktop, tablet and phone; Firefox; WebKit desktop,
    tablet and phone), sharing `.github/actions/release-stack` with the scenarios job. Cloudflare in front
    is not part of the run: it is the owner's hosting choice, still open (P8-PL-01).
  - **Tests:** the changed specs pass against servers started from source (`game-build-preview.spec.ts`,
    `submissions.spec.ts`, `keyboard.spec.ts`: 18 passed, Desktop Chromium, 2026-12-17); the release-stack
    plan tests (11 passed). The step is ticked when the nightly jobs are green.
  - **First nightly run (50097391870, 2026-12-17):** Chromium 365 passed and 49 failed, Firefox 311 and 43,
    WebKit 364 and 45 (one flaky). Fixed: the gallery tests (about 40 per engine) failed because the
    production proxy refuses `/internal/*`, so they skip themselves there and `security-headers.spec.ts`
    checks the refusal (decision 0036); a reviewer's Download of a submission file was refused with `405` by
    the upload host, which let only uploads through: a production bug, fixed in the proxy (decision 0036);
    the signed-out role-matrix test timed out at 30 s (given `test.slow()` earlier the same day). Run again
    locally: `security-headers`, `media`, `form` and `security-review` (24 passed, 1 skipped, Desktop
    Chromium).
  - **Tests (passed, 2026-12-17):** nightly run 50118982428 on commit `2c3a31f`, the whole admin suite on
    the release images behind the production proxy with HTTPS: Chromium desktop, tablet and phone 371
    passed; Firefox 317 passed; WebKit desktop, tablet and phone 370 passed (one flaky, the keyboard test's
    game editor, passed on retry). The skipped tests are the gallery's (decision 0036) and the ones a project
    leaves out by design. CI run 50118966484 on the same commit was green in every job. A run behind
    Cloudflare is not part of this step: the hosting choice is still the owner's (P8-PL-01).

### Follow-ups (2026-12-18)

Gaps the earlier steps recorded as "not built" in [../README.md](../README.md), done while the server-bound
steps wait for the owner.

- [x] **P8-AD-11 — A bin with Undo for pages and posts**
  - **Do:** Give pages and posts what games have (P2-AD-22): Delete becomes **Move to bin**, asked first,
    and the toast offers **Undo**, and a **Bin** screen for each (`/pages/trash`, `/blog/posts/trash`) lists
    the items in the bin with **Restore**. A restored item comes back as a draft (it is off the website while
    in the bin); a restore whose slug is taken again says so and restores nothing. The bin screens need the
    permission that deletes the item.
  - **Where:** `apps/admin/app/(panel)/pages`, `apps/admin/app/(panel)/blog/posts`, `apps/admin/features/pages`,
    `apps/admin/features/blog`, `apps/admin/hooks`, `apps/admin/lib`; the API side is P8-BE-15.
  - **Depends on:** P8-BE-15
  - **Done when:** a deleted page and a deleted post can be brought back from the toast and from the bin,
    and [../conventions.md](../conventions.md) section 4 says pages and posts have a bin.
  - **Tests:** unit — the bin screens' four states, Restore and its slug-taken message, the Undo toast;
    end-to-end — delete a page, Undo; delete a post, restore it from the bin; a role without the delete
    permission gets `/no-access` on both bins (role matrix).
  - **Built (2026-12-18):** `lib/content-bin.ts` (the confirms "Move page to bin", "Restore page" and their
    post forms, the toasts, the failed-restore words) and `hooks/use-move-to-bin-with-undo.ts` (the move,
    then a toast with Undo that restores and reports its own result, as the editor has gone by then);
    `useMovePageToBin` and `useMovePostToBin`; `restorePage`, `restoreBlogPost` and their mutations. The
    pages and posts tables have a **Bin** link and **Move to bin** in the row menu; both editors have a
    **Move to bin** button that opens the list. `PagesBinScreen` and `BlogPostsBinScreen` at
    `/pages/trash` and `/blog/posts/trash` (gated by `pages.manage` and `blog.manage`): the list through
    `?deleted=only`, the title with its address, the status when moved and when it was moved, and
    **Restore** asked first; the API's slug-taken words stay in the dialog. `routes.pagesBin()` and
    `routes.blogPostsBin()`. The role matrix has the two screens, the two `?deleted=only` reads and the two
    restore writes. [../admin-guide.md](../admin-guide.md) section 9 says how the bin works; its page
    editor picture was not taken again, so it still shows the old Delete button. (Taken again in P8-AD-16, 2026-12-19.)
  - **Tests (passed, 2026-12-18):** unit (`apps/admin`) — `pages-bin-screen.test.tsx` (5) and
    `blog-posts-bin-screen.test.tsx` (5): loading, content with `deleted: 'only'`, error with the request
    id, empty, Restore asked first, and the slug-taken message kept in the dialog; `pages-screen.test.tsx`
    (10) and `blog-posts-screen.test.tsx` (8): the Bin link, Move to bin asked first, the toast's Undo
    restoring the item as a draft, and for pages the Undo that fails on a taken slug;
    `page-editor-screen.test.tsx` (19) and `post-editor-screen.test.tsx` (12): Move to bin from the editor
    with Undo, none for an SEO Manager; the two route pages (2 each) and `routes.test.ts`: 72 tests in 9
    files. The whole admin unit suite: 2,022 passed and one upload test timed out at 5 seconds under load,
    which passed when run alone (22). End-to-end (Desktop Chromium, against the real API):
    `content-bin.spec.ts` (2: a page moved to the bin from its row comes back as a draft with Undo; a post
    moved to the bin from its editor is restored from the bin, with axe on the bin and the Restore dialog)
    and `role-matrix.spec.ts` (12, with `/no-access` on both bins for the roles without the permission);
    `bundle-budget.spec.ts` (2: the two bins within the budget, without TipTap).
    The admin typecheck, eslint and prettier on every changed file.

- [x] **P8-AD-12 — A permission refused mid-action reloads the session**
  - **Do:** When the API answers `403 FORBIDDEN` to an action on a screen the admin could open (their
    permissions changed since the page loaded), show the toast "You are no longer allowed to do this." and
    load the session again, so the sidebar and the buttons follow the new permissions at once
    ([../roles-and-permissions.md](../roles-and-permissions.md) section 6). `403 CSRF_FAILED` keeps its own
    handling (one token refresh, then the error).
  - **Where:** `apps/admin/services/api-client.ts`, `apps/admin/lib` (session provider)
  - **Depends on:** —
  - **Done when:** a role change made while an admin works takes effect on their next refused action
    without a manual reload.
  - **Tests:** unit — the client reports a `FORBIDDEN` answer once, not a `CSRF_FAILED` one; the session is
    read again; end-to-end — a Super Admin removes a permission from a signed-in admin's role, the admin's
    next save shows the toast and the button disappears.
  - **Built (2026-12-18):** the API client signals `onForbidden` once for every change (`POST`, `PATCH`,
    `PUT`, `DELETE`) refused with `403 FORBIDDEN`; not for a read (its screen keeps its error state), not for
    `403 CSRF_FAILED` (one token refresh, as before), and the change is never retried.
    `PermissionChangeReload` (`features/auth/components/permission-change-reload.tsx`, in the panel layout
    next to `SessionExpiry`, so the session provider itself needs no router) listens: it shows the error
    toast "You are no longer allowed to do this." (once while it is on screen, so a bulk action's several
    refusals show one) and calls `router.refresh()`, which runs the panel layout again on the server: the
    session is read from the API, `SessionProvider` gets the new permissions, and the sidebar, `useCan` and
    `<Can>` follow; a page the admin may no longer open goes to `/no-access`. A refresh sends no change, so
    it cannot be refused again. The action still reports the API's own message where it reports its errors
    (the form's banner, the dialog, or its error toast).
  - **Tests (passed, 2026-12-18):** unit — `services/api-client.test.ts` (two new tests: a refused change is
    signalled once per request for every write method and never retried, until the listener stops; a refused
    read, `CSRF_FAILED` and `NOT_FOUND` are not) and `features/auth/components/permission-change-reload.test.tsx`
    (new, 4: the toast once, the session reloaded and the gated button gone; one toast for two refusals at
    once; a read, `CSRF_FAILED` and `STALE_UPDATE` leave it alone; no listener after unmount), run with the
    P8-AD-13 files: 6 files, 103 passed. End-to-end — `tests/permission-change.spec.ts` (new): a Super
    Admin takes "Edit games" out of a custom role while its admin has a game's Basic tab open; the admin's
    Save shows the toast once, the Save button goes and the field turns read only, with the typed text
    still there (no manual reload): 1 passed (Desktop Chromium). With `router.refresh()` taken out the same
    test failed on the Save button, so it checks the reload. The whole admin unit suite: 272 files, 2016
    passed (an earlier run of the suite had one timing failure in the existing "asks before the tab closes"
    upload test, which passed on its own four times and in the next full run). ESLint, Prettier and the
    admin typecheck pass.

- [x] **P8-AD-13 — Phone note and the upload limits link**
  - **Do:** Under 768 px, the game upload and the game preview show a short note "A desktop is recommended
    for this." ([../ui-ux.md](../ui-ux.md) section 14). A refused upload that is over a limit links to
    **Settings → Game uploads** (`/system/settings/uploads`) for an admin who may change those settings
    ([../game-management-flow.md](../game-management-flow.md), the upload messages).
  - **Where:** `apps/admin/components/upload`, the game editor's Builds and Preview tabs (`apps/admin/features`
    or wherever they live)
  - **Depends on:** —
  - **Done when:** both show as described, and the link is absent for an admin without the settings
    permission.
  - **Tests:** unit — the note shows only under 768 px; the limit message has the link with the permission
    and not without; end-to-end — the phone project sees the note on the upload screen.
  - **Built (2026-12-18):** `DesktopRecommendedNote` (`components/feedback/desktop-recommended-note.tsx`):
    "A desktop is recommended for this." in a `role="note"` box with `md:hidden`, so CSS alone shows it under
    768 px. It is at the top of the build upload (`GameBuildUpload`, so the Builds tab) and of the game
    editor's preview (`GameBuildPreviewTab`, shown while the player settings load too). The build upload's
    refusals are now `{ message, overLimit }` (`build-upload-rules.ts`): a ZIP over `maxArchiveBytes`, a
    folder over `maxFileCount`, `maxSingleFileBytes` or `maxExtractedBytes`, and the API's
    `413 UPLOAD_TOO_LARGE` are over a limit; a file that is not a ZIP, an empty one, two files dropped and a
    folder file over the fixed 64 MB (not a setting) are not. Over a limit, the message is followed by the
    link "Change the limits in Settings → Game uploads" (`/system/settings/uploads`) when the Builds tab
    gives `limitsSettingsHref`, which it does only with `settings.manage` (the permission of that screen).
  - **Tests (passed, 2026-12-18):** unit — `build-upload-rules.test.ts` (each refusal says whether it is
    over a limit), `game-build-upload.test.tsx` (the note with its `md:hidden` class; the link after a ZIP
    over the limit, a folder over the file count and the API's `UPLOAD_TOO_LARGE`; none for a file that is
    not a ZIP, the 64 MB folder file, an API path refusal, or an admin given no link),
    `game-builds-tab.test.tsx` (the link only with `settings.manage`) and `game-build-preview-tab.test.tsx`
    (the note while the settings load), run with the P8-AD-12 files: 6 files, 103 passed; the whole admin
    unit suite as in P8-AD-12. End-to-end — a new test in `tests/responsive.spec.ts`: on a new game's Builds
    tab the note is in the upload area, visible under 768 px and hidden above: passed on Desktop Chromium
    and Phone Chromium (2). The note's place on the preview screen is checked by the unit test only.

### Follow-ups (2026-12-19)

- [x] **P8-AD-14 — Accent picker in General settings**
  - **Do:** General settings shows the five accents as a labelled choice with a colour sample each, and
    saves `accent` with the group (P8-BE-16).
  - **Where:** `apps/admin/app/(panel)/system/settings/general`, its feature folder.
  - **Depends on:** P8-BE-16.
  - **Done when:** an admin with `settings.manage` can choose the website's accent.
  - **Tests:** a unit test of the form (five choices, the saved value selected, the body sent); a Playwright
    test that chooses Green, saves, reloads and sees Green, then sets Purple back; axe on the screen.
  - **Built (2026-12-19):** General settings has an "Accent colour" radio group after "Theme for new
    visitors": Purple ("From the logo. The default."), Coral, Blue, Violet and Green, each a native radio
    button named by its label (the arrow keys move between them) with a round sample of the accent's fill
    before the name. The sample is hidden from screen readers and coloured by the website's own tokens
    (`data-accent` on the sample, `bg-acc-fill`), so the name, not the colour, tells the choices apart.
    `RadioOption` (`components/form/choice-fields.tsx`) gained an optional `sample`; `ACCENT_OPTIONS` and
    the form schema's `accent` are in `features/settings/lib/general-settings.ts`; the whole group is sent
    on save as before.
  - **Tests (passed, 2026-12-19):** unit `features/settings/components/general-settings-screen.test.tsx`
    (3: the five choices by name, each with a hidden sample carrying its accent; the saved accent, Blue, is
    the one checked; choosing Green sends the whole group with `accent: 'green'`) with
    `phase-7-settings-screens.test.tsx` (2 files, 27 passed); then the whole `apps/admin` unit suite (277
    files, 2,038 passed). Playwright `tests/accent-settings.spec.ts` in Desktop Chromium: Green chosen,
    saved, axe clean, still checked after a reload and `GET /v1/settings` answers `green`; Purple chosen
    with the arrow key from Green, saved, checked after a reload and answered as `purple`; the group put
    back. Run with `tests/phase-7-settings.spec.ts` and `tests/keyboard.spec.ts`: 20 passed. `apps/admin`
    typecheck; eslint and prettier on the changed files.
  - **Fixed after CI (2026-12-19):** the Playwright test failed in Desktop WebKit (CI run 50464982496): WebKit
    does not wrap the arrow key from the last radio choice to the first. The test now presses the up arrow
    (Green to Violet) and then chooses Purple back. Tests (passed, 2026-12-19): `tests/accent-settings.spec.ts`
    in Desktop WebKit and Desktop Chromium, 2 passed.

- [x] **P8-AD-15 — The isolation option says what it costs**
  - **Do:** The game configuration's "Cross-origin isolation" hint says that ads and other embeds are off
    around the game while it is on (P8-FE-12).
  - **Where:** `apps/admin/features/games/components/game-configuration-form.tsx`.
  - **Depends on:** P8-FE-12.
  - **Done when:** the hint matches what the website does.
  - **Tests:** the form's unit test checks the hint.
  - **Built (2026-12-19):** the "Cross-origin isolation" hint now reads "Only for games that need shared
    memory, such as some Unity and Godot builds. While it is on, the game's page on the website shows no ads
    and no other embeds around the game. A change reaches the game within a minute or two.", matching the
    website's isolated game page (P8-FE-12,
    [FE-0035](../../frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md)); described in
    [../game-management-flow.md](../game-management-flow.md) step 5.
  - **Tests (passed, 2026-12-19):** `features/games/components/game-configuration-form.test.tsx` "says that
    cross-origin isolation turns off ads and other embeds around the game (P8-AD-15)" (the file: 32 tests);
    the admin type check and lint on the two files.

- [x] **P8-AD-16 — Admin guide pictures after the bin**
  - **Do:** Draw the guide pictures again (the page editor shows **Move to bin**, not Delete) and update the
    guide's text where the bin changed it.
  - **Where:** `kyp/adminpanel/guide-images/`, [../admin-guide.md](../admin-guide.md).
  - **Depends on:** P8-AD-11.
  - **Done when:** the guide matches the panel.
  - **Tests:** the picture script runs (`pnpm --filter @zappyo/admin guide:images`); `pnpm kyp:check-links`.
  - **Built (2026-12-19):** the picture script drew all thirteen pictures again from the current panel; five
    changed: `page-editor.png` (Revisions and **Move to bin**), `game-builds.png`, `game-publication.png`,
    `no-access.png` and `submission-review.png` (small changes since 2026-12-17). The guide's text already
    described the bin (P8-AD-11), so it needed no change. 852 KiB in all.
  - **Tests (passed, 2026-12-19):** `pnpm --filter @zappyo/admin guide:images` (1 passed); each changed
    picture looked at; `pnpm kyp:check-links`.

### Follow-ups (owner answers, 2026-12-19)

Work the owner's answers of 2026-12-19 call for.

- [x] **P8-AD-17 — Cookiebot in the consent settings**
  - **Do:** The consent screen offers Cookiebot as a tool, with a "Cookiebot Domain Group ID" field and a
    short hint saying where Cookiebot shows it. The form refuses a missing id or one that is not a UUID with
    a plain message before it sends anything; the overview names the tool.
  - **Where:** `apps/admin/features/ads` (consent form and screen, labels).
  - **Depends on:** P8-BE-18.
  - **Done when:** an admin with `ads.manage` can choose Cookiebot and save its Domain Group ID.
  - **Tests:** unit tests of the form schema and body (Cookiebot needs a UUID; the id is kept for Cookiebot,
    dropped for none); the screen's unit test (Cookiebot offered with its hint, the id field named for
    Cookiebot, a wrong id refused, a right one sent); a Playwright test that chooses Cookiebot, saves an id,
    reloads and sees it, then puts the settings back.
  - **Built (2026-12-19):** `consent-form.ts` refuses Cookiebot without a UUID (`cookiebotIdProblem`);
    `ad-labels.ts` names it; `consent-screen.tsx` builds the tool choices from `CONSENT_TOOLS`, shows the
    Cookiebot hint and the "Cookiebot Domain Group ID" field, and its description says the tool runs with ads
    on or off. `tests/support/settings.ts` locks the `consent` group for specs that change it.
  - **Tests (passed, 2026-12-19):** `apps/admin` `features/ads` 9 files, 66 (whole unit suite 277 files,
    2,042); Playwright `consent-settings.spec.ts` with `advertising.spec.ts` (Desktop Chromium) 4: an
    advertising manager chooses Cookiebot, a wrong id is refused, the right one is saved, passes axe, stays
    after a reload and reaches the public ad configuration, and the settings are put back. Typecheck and lint
    clean.

### Follow-ups (2026-12-27)

- [x] **P8-AD-18 — No hydration error from browser extensions**
  - **Do:** `suppressHydrationWarning` on `<body>` in the root layout. Browser extensions (ColorZilla's
    `cz-shortcut-listen`, seen by the owner) add attributes to `<body>` before React starts, and a
    development build reports that as a hydration error. The property covers only `<body>`'s own attributes;
    a real mismatch inside the page still warns.
  - **Where:** `apps/admin/app/layout.tsx`; the website's twin is P8-FE-15.
  - **Depends on:** —
  - **Done when:** the development panel shows no hydration error with such an attribute on `<body>`.
  - **Tests:** a unit test of the layout (`app/layout.test.tsx`), and by hand as in P8-FE-15.
  - **Built and tested (2026-12-27):** reproduced on the development panel's sign-in page, gone with the fix;
    `app/layout.test.tsx` 1 passed, and fails against a copy of the layout without the property.

- [x] **P8-AD-19 — Collapsed sidebar, account button and table edges**
  - **Do:** (owner, 2026-12-27) In the icon column every item is a 40px square in the middle with an 18px
    icon, a thin line between groups, an accent icon for the current page and no scrollbar taking room. The
    account button is as high and round as the theme button. A table's row menu ends 16px from its right
    edge, as the checkbox starts 16px from its left. Found in the owner's picture and fixed too: the Games
    table's headings ran into each other and its icons were squashed, so tables with many columns hide the
    less important ones by the table's own width.
  - **Where:** `components/layout`, `features/auth/components/user-menu.tsx`, `components/data-table`, the
    columns of games, blog posts, game reports and submissions.
  - **Depends on:** —
  - **Done when:** the shell and the tables look as [../ui-ux.md](../ui-ux.md) sections 2 and 4 say, in both
    themes.
  - **Tests:** `tests/shell.spec.ts` (squares in the middle, no scrollbar, equal buttons),
    `tests/data-table.spec.ts` (equal edges), the approved gallery images.
  - **Built and tested (2026-12-27):** the shell and table tests pass in Chromium, Firefox and WebKit. The two
    approved images of the data table are the ones CI drew (run 52119199408; the first try and the retry were
    identical), looked at in both themes; the other gallery images did not change.

- [x] **P8-AD-20 — Dropdowns, checkboxes and radio buttons in our look**
  - **Do:** (owner, 2026-12-27) Every dropdown, checkbox and radio button of the panel is `Select`,
    `Checkbox` or `Radio` of `@zappyo/ui` ([FE-0038](../../frontend/decisions/FE-0038-themed-select-checkbox-and-radio.md)).
  - **Where:** `packages/ui` (P8-FE-16), `components/data-table`, `components/form`, `components/pickers`,
    `features` (two-factor setup, role matrix, merge tags, build status), the gallery.
  - **Depends on:** P8-FE-16.
  - **Done when:** no feature has a raw control (only the preview's hidden device buttons, which draw their
    own look), and every form works with the mouse and the keyboard in Chromium, Firefox and WebKit.
  - **Tests:** `tests/data-table.spec.ts` (the open list's look, Esc), `tests/games.spec.ts` (Esc closes the
    list and not the dialog), `tests/keyboard.spec.ts` (choosing by keyboard and by a typed name with spaces).
  - **Built and tested (2026-12-27):** shell, tables, keyboard, games and forms 125 passed in Chromium, Firefox
    and WebKit (the list's look is skipped in Firefox, which draws its own); 192 more passed in Chromium, axe
    included. In Safari's engine Space or Enter opens a closed dropdown; the arrow keys do not.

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
- [x] kyp docs updated: [../security.md](../security.md), [../testing.md](../testing.md),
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
| P8-AD-03 (screen reader) | A person with NVDA or VoiceOver to run the checklist in [../testing.md](../testing.md) section 8 and sign it off here | 2026-12-17 |
| P8-AD-04 (real devices) | A person with one real phone and one real tablet to run the four flows | 2026-12-17 |
| P8-AD-09 (walkthrough) | A person outside the team to follow the guide | 2026-12-17 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | Recorded decision 0016: the preview review also checks that a previewed game's request to the admin API is refused. |
| 2026-12-17 | P7-PL-04: checked against the code after Phase 7; added "Checked against the code" and a check line on every step. Corrected: every **Where** names the real test files in `apps/admin/tests/` (there are no `tests/e2e/admin/…` folders); P8-AD-02 says which actions ask for the password again; P8-AD-04 adds the missing tablet and phone projects; P8-AD-05 allows the documented `style-src-attr 'unsafe-inline'` and the three files the lint rule lets use `dangerouslySetInnerHTML`; P8-AD-06 leaves the admin host's protection to the owner (nothing was chosen in deployment.md). No step ticked; the status stays Not started. |
| 2026-12-17 | P8-PL-01: reviewed at phase start against the code (the P7-PL-04 check lines stand); decision 0031 settles the team choices this plan names. Status In progress. |
| 2026-12-17 | P8-AD-01, 02, 05 ticked; 04, 07, 08 and 09 partly built (see each step). Role matrix on every route, write and gated control with a custom role; session hardening; security review tests; tablet and phone projects with the table scroll-box fix; per-route JavaScript budgets; API-outage and screenshot tests with the error-heading fix on eight item screens; the admin guide. roles-and-permissions.md section 7 and security.md section 7 corrected; testing.md section 8 added. Three Blocked rows added. |
| 2026-12-17 | After the first CI run of the merged work (run 50037061028): the four status-badge and confirm-dialog screenshots replaced with CI's drawing; the TipTap and Recharts check makes its own game and day of numbers (CI's database is empty); the role matrix waits out a `429` (Firefox passed the 600-a-minute session limit). [../testing.md](../testing.md) sections 4 and 8. |
| 2026-12-17 | CI runs 50043766484 and 50048047788: the two data-table gallery screenshots replaced with CI's drawing, and the building-blocks test now checks every section softly so one run shows them all. A contact or report sent by a test clears the hourly limit again and resends on a `429`, which a parallel test caused in `security-review.spec.ts`. |
| 2026-12-17 | P8-AD-07 ticked: the large-catalogue check (`large-catalogue.perf.ts`, its own config) with budgets for the time to a usable screen, the games list's changes and the pickers, recorded in [../testing.md](../testing.md) section 8; its Blocked row removed. P8-AD-03 built, not ticked: axe on every route of the route table in both themes with data, the ten flows by keyboard only (`keyboard.spec.ts`), and the fixes it found (focus lost after a navigation and after a button that removes itself, focus rings of the editor and the date fields, the category select that added on change, the build's end not announced, the `/` search shortcut); the screen-reader checklist in testing.md section 8; a Blocked row for the screen-reader pass. [../ui-ux.md](../ui-ux.md) section 13 and [../folder-structure.md](../folder-structure.md) updated. |
| 2026-12-17 | Docs pass against the code (no code changed). [../security.md](../security.md): the target design replaced by the verified state, a headers table with the final values and their tests, and a new section 15 (rule, proof, state); storage, saved secrets and reasons as built. [../testing.md](../testing.md): the final browser list (projects by pull request, push to main and nightly), the large-catalogue row, test data as seeded, scenario 19's name and file locations; budgets checked against `bundle-budget.spec.ts` and `large-catalogue.perf.ts`. [../roles-and-permissions.md](../roles-and-permissions.md): built and tested; the SEO Manager does not reach the blog post editor (a gap against decision 0025), "Check the sitemap again", the real 403 message. [../screens.md](../screens.md): real component names, settings groups, the developer gallery, blocked ad screens. [../README.md](../README.md): current state per phase, known gaps and the admin guide link. Also corrected [../conventions.md](../conventions.md), [../folder-structure.md](../folder-structure.md), [../ui-ux.md](../ui-ux.md), [../game-management-flow.md](../game-management-flow.md) and [../decisions/README.md](../decisions/README.md) (every record Accepted); P8-AD-07's stale "Open" line. Only the "kyp docs updated" line of the Definition of done ticked. |
| 2026-12-17 | Fixed a gap the docs pass found against [decision 0025](../../decisions/0025-phase-4-seo-and-content-rules.md) point 3: an SEO Manager now opens a blog post editor read only, with only the SEO card to change (no Revisions, Delete or Publishing; the author, category and tag lists are not asked for), and the API lets `seo.manage` read one post. Tests: `post-editor-screen.test.tsx`, the route guard test, `blogs.integration.test.ts` and the role matrix (its table now lets the SEO Manager into `/blog/posts/:post`). |
| 2026-12-17 | Fixed a gap the docs pass found ([../security.md](../security.md) section 7): the developer screen showed the developer's website as a plain link with no scheme check. `OutsideLink` moved from the submission screen to `components/inbox/outside-link.tsx` and is used on both screens: the address as text, an **Open** button only for `http`/`https`, `rel="noopener noreferrer nofollow"`. Tests: `outside-link.test.tsx` (new), the developer and submission screen tests (72 passed). |
| 2026-12-17 | P8-AD-10 built, not ticked: the admin suite runs against the release images every night ([decision 0035](../../decisions/0035-admin-suite-on-the-release-images.md)): the config's `E2E_EXTERNAL_SERVERS` switch, the gallery opened in `compose.e2e.yml`, the game hosts' addresses from `tests/support/game-hosts.ts`, three nightly jobs sharing `.github/actions/release-stack`. Waiting for the first nightly run. |
| 2026-12-17 | P8-AD-10: the first nightly run on the release images failed on three causes, all fixed ([decision 0036](../../decisions/0036-release-stack-gallery-and-signed-downloads.md)): the gallery is unreachable behind the production proxy, so its tests skip themselves there; the upload host refused a reviewer's signed download (a production bug); the signed-out role-matrix test was too slow. Still not ticked: the next nightly run must be green. |
| 2026-12-17 | P8-AD-08 ticked: the screen-by-screen checklist done for every group of [../screens.md](../screens.md) (the Checklist note on the step). Fixed: confirm buttons that were a bare verb now name what they act on (game status and bulk actions, page and post publish and unpublish, Restore revision, Schedule publishing, Approve submission, Turn off two-factor, the feature flags, Retry build); one filled button on My account and on the submission review (Change password, Turn on two-factor and Add note are `soft`); the queues' "Paused" is the shared `StatusBadge` (`queue` kind); the build status panel and the three previews load with skeletons (`PreviewSkeleton`); the game reports' row label uses the reason's label. [../conventions.md](../conventions.md) (the sign-in forms' exception, named confirms, `PreviewSkeleton`) and [../ui-ux.md](../ui-ux.md) (one primary per screen, the queue, switch, campaign and ad-check badges, tags that are not statuses) updated; the e2e scenarios' confirm labels follow. No deviation needed a redesign, so nothing is left as a follow-up. |
| 2026-12-17 | P8-AD-10: the second nightly run on the release images (50110265363) left one failure per engine (Chromium 370 passed, Firefox 316, WebKit 369 with one flaky): the signed-out role-matrix test opened the gallery, which the production proxy refuses. It now leaves development-only routes out there; passed locally (Desktop Chromium). Still not ticked until a nightly run is green. |
| 2026-12-17 | P8-AD-08 follow-up: CI run 50112650798 on the merged sweep passed every job but one site-wide test, which still clicked the feature-flag dialog's old "Turn off" button (now "Turn Ratings off"); fixed in `site-settings-reach-the-website.spec.ts` and passed locally (4). |
| 2026-12-17 | P8-AD-10 ticked: the admin suite passed on the release images on every engine in nightly run 50118982428 (Chromium 371, Firefox 317, WebKit 370 with one flaky), and CI run 50118966484 was green on the same commit. |
| 2026-12-18 | Added P8-AD-11 (a bin with Undo for pages and posts), P8-AD-12 (a refused permission reloads the session) and P8-AD-13 (the phone note and the upload limits link): the gaps [../README.md](../README.md) listed as not built. |
| 2026-12-18 | P8-AD-12 ticked: a change the API refuses with `403 FORBIDDEN` shows "You are no longer allowed to do this." and reloads the session (`router.refresh()`), so the sidebar and buttons follow the new permissions; reads and `CSRF_FAILED` keep their own handling. [../roles-and-permissions.md](../roles-and-permissions.md) sections 2 and 6, [../conventions.md](../conventions.md) sections 1 and 5, [../testing.md](../testing.md) section 8, [../folder-structure.md](../folder-structure.md) and [../admin-guide.md](../admin-guide.md) updated. |
| 2026-12-18 | P8-AD-13 ticked: the build upload and the build preview say "A desktop is recommended for this." under 768 px, and an upload refused over a limit links to Settings → Game uploads for an admin with `settings.manage`. [../ui-ux.md](../ui-ux.md) section 14, [../game-management-flow.md](../game-management-flow.md), [../screens.md](../screens.md), [../testing.md](../testing.md) section 8 and [../admin-guide.md](../admin-guide.md) updated; the two gaps and the 403 gap removed from [../README.md](../README.md). |
| 2026-12-18 | P8-AD-12 review fix: the refusal "You can only give or take away permissions you hold yourself." (roles and admins, `403 FORBIDDEN` with `missingPermissions`) is a rule of the form, so it no longer shows "You are no longer allowed to do this." or reloads the session; `api-client.test.ts` covers it (with `features/auth`: 14 files, 115 tests passed). |
| 2026-12-18 | P8-AD-11 ticked: pages and posts have a bin. Delete is **Move to bin** with Undo in the toast; `/pages/trash` and `/blog/posts/trash` restore an item as a draft, and a taken slug stays in the dialog. [../conventions.md](../conventions.md) section 4, [../screens.md](../screens.md), [../roles-and-permissions.md](../roles-and-permissions.md), [../folder-structure.md](../folder-structure.md) and the known gaps in [../README.md](../README.md) updated. The step text names the folders that were changed. |
| 2026-12-19 | Added the follow-ups that need nothing from the owner: P8-AD-14 (accent picker), P8-AD-15 (the isolation hint) and P8-AD-16 (guide pictures after the bin). |
| 2026-12-19 | P8-AD-16 ticked: the guide pictures drawn again; the page editor now shows Move to bin. |
| 2026-12-19 | P8-AD-14 ticked: General settings offers the five accent colours as named radio choices with a colour sample each, saved with the group. |
| 2026-12-19 | P8-AD-15 done and ticked: the cross-origin isolation hint says that ads and other embeds are off around the game while it is on, as the website now does (P8-FE-12, FE-0035). |
| 2026-12-19 | P8-AD-14 fix: the accent test failed in Desktop WebKit (no arrow-key wrap from the last radio choice); it now moves up from Green to Violet with the keyboard. |
| 2026-12-19 | P8-AD-17 ticked: the consent screen offers Cookiebot with its Domain Group ID field and hint; a missing or wrong id is refused before sending. |
| 2026-12-27 | P8-AD-18 added and built: attributes that browser extensions add to `<body>` no longer cause a hydration error in development. |
| 2026-12-27 | P8-AD-19 and P8-AD-20 added and built (owner): the collapsed sidebar, the account button and the table's edges line up; dropdowns, checkboxes and radio buttons are in our look ([FE-0038](../../frontend/decisions/FE-0038-themed-select-checkbox-and-radio.md)). The data table's approved pictures are CI's new drawings. |
| 2026-12-27 | The role matrix test failed once in Firefox (run 52121521366): it sent more than 600 admin calls within a minute, so the API answered 429. It now clears that count as it goes, in place of waiting out some of the refusals. No product change. |
