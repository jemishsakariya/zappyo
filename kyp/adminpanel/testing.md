# Admin Panel — Testing

How we test `apps/admin`. Project-wide testing rules and tools are in [../testing.md](../testing.md). This
file adds what is specific to the admin panel.

> **Status:** in use since Phase 1: unit, component and browser tests (section 2), run in CI. Every plan
> step in [plans/](./plans/README.md) lists the tests it must add. Phase 8 added the hardening checks
> (section 8): the full role matrix, axe and keyboard passes, the tablet and phone projects, the security
> review, the JavaScript and large-catalogue budgets, the outage and screenshot tests. Checked against
> `apps/admin/tests/`, `playwright.config.ts` and the CI workflows on 2026-12-17. Manual items still open:
> the screen-reader pass, the real phone and tablet, and the guide walkthrough (Blocked in the Phase 8 plan).

## 1. Tools

| Level | Tool | Runs against |
|---|---|---|
| Unit | Vitest | Pure functions and hooks, no browser |
| Component | Vitest with a DOM environment and React Testing Library | One component or one screen, with the network stubbed at the API-client boundary |
| End-to-end | Playwright | The real admin app, the real API and the worker (for processed uploads, since P2-AD-02), a real Postgres, Redis, Garage and ClamAV, started with Docker Compose |

The exact DOM environment and stubbing helper are set once in [../testing.md](../testing.md) and reused here.

Component tests use no DOM matcher library: they assert on queries (`getBy…` throws when nothing is found),
`toHaveProperty` and the small readers in `test/dom-text.ts` (`textOf`, `attributeOf`).

## 2. What goes at each level

### Unit tests

Small and fast. They cover logic that has no UI.

| What | Examples of behaviours to test |
|---|---|
| API client | Adds the CSRF header on state-changing calls only; unwraps `{ data, meta }`; turns `{ error }` into `ApiError` with code and request id; stops and signals on `401` |
| URL table state | Reads page, page size, sort, filters and search from the URL; resets page to 1 when a filter changes; ignores unknown parameters |
| Permission helpers | `can()` is true only with the permission; an action needing two permissions needs both |
| Navigation filtering | Items without the permission are removed; empty groups are removed |
| Route helpers | `routes.gameTab(id, 'basic')` builds the right path (`lib/routes.test.ts`) |
| Publish checklist | Each missing requirement produces the right line and the right tab link |
| Status mapping | Every status value in the glossary has a label and a tone; an unknown value falls back safely |
| Formatting | File sizes, durations, dates |
| Build status helpers | Which statuses are final (stop polling); which allow preview, activate, retry, delete |

### Component tests

They render one building block or screen and act like a user.

| What | Examples of behaviours to test |
|---|---|
| `DataTable` | Shows skeleton, rows, empty and error states; sorting and paging update the URL; bulk bar appears on selection; an action with a dialog of its own that is cancelled keeps the selection |
| Form building blocks | Field errors show next to the field; Save is disabled until dirty; server validation errors land on the right fields |
| Unsaved-changes guard | Leaving a dirty form asks first; a clean form does not |
| Stale-update dialog | A `409 STALE_UPDATE` opens the dialog and never overwrites silently |
| `ConfirmDialog` | The named action runs only after confirm; typed confirmation is enforced for high-impact actions; fields inside it and `confirmDisabled` keep the action off until they allow it (also from a row menu's `ConfirmSpec`, P4-AD-13); focus returns to the opener, or to the fallback once the opener is gone |
| `StatusBadge` | Renders text and tone for each kind and value |
| `Can` and sidebar | Hidden without the permission, shown with it |
| Login and two-factor forms | Error messages for wrong password, wrong code, rate limit; code input submits at six digits |
| Build status panel | Each status shows the right text and buttons; polling stops at a final status |
| Game build upload | Limits are shown before choosing; a too-large or non-ZIP file is refused before upload |
| Publish checklist | Publish is disabled while a required line is missing |
| Rich-text editor and viewer | Pasted script tags and event-handler attributes never reach the DOM or the value; the viewer cleans stored HTML again and renders nothing on the server; the link dialog refuses anything but web, `mailto:` and site-path addresses; the toolbar is one tab stop with arrow keys, and Escape leaves the text (`components/rich-text/*.test.tsx`; the editor is found through the `editor` property TipTap puts on its element); the internal link picker links a published game or a visible category, only with `games.view` (`components/pickers/internal-link-picker.test.tsx`) |
| `FaqEditor` | An empty question or answer is refused in the dialog; a new order saves every id once; hidden questions carry a Hidden mark; read only shows no grips, switches or menu (P4-AD-14) |
| Each feature screen | The four states, and that buttons are gated by permission |

Rule: **a component test never checks implementation details** (state variables, class names). It checks
what a user can see and do.

**Time limit.** Admin unit and component tests may take up to 15 seconds each (`testTimeout` in
`apps/admin/vitest.config.ts`), not Vitest's default of 5. A component test clicks through a whole screen in
jsdom, and on the shared CI machine that runs about eight times slower than on a laptop: a 600 ms test here
took over 5 s there. Keep tests fast anyway. A test that is slow locally (over about a second) should fill
long text by pasting, not typing, and should be split when it checks two separate behaviours.

### End-to-end tests

They prove whole journeys with real services.

- **Admin-only browser tests** (security headers, guards, screens, the role matrix, accessibility) live in
  `apps/admin/tests/*.spec.ts`, the same way the website keeps its own in `apps/web/tests/`. They run with
  `pnpm --filter @zappyo/admin test:e2e` against a production build of the admin panel on port 3101 and the
  real API (`apps/admin/playwright.config.ts`). Pull requests run Desktop Chromium; Firefox and WebKit run
  on the main branch, one CI job each ("Browser tests (admin, Firefox)" and "Browser tests (admin, WebKit)"),
  and again every night with the tablet and phone projects (section 8, the final browser list).
- **Test admins** come from `apps/admin/tests/support/admin-accounts.ts`: `createTestAdmin({ roles,
  twoFactor })` writes the admin row and an invite to PostgreSQL the way the seed does, then sets the
  password through the real API. Like a real new admin, it has two-factor off; with `twoFactor: true` it
  also turns two-factor on through the API and returns the secret and recovery codes, so the test can make
  codes (`totpCode`). The admin tests start their own API on port 4101 with `ADMIN_ORIGIN=http://localhost:3101`,
  because the API accepts a change only from the exact admin origin. Every sign-in route shares one
  rate-limit bucket (10 per address in 10 minutes), so `resetSignInLimits()` clears those counters in Redis
  before a test signs in. `signInThroughApi(context, admin)` signs the admin in through the API (with a code when two-factor is on) and
  puts the session cookie in the browser, for tests that start on a panel page. A test that switches to a
  restricted admin to check a read-only screen switches back to a super admin in a `finally`, so the
  `afterEach` that bins its games still runs as an admin who may (P2-AD-15). `tests/support/fixtures.ts`
  wraps this in a Playwright fixture, `signInAs({ roles, twoFactor })`, and adds `waitForSettledPage`,
  `setTheme` and `axeViolations` for the accessibility scans. `latestEmailLink(template,
  to, variable)` reads a link (reset, invite) from the queued `send-email` job in Redis, since development
  and tests have no mail server.
- One admin session may send 600 calls a minute (`global-admin`). The role matrix opens every screen faster
  than a person can, so it clears that count as it goes (`resetAdminCallLimit()`). No browser test checks the
  limit; `rate-limiter.integration.test.ts` does.
- **Five rules keep the tests the same on every browser** (learned when Firefox and WebKit first ran,
  P1-PL-11, with the media tests, P2-AD-03, and with the rich-text editor, P2-AD-04):
  - Build axe scans with `AxeBuilder` from `tests/support/axe.ts`, never from `@axe-core/playwright`
    directly. It first waits up to five seconds for the page's `<title>`, which Next.js streams after the
    content (Firefox reported `document-title` on a page that has one). On Firefox it removes ARIA element
    reflection (`ariaLabelledByElements` and the like) before the scan, because reading it crashes
    Playwright's Firefox 159; axe then reads the `aria-*` attributes and runs every rule.
  - Before typing on a page that was just loaded (not reached by a click inside the panel), call
    `waitForHydration(field)` from `tests/support/hydration.ts`. Text typed before React hydrates stays
    in the box but never reaches the form, which WebKit shows often.
  - The first click after a page load that should open a dialog or a file chooser goes through
    `clickUntil(button, effect)` from the same file (P2-AD-03). Firefox now and then drops that click
    even after `waitForHydration` passed: the button takes focus and nothing happens. `clickUntil` clicks
    again until `effect` (the dialog visible, the `filechooser` event) comes within two seconds. Use it
    only for effects that come at once, so a working click is never repeated. Also in Firefox, Playwright
    may catch only the first file chooser of a page: choose a second file on a freshly loaded page.
  - After a search, wait for its result before clicking a row (`searchAdminUsers()` in
    `tests/support/admin-users-list.ts` does both for the admin users table).
  - In the rich-text editor, wait for focus to come back to the text after a toolbar click before typing
    (TipTap focuses a frame later, and Chromium dropped the first letters). To paste, call the editor's
    own `view.pasteHTML` through the element's `editor` property: Firefox ignores data given to a made-up
    paste event. A browser reports refusing pasted event handlers and styles while the editor reads them in
    a detached document that keeps the page's CSP; those reports are expected, any other is a failure.
    Type into the editor with `typeInEditor(page, text)` from `tests/support/rich-text-typing.ts`, which
    pauses briefly between keys: Firefox, driven at full speed, lost the key after a space now and then
    ("Jump over" arrived as "Jumpver") (P2-AD-06).
- `tests/support/categories.ts` makes the categories a test needs through the API
  (`createTestCategory(page, body)`, or `trackTestCategory(page, id)` for one made through the form) and
  deletes them again with `test.afterEach(deleteTestCategories)`, subcategories first. The browser tests
  share one database, and the API allows at most 500 categories, so a spec that leaves its categories
  behind soon makes every later create fail with `422` (P2-AD-06).
- `tests/support/games.ts` makes draft games in chosen categories through the API (`createTestGame(page,
  title, categoryIds)`, the first category primary), reads them back (`readTestGame`) and moves them to the
  bin after the test (`test.afterEach(deleteTestGames)`, declared before `deleteTestCategories`, since a
  category with games cannot be deleted without a target) (P2-AD-07). An optional fourth argument gives
  the game tags (`createTestGame(page, title, categoryIds, tagIds)`) (P2-AD-08). A game a test makes in the
  panel is binned too once `trackTestGame(page, id)` knows it (P2-AD-10). `markTestGamePublished(id)`
  makes a test game a published external game straight in PostgreSQL, for screens that only show a
  published game's state; the API publishes only a game that meets every requirement (P2-AD-11).
- `tests/support/tags.ts` makes tags through the API (`createTestTag(page, name)`), finds one a test made
  in the panel by its name (`findTestTag`, which also remembers it) and deletes them after the test
  (`test.afterEach(deleteTestTags)`, declared after `deleteTestGames`) (P2-AD-08).
- `tests/support/media-library.ts` uploads an image through the media library (`openLibrary`,
  `uploadInLibrary`, `uniqueName`, `mediaIdOf`) for any test that needs a library file.
- `tests/support/settings.ts` is for tests that change a settings group, which every browser project and
  every other spec shares. `holdGamesSettings()` takes a PostgreSQL advisory lock, so only one test at a
  time changes the Games settings, and returns the function that lets it go. `readGamesSettings(page)` and
  `writeGamesSettings(page, values)` go through the API; a test writes the values it read back after it
  ends, so the other specs keep an empty trusted list (P2-AD-26).
- **Uploads in browser tests** (P2-AD-16, `tests/game-build-upload.spec.ts`) send real files to the local
  storage, and the worker checks them. To drop the connection, route the storage origin
  (`STORAGE_PUBLIC_ENDPOINT`, else `STORAGE_ENDPOINT`, read with `optionalEnv` and `requiredEnv` from
  `tests/support/test-env.ts`), and on the first storage `PUT` call `context.setOffline(true)` and abort
  it; `context.setOffline(false)` brings it back. To pause with a part on the way, hold that part's route
  (do not answer it) until the test has pressed Pause, then abort it. A file over a few megabytes is
  written to `testInfo.outputPath(…)` and chosen by its path: Playwright refuses large buffers. A folder is
  chosen with `chooser.setFiles(fixturePath('folder-upload'))`, which all three browsers take for a
  `webkitdirectory` input.
- **Journeys that cross from the admin panel to the public site** live in `tests/e2e/` at the repository
  root (created by P1-PL-10). They use the helpers above unchanged: `tests/e2e/fixtures/admin-accounts.ts`
  re-exports them through the `@admin-tests/*` path in its tsconfig, so a change here reaches both. The
  Phase 3 screens' effect on the website is checked in `tests/e2e/public-site/` (P3-AD-09); the Phase 4
  content and SEO screens' too (P4-AD-17: a CMS page and its revisions, a redirect, a footer link, hostile
  rich text), with their helpers in `tests/e2e/fixtures/cms-content.ts`.

## 3. End-to-end flows driven by the admin panel

These come from the required scenarios in the original spec (section 23). The number is the spec's scenario
number. The public-site half of a scenario (for example "user discovers and plays the game") is asserted in
the same test, on the public site.

| # | Flow | Key assertions | Phase |
|---|---|---|---|
| 1 | Admin logs in | Password then two-factor code reaches the dashboard; wrong code is refused; a protected URL redirects to login and back | 1 |
| 2 | Admin creates a category | The category appears in the tree and can be chosen in the game editor | 2 |
| 3 | Admin uploads a **real Unity WebGL** ZIP | Upload reaches 100%, the build is created | 2 |
| 4 | System processes the game | Status moves to `READY`; detection says Unity WebGL; entry point is found | 2 |
| 5 | Admin previews the game | The preview frame loads from the game domain; the Unity loader reaches "ready"; no admin cookie is sent to the game domain | 2 |
| 6 | Admin adds game metadata | Each tab saves; the publish checklist turns fully green | 2 |
| 7 | Admin publishes the game | Status is `PUBLISHED`; "View on site" opens the public page | 2 (public check completes in 3) |
| 9 | Admin uploads a new version | The live build stays active while the new one processes; history shows two builds | 2 |
| 10 | Admin rolls back | Activating the older build moves the Active tag; the public page serves the older build | 2 |
| 11–12 | Admin unpublishes the game | Status is `HIDDEN`; the public route answers "not found" | 2 (public check completes in 3) |
| 13 | Admin integrates a **Phaser** game | Real Phaser build: upload → `READY` → preview runs | 2 |
| 14 | Admin integrates a standard **HTML5 Canvas** game | Real HTML5 build: upload → `READY` → preview runs | 2 |
| 15 | Admin integrates an authorised **external iframe** game | URL check passes; preview loads the external game; a non-embeddable URL is refused with the right message | 2 |
| 17 | Admin reviews a submission and converts it to a draft | Queue shows the submission; preview works; approve then convert creates a `DRAFT` game; it is **not** published automatically | 6 |
| 18 | Admin publishes a blog post | Draft → preview → schedule → publish; the post is on the public blog, its category page and the sitemap (`tests/e2e/scenarios/18-admin-publishes-a-blog-post.spec.ts`, P4-AD-17) | 4 |
| 19 | Admin runs an ad campaign | Our own promotions turned on, a placement set to show them, a campaign with a banner run there; the website shows it only where the placement says; a game's Advertising tab and the emergency switch remove ads (`19-admin-runs-an-ad-campaign.spec.ts`) | 5 |
| 20 | Sitemap and metadata update | After publish, unpublish and slug change from the admin panel, the sitemap and page metadata follow; the old slug redirects (`tests/e2e/scenarios/20-sitemap-and-metadata-update.spec.ts`, P4-AD-17) | 4 |
| 21 | Unauthorised access to draft assets is prevented | A preview address without a valid token is refused; a signed-out browser cannot open any panel URL or API route | 2 |
| 22 | Malicious archive extraction is prevented | Uploading the test archives (path traversal, ZIP bomb, symlink) ends in `REJECTED` with the reason shown | 2 |
| 23 | Advertising failure does not interrupt gameplay | With the provider blocked, the game on the public site still loads and plays | 5 |

Scenarios 8 (user plays) and 16 (developer submits) start on the public site and are owned by the frontend
plans; the admin tests reuse their setup.

Each scenario is one file, `tests/e2e/scenarios/NN-….spec.ts` at the repository root, except scenario 3 and
the Unity variants of 4 and 5, which upload the open-source engine samples in
`tests/e2e/real-builds/engine-samples-preview.spec.ts`. CI runs them on every browser and phone project in
the job "Browser tests (scenarios, all browsers)", and every night against the release images
(`.github/workflows/nightly.yml`).

**A game engine is only marked "verified" after its row above has passed with a real build of that engine.**
Real builds are kept in `tests/fixtures/`. Unity is verified with an open-source Unity 6 build downloaded at
test time (decision 0023); only the decompression fallback is not verified: there is no build, and the owner
chose to launch with the open-source samples ([decision 0038](../decisions/0038-owner-launch-answers.md)
point 14; [../testing.md](../testing.md)). A test that waits for something is `Blocked`, never skipped quietly.

## 4. Permission tests per role

Permissions are tested at three levels so a mistake in one is caught by another.

| Level | Test |
|---|---|
| Unit | Navigation filtering and `can()` for each permission |
| Component | Each screen hides its gated buttons without the permission |
| End-to-end | The role matrix below |

### The role matrix test

One Playwright test file (`apps/admin/tests/role-matrix.spec.ts`) signs in once per built-in role and checks
a table of expectations. The table is data written by hand, so adding a screen means adding a row. Phase 1
covers its own routes and API reads; Phase 2 adds each screen as it is built (`/media` and the media list,
P2-AD-03; `/categories` and the category list, P2-AD-05; `/categories/new`, P2-AD-06; `/tags` and the tag
list, P2-AD-08; `/games`, the game list and the category tree every role reads with `games.view`,
P2-AD-09; `/games/new`, P2-AD-10; the editor's Game configuration and Builds tabs of a game that does not
exist, P2-AD-11; its Basic tab, P2-AD-12; the Bin, `/games/trash`, P2-AD-22; the dashboard's numbers on `/` and `GET /dashboard`, P2-AD-23; and, with a game, build and category
seeded for the file, every tab of that game, its build page and preview, the category form and their API
reads, P2-AD-24; `/homepage`, `/collections`, `/collections/new`, a seeded collection's editor and
`/system/settings/players`, with the section, section-type, collection, featured-games and two settings
reads, P3-AD-09; the Phase 4 content and SEO screens with a CMS page and a blog post seeded for the file,
the game SEO tab, and the API reads of pages, posts, blog taxonomy, menus, SEO settings, sitemap status,
reports, redirects and a game's SEO fields for the Content Manager and SEO Manager, P4-AD-17).

**Every route (P8-AD-01, 2026-12-17).** The table now lives in `apps/admin/tests/support/panel-routes.ts`,
shared with the security and outage tests: `PANEL_ROUTES` (every screen and who may open it), `API_READS`
and `API_WRITES` (at least one state-changing call per permission that changes something, sent with an id
that finds nothing or a body the API refuses, so nothing is ever changed). The spec checks, per role:
the sidebar, every route, the gated controls of the games list, a game's Publication and Builds tabs, a
submission and the advertising screens, every read and every write (an allowed write gets past the guard
to a `4xx` that is not `401` or `403`; a forbidden one gets `403`). A **custom role with only
`tags.manage`** is made through the API before the file and deleted after it. Two checks keep the table
whole: one fails when a `page.tsx` folder of `apps/admin/app` has no row (or a row has no folder), the other
when a permission that changes something (every key but `*.view`) has no state-changing call. A role's
session opens every screen before its API calls, which can pass the real limit of 600 admin calls a minute
per session in a slower browser (Firefox in CI): a call answered `429` waits the `Retry-After` time and is
sent again, at most three times. The limit itself is tested by `rate-limiter.integration.test.ts`.
Tests that need a contact message or a game report send it through the public routes
(`tests/support/inbox.ts`), all from one address. They clear the route's hourly limit first, and because a
parallel test can fill it again before the send, a `429` clears it once more and sends again, at most three
times.

For each role and each route in [screens.md](./screens.md):

| Check | Expectation |
|---|---|
| Sidebar | Shows exactly the items the role's permissions allow |
| Open an allowed route | The screen loads |
| Open a forbidden route by typing the URL | The `/no-access` screen |
| Gated buttons on an allowed screen | Present or absent according to the permission |
| Call a forbidden API route directly (with the role's own session) | `403` — proves the API is the real gate, not the UI |

Extra cases:

- A signed-out browser gets a redirect to `/login` for every panel route and `401` from every admin API route.
- A session still waiting for the two-factor code can reach only `/login/two-factor`.
- A custom role with a single permission sees only that screen.
- The last Super Admin cannot be disabled; an admin cannot grant a permission they lack.

## 5. Other checks

| Check | How | When |
|---|---|---|
| Accessibility | Automated axe scan (WCAG 2.1 AA) inside Playwright on every screen of the route table in both themes with data loaded (`apps/admin/tests/accessibility.spec.ts`); the ten most used flows by keyboard only (`keyboard.spec.ts`); a screen-reader pass by a person (section 8) | Each phase for its new screens; full pass in Phase 8 (P8-AD-03) |
| Responsive | Playwright runs the main flows at desktop, tablet and phone widths: the projects **Tablet Chromium**, **Phone Chromium**, **Tablet WebKit** and **Phone WebKit** (section 8) | By hand from P8-AD-04; nightly since P8-PL-11 (`nightly.yml`). Not in the pull-request jobs |
| Browsers | Desktop Chromium on every pull request; Desktop Firefox and Desktop WebKit on every push to `main` and every night; the tablet and phone projects every night (the final list is in section 8) | From Phase 1; nightly since P8-PL-11 |
| Security headers | A test asserts CSP, `X-Robots-Tag`, `frame-ancestors`, `no-store` on every panel route, and that the only `'unsafe-…'` source is `style-src-attr 'unsafe-inline'` (`security-headers.spec.ts`) | Phase 1; every route since P8-AD-05 |
| Untrusted rendering | Text containing a script tag, an `<img onerror>` and markup shows as text on the review, contact and report screens (`submissions.spec.ts`, `inboxes.spec.ts`, `security-review.spec.ts`) | Phase 6; P8-AD-05 |
| Visual consistency | Screenshot comparison of the gallery's building blocks (empty states, error state, badges, table, form, drag and drop, skeletons, an open confirm dialog) in both themes (`gallery-screenshots.spec.ts`, section 8) | From P8-AD-08 |
| API outage | With every API call answering `503`, each route shows its heading and the error state with the request id (`api-outage.spec.ts`) | From P8-AD-08 |
| JavaScript size | A budget per route, and TipTap and Recharts only where used (`bundle-budget.spec.ts`, section 8) | From P8-AD-07 |
| Speed on a large catalogue | The time to a usable dashboard, games list and editor, and the list's and pickers' answers, on 5,000 games, within the budgets of section 8 (`large-catalogue.perf.ts`, its own config) | By hand before a release, from P8-AD-07 |

## 6. Test data

- In CI each run starts from a fresh database, migrated and seeded by `pnpm run setup` (the `services`
  action): the permissions, the eight built-in roles, the first Super Admin and the default settings,
  homepage, menus, policy pages and ad placements. Locally the development database is reused run after run.
- Each test makes the admins it needs with `createTestAdmin({ roles, twoFactor })` (section 2): two-factor
  is off unless asked, and then on with a secret the test keeps to make codes.
- Tests create what they need through the UI or the API. They do not depend on each other's leftovers.
- Tests delete what a limit counts. Locally the browser tests reuse one database run after run, so data
  with a cap (categories: 500) is removed after each test (`tests/support/categories.ts`).
- Two-factor codes in tests are generated from the seeded secret, never bypassed with a "test mode" switch
  in production code.
- Test archives for security cases (path traversal, ZIP bomb, symlink, fake malware test file) live in
  `tests/fixtures/` and are documented there.

## 7. Rules

1. A plan step is done only when its listed tests pass in CI.
2. Tests describe behaviour in plain words: `it('keeps the live build active while a new version is processing')`.
3. No fixed waits (`sleep`). Wait for a visible state: a status badge, a toast, a URL.
4. A failing test is fixed or the code is fixed. Tests are never skipped or deleted to get a green build.
5. A bug fix starts with a test that fails because of the bug.
6. End-to-end tests use roles and labels to find elements (`getByRole('button', { name: 'Publish' })`), the
   same way a user would. This also keeps accessibility honest.

## 8. Phase 8 checks

The hardening checks of [Phase 8](./plans/phase-8-production-hardening.md), in `apps/admin/tests/`. All but the
tablet and phone projects and the large-catalogue check run in the pull-request job (Desktop Chromium).

| Spec | What it proves | Step |
|---|---|---|
| `role-matrix.spec.ts` | Section 4: every route, read and write for every role and a custom role | P8-AD-01 |
| `session-hardening.spec.ts` | The idle limit (two hours) and the lifetime (twelve hours), by moving the session's own times back in PostgreSQL; the idle warning and Sign in again, with Playwright's clock; a wrong current password changes nothing; five wrong passwords lock the account with the same message; the rate-limit message | P8-AD-02 |
| `security-review.spec.ts` | Cookie attributes; CSRF without the token or from another origin; no third-party request on any route; outside text shown as text; a saved secret never in an answer, the audit log or its drawer; a signed upload URL lives at most 15 minutes and writes only its own key; browser storage holds only the theme and sidebar; no source maps | P8-AD-05 |
| `security-headers.spec.ts` | The headers and the policy on every route, with no violation | P8-AD-05 |
| `responsive.spec.ts` | No screen scrolls sideways; with the main flows it runs at tablet and phone widths. The build upload's "A desktop is recommended for this." shows under 768 px and not above (P8-AD-13) | P8-AD-04 |
| `permission-change.spec.ts` | A Super Admin takes a permission out of a role while its admin has a form open: the admin's next save shows "You are no longer allowed to do this." and the Save button goes, without a manual reload | P8-AD-12 |
| `api-outage.spec.ts` | Every route says something useful while the API is down, and a proxy's HTML error still shows the request id | P8-AD-08 |
| `gallery-screenshots.spec.ts` | The building blocks look as approved, in both themes | P8-AD-08 |
| `bundle-budget.spec.ts` | The JavaScript budgets below; TipTap and Recharts load only where used | P8-AD-07 |
| `accessibility.spec.ts` | Zero axe violations (WCAG 2.1 AA) on every screen of `tests/support/panel-routes.ts` and the not-found page, in both themes, with a game, build, category, collection, page, post and submission seeded (`tests/support/seeded-items.ts`); the signed-out screens too | P8-AD-03 |
| `large-catalogue.perf.ts` | The dashboard, games list and game editor are usable, and the list's filters, search and pages and the editor's pickers answer, within the budgets below on 5,000 games (by hand, its own config) | P8-AD-07 |
| `keyboard.spec.ts` | The ten most used flows with the keyboard only, a visible focus ring on every stop, focus after an error and a navigation, the live regions, and reduced motion (below) | P8-AD-03 |

Two behaviours are checked another way, because the browser tests share one address and one clock:

- **The rate limit.** Every browser test signs in from the same address, so filling the real per-address
  counter would refuse the sign-ins of the tests running beside it. The API's refusal is proven where it is
  made (`rate-limiter.integration.test.ts`: `429`, `Retry-After` and `RATE_LIMITED` once the `admin-login`
  bucket is used up); the browser test gives the screen that exact answer.
- **An expired upload URL.** Waiting fifteen minutes in a browser test is not reasonable, so the storage
  package's integration test signs a part URL that lives one second and shows storage refuses it after two
  (`packages/storage/src/storage.integration.test.ts`).

### Accessibility (P8-AD-03)

**The axe scan.** `accessibility.spec.ts` walks the same route table as the role matrix
(`tests/support/panel-routes.ts`), so a new screen is scanned as soon as it is added there. It seeds one of
each item first, so item screens are scanned with data, not their "does not exist" state. The development
gallery is left out here (its skeletons stay busy on purpose); `gallery.spec.ts` scans it.

**The keyboard flows.** `keyboard.spec.ts` uses `tests/support/keyboard.ts`: `tabTo(page, target)` presses
Tab, or Shift+Tab when the target comes before the focus, until the target has focus, and fails on any stop
that shows no focus ring (an outline or ring on the element, its `::before`/`::after`, its label or a close
parent); on failure it lists where focus went. `activate` presses Enter or Space. No click, `fill` or
`selectOption` is used; text is typed with the keyboard. It runs in all three desktop engines: Firefox and
WebKit leave the page after its last stop, and WebKit starts nowhere once focus has fallen back to the page
itself, so they catch a lost focus that Chromium forgives. The flows:

| Flow | What the keys do |
|---|---|
| Login | Email, password and the two-factor code with Enter; focus lands on the main content; the skip link is the first stop and moves focus to the main content |
| Games list | `/` jumps to the search; Next page; Rows per page with the arrow keys; the category filter by typing its name, and its chip removed; Enter opens a game |
| Game editor | Title (the slug follows), Add a category (typeahead, then **Add category**), a tag found by search, Ctrl+S saves (the toast is read); a failed save puts focus on the field with its error as its description; the checklist's "Fix on the Media tab" moves focus to that tab's content |
| Upload and preview | Choose ZIP file with Enter; the build panel's one live region says "Waiting to be processed." and then, in the same element, "This version is ready."; Preview, Play, and the device choice with the arrow keys |
| Publish | The Publish confirm dialog keeps focus inside, the toast says so; Escape on the Hide dialog returns focus to Hide |
| Categories reorder | Space on the grip, Arrow Up, Space; "Order saved"; the grip keeps focus |
| Page editor | Title and the rich-text content (focus ring on the editor's frame); Save draft |
| Submission review | Request changes: an empty message puts focus on it, marked invalid; sent, the status changes |
| Settings | The General tagline saved with the keyboard (the setting is put back afterwards) |
| Reduced motion | With `prefers-reduced-motion: reduce`, nothing on the screen or in a dialog moves; without it, the same screen does |

**Found and fixed by these tests:** focus was left on the page body after a link to another screen
(`components/layout/focus-after-navigation.tsx` now moves it to the main content), and after a button that
removes or turns off itself: Next on the last page, a tag added or removed, a status action such as Publish
([ui-ux.md](./ui-ux.md) section 13); the rich-text editor and the date fields showed no focus ring; the "Add a category" select added a category on every change, so a
keyboard user moving through it added each one (WCAG 3.2.2: it now only chooses, and **Add category** adds);
the end of a build (ready or failed) was not in a live region, because the region that said what the build
was doing was removed when it finished (`BuildStatusPanel` now keeps one region for every status); the
games list had no `/` shortcut to its search ([ui-ux.md](./ui-ux.md) section 13).

**The screen-reader pass (by a person).** Not automated. With NVDA and Firefox on Windows, or VoiceOver and
Safari on macOS, in the light theme, on a production build with demo data. Each line passes when it is
heard as written:

1. **Login:** the page title is read; the email and password fields are read with their labels; a wrong
   password reads the error at once; the two-factor code field is read with its label.
2. **One table (Games):** the table is read with its name and its number of rows and columns; a column
   header says its sort order; the page range under it ("1–25 of 40") is read; a row's actions button names
   its game.
3. **One form (a game's Basic tab):** every field is read with its label and its hint; saving an empty title
   reads the error, and focus is on the title; the toast "Game saved" is read without moving focus.
4. **One dialog (Move to bin):** opening it reads its title and question; Tab stays inside; Escape closes it
   and focus is back on the button that opened it.
5. **Live announcements:** uploading a ZIP reads "Waiting to be processed.", then the steps, then "This
   version is ready." (or why it failed); a toast is read once.

The person signs it off with a row in the change log of
[plans/phase-8-production-hardening.md](./plans/phase-8-production-hardening.md): date, name, screen
reader and browser, and every line that failed. Contrast is checked by axe; the focus rings by
`keyboard.spec.ts`.

### Tablet and phone projects (P8-AD-04)

`apps/admin/playwright.config.ts` has four projects that run the main flows only: sign-in with two-factor,
the dashboard, a game's status changes (hiding it among them), a submission review and
`responsive.spec.ts`; the tablet also runs the games list tests, which are written for the table (on a
phone the table turns into cards, [ui-ux.md](./ui-ux.md) section 14).

| Project | Device | Width |
|---|---|---|
| Tablet Chromium | Galaxy Tab S4 at the iPad Mini's size (its own 712px is below the panel's 768px tablet breakpoint) | 768 × 1024 |
| Phone Chromium | Pixel 7 | 412 × 839 |
| Tablet WebKit | iPad Mini | 768 × 1024 |
| Phone WebKit | iPhone 15 | 393 × 659 |

Run them with `pnpm --filter @zappyo/admin exec playwright test --project "Tablet Chromium" --project "Phone
Chromium" --project "Tablet WebKit" --project "Phone WebKit"`. They are not in the pull-request jobs; since
P8-PL-11 they run every night with Desktop Firefox and Desktop WebKit (`.github/workflows/nightly.yml`, jobs
"Browser tests (admin, …)"). A check on one real phone and one real tablet stays a manual item (P8-AD-04).

### The final browser list

The projects of `apps/admin/playwright.config.ts` and where each runs (checked against `.github/workflows/ci.yml`
and `nightly.yml`, 2026-12-17):

| Project | Browser and size | What it runs | Pull request | Push to `main` | Nightly |
|---|---|---|---|---|---|
| Desktop Chromium | Chrome, 1440 × 900 | Every `*.spec.ts` | Yes | Yes | On the release images |
| Desktop Firefox | Firefox, 1440 × 900 | Every `*.spec.ts` | — | Yes | Yes |
| Desktop WebKit | Safari (WebKit), 1440 × 900 | Every `*.spec.ts` | — | Yes | Yes |
| Tablet Chromium | Galaxy Tab S4 at 768 × 1024 | The main flows and `games.spec.ts` | — | — | Yes |
| Phone Chromium | Pixel 7 | The main flows | — | — | Yes |
| Tablet WebKit | iPad Mini | The main flows and `games.spec.ts` | — | — | Yes |
| Phone WebKit | iPhone 15 | The main flows | — | — | Yes |
| Admin guide | Chrome | Draws the guide's pictures (`*.guide.ts`); never a test run | — | — | — |
| Large catalogue | Chrome, its own config | `large-catalogue.perf.ts` | — | — | — (by hand) |

Every night every project above but the guide and the large catalogue also runs **against the release
images** (P8-AD-10, [decision 0035](../decisions/0035-admin-suite-on-the-release-images.md)): `pnpm
release-stack up` starts the five release images in the production Compose stack behind the production
proxy, with HTTPS on `zappyo.localhost` and the test settings of
`infrastructure/production/check/compose.e2e.yml`, and
`apps/admin/playwright.config.ts` starts nothing when `E2E_EXTERNAL_SERVERS=true`: `E2E_ADMIN_ORIGIN`,
`E2E_API_URL` and the usual variables point at the stack. The jobs "Browser tests (admin on the release
images, …)" run Chromium (desktop, tablet, phone), Firefox (desktop) and WebKit (desktop, tablet, phone).
A test that needs the game hosts' addresses takes them from `tests/support/game-hosts.ts`, never
`games.localhost:8080` written in. The proxy refuses `/internal/*` on every host there, so the tests that
open the building-blocks gallery skip themselves (`tests/support/gallery.ts`, [decision
0036](../decisions/0036-release-stack-gallery-and-signed-downloads.md)) and `security-headers.spec.ts`
checks the refusal instead. On a computer: `pnpm release-stack up`, then the steps it prints, then
`pnpm --filter @zappyo/admin exec playwright test` in the same shell.

Firefox has no phone emulation, so it runs at desktop width only. The admin-driven scenarios of section 3 run
in `tests/e2e/` on its own projects (Desktop Chromium, Firefox and WebKit, Phone Chromium and WebKit, and
Site-wide Chromium for the tests that change the whole site) on every pull request, and every night against
the release images. No real device is used by any of these.

### JavaScript budgets (P8-AD-07)

Measured as for the website ([../frontend/performance.md](../frontend/performance.md) section 11): the
gzipped size of every `<script src>` in the page the server sends, production build, signed in as a Super
Admin. Measured on 2026-12-17; each budget is about 5% above it, so a real increase fails and has to be
looked at. Change a budget only with the reason in the change log of the plan that changes it.

| Screens | Measured | Budget |
|---|---|---|
| Sign-in, two-factor, forgot and reset password | 372 KiB | 390 KiB |
| Submissions and a submission | 560 KiB | 590 KiB |
| Games, the Bin, a new game and every tab of the game editor | 545 KiB | 575 KiB |
| Blog | 492 KiB | 520 KiB |
| Categories | 490 KiB | 515 KiB |
| Pages | 485 KiB | 510 KiB |
| Collections | 482 KiB | 505 KiB |
| Every other screen (dashboard 449, Jobs 473, Homepage 470, Analytics 461) | 443 to 473 KiB | 500 KiB |

- **TipTap (ProseMirror, 145 KiB) and Recharts (121 KiB) are separate chunks** loaded through `next/dynamic`.
  The test walks every screen and reads which scripts the page fetched: ProseMirror only on screens with a
  rich-text editor (seen on a game's Basic and Content tabs), Recharts only on the analytics screens (seen on
  the Categories, Devices and Traffic sources reports with the demo data). To be sure both are really
  measured on an empty database too (CI's), the test makes its own game with one day of numbers: the
  editor on that game's Content tab must fetch TipTap and the Devices report's chart must fetch Recharts;
  the game and its numbers are removed after the test.
- The shared part is large: every panel screen loads about 445 KiB before its own code (the website loads
  279). The framework is about 155 KiB of it; the rest is our shell, Radix, the data table, Zod and the
  schemas. The budgets hold it where it is; making it smaller is not part of P8-AD-07.

### Large catalogue (P8-AD-07)

`tests/large-catalogue.perf.ts` checks that the panel stays quick with thousands of games. It runs only
through its own config, `apps/admin/playwright.large-catalogue.config.ts`, which starts the API (no worker:
nothing is uploaded) and the production build of the panel against a scratch database, never the
development one, and Redis database 9. It is not in the pull-request job; run it by hand before a release
and after a change to the games list, the editor's pickers or their API queries:

```bash
pnpm db:seed:large                                   # zappyo_perf: 60 categories, 400 tags, 5,000 games
pnpm --filter @zappyo/admin test:large-catalogue     # starts its own API and panel; never reuses one
pnpm db:seed:large -- --drop                         # drop the scratch database
docker compose exec redis redis-cli -n 9 flushdb     # the sessions and cached reads of the run
```

The check adds 20 subcategories under each top-level category, so the editor's category select holds 300.
Each time is measured in the page: from the start of the navigation, or from just before the key or click
that starts the change, to the frame where the new data shows and nothing is marked busy
(`aria-busy`). Each measure is taken once to warm the server, then three times; the median must be within
the budget. The budgets are about four times what was measured, so a slower machine passes and a real
slowdown fails. Measured on 2026-12-17 in the development container (medians of two runs):

| Measure | Measured | Budget |
|---|---|---|
| Dashboard, time to a usable screen | 290 to 460 ms | 2,000 ms |
| Games list, time to a usable screen (page 1 and page 150 of 209) | 370 to 455 ms | 2,000 ms |
| Game editor (Basic tab), time to a usable screen | 350 to 455 ms | 2,000 ms |
| Games list: status filter, next page, search, category filter, to the new rows | 140 to 340 ms | 1,000 ms |
| Tag picker: from the first key of a tag's name to its matches (waits 300 ms by design) | 380 to 400 ms | 1,000 ms |
| Category picker: Add category, to the category in the game's list | 60 ms | 300 ms |

Nothing was slow, so no query was changed. The numbers are attached to each test as `timing` annotations
(`--reporter json` prints them).

### Screenshot comparison (P8-AD-08)

`gallery-screenshots.spec.ts` compares each gallery section, and an open confirm dialog, with its approved
image in `apps/admin/tests/__screenshots__/Desktop-Chromium/gallery-screenshots.spec.ts/` (dark and light).
It runs in Desktop Chromium only, in a 1440 × 1800 window, UTC and `en-GB`, with the shell's top bar hidden
while the pictures are taken. A difference above 1% of the pixels fails.

- **The first images were drawn here** (2026-12-17) with `--update-snapshots missing`, by the development
  container's Chromium (`PLAYWRIGHT_CHROMIUM_PATH`). It is the same major version as Playwright's own, but a
  different build can smooth text a little differently, as the website found
  ([../frontend/testing.md](../frontend/testing.md), screenshots).
- **How CI gets them.** If CI's Chromium draws them differently, the test fails there and the step "Print the
  drawn screenshots" writes each drawn image into the job log as base64 between `=== SCREENSHOT <path>` and
  `=== END SCREENSHOT`. Take the image from the log, look at it, and commit it in place of the approved one
  (the same procedure as the website). Accept new images from a CI run, not from another local browser.
- **Replaced from CI (2026-12-17, run 50037061028):** the four status-badge and confirm-dialog images (dark
  and light) drawn by CI's Chromium, whose text is a little narrower. In the development container these
  four now differ by about 3% of their pixels: a known local-only failure.
- **Replaced from CI (2026-12-17, runs 50043766484 and 50048047788):** the two data-table images, the same
  narrower text. Until then the building-blocks test stopped at its first failing section, so the sections
  after the data table (form, drag and drop, skeletons) had not been compared in CI. The test now uses soft
  checks (`expect.soft`): one run compares every section and prints every picture that differs. The
  data-table images differ locally by about 2% the same way: a known local-only failure.
- A change to a building block that changes its look updates its images on purpose, in the same commit:
  run the spec with `--update-snapshots`, look at every new image, commit them.

