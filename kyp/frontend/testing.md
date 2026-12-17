# Frontend Testing

What we test on the public website and its packages, with which tool, and when. The project-wide rules are
in [../testing.md](../testing.md); this file adds the frontend detail.

> **Status:** in use since Phase 1. Each plan step in [plans/](./plans/README.md) lists the exact tests it
> must add.

Tools: **Vitest** for unit and component tests, **Playwright** for browser tests. No other test runner.

## 1. Levels

| Level | What it checks | Tool | Runs |
|---|---|---|---|
| **Unit** | Plain functions: rules, mappers, builders, validators, the player state machine | Vitest | On every commit and in CI |
| **Component** | One React component: what it renders for given props, its states, keyboard behaviour | Vitest + Testing Library (jsdom) | On every commit and in CI |
| **Page flow** | A real browser against the running website and a real API with seeded data | Playwright, in `apps/web/tests` | In CI on every pull request |
| **Cross-app flow** | Admin uploads → worker processes → visitor plays | Playwright, in the root `tests/e2e` | In CI; described in [../testing.md](../testing.md) |
| **Accessibility** | Automatic rule checks plus manual keyboard and screen-reader checks | axe in Playwright; manual checklist | In CI; manual at the end of each phase |
| **Visual consistency** | Screens match the design system in both themes | Playwright screenshots | In CI from Phase 3 |
| **Performance** | Budgets and layout shift | Lighthouse CI, Playwright | In CI from Phase 8; by hand before that |

Write the lowest level that can prove the behaviour. A rule goes in a unit test; one happy path per flow
goes in Playwright.

## 2. Unit tests

Every plain function with a decision in it has unit tests. Must-have targets:

| Area | Examples of what to test |
|---|---|
| Player state machine | Every transition in [game-player.md](./game-player.md); retry limit; no transition from `unsupported`; restart from `playing` |
| Pre-load checks | Desktop-only game on a phone; no WebGL; wrong orientation; offline |
| Frame builder | The exact URL from game key, build id and entry point; sandbox tokens never include the forbidden ones; `allow` list per permission; refuses to build when the game domain is missing |
| Message validator | Wrong origin; wrong source; wrong channel; bad schema; wrong session id; missing capability; over the rate limit; a valid message of every type |
| Adapter registry | The right adapter for each engine and integration method; no adapter found |
| SDK | Handshake; no-op mode outside Zappyo; `requestAd` always resolves; messages go only to the host origin |
| Favorites and recently played storage | Add, remove, order, the 50-item limit, corrupted storage is ignored, storage errors do not throw |
| List query parser | Valid and invalid `page` and `sort`; defaults; unknown parameters ignored |
| Metadata builders | Override wins over content, content wins over default; page-number suffix; canonical with `page` and `sort` |
| JSON-LD builders | Required fields; `aggregateRating` only above the vote minimum; escaping of `<` in titles |
| Sitemap builders | Only published and indexable items; splitting at the size limit; correct `lastmod` |
| Category colour | Swatch and tint from a hue |
| Ad logic | Order of switches; frequency limit; result mapping; device size choice |
| Consent mapping | Tool signals → `ConsentState` |
| Route helpers and cache tags | Every helper returns the documented URL or tag |
| Formatting | Play counts (`133K`, `4.9M`), dates, relative time |

Rules:

- Test names say the behaviour: `it('drops a message from another origin')`.
- No network, no timers left running, no dependence on the real clock (use fake timers).
- A bug fix starts with a test that fails because of the bug.

## 3. Component tests

For each component in `packages/ui` and each feature component with behaviour:

- It renders the right thing for its props (text, links with the right `href`, badge variant).
- **All four states** where they apply: loading skeleton, success, empty, error with "Try again".
- Keyboard: it can be reached and used with the keyboard; `aria-pressed`, `aria-expanded`,
  `aria-current` change correctly.
- It has an accessible name.
- It does not need the network: services are replaced by test doubles at the service boundary, with data
  that passes the real Zod schema.

Server components that only compose other components are covered by Playwright instead.

## 4. Playwright page flows

### Browsers and viewports

| Project | Browser | Viewport |
|---|---|---|
| Desktop Chromium | Chromium | 1440×900 |
| Desktop Firefox | Firefox | 1440×900 |
| Desktop WebKit | WebKit | 1440×900 |
| Phone Chromium | Chromium, emulating a recent Android phone | Device default |
| Phone WebKit | WebKit, emulating a recent iPhone | Device default |
| Accounts Chromium | Chromium, 1440×900: only `tests/accounts/`, after the two Chromium projects | 1440×900 |
| Site-wide Chromium | Chromium, 1440×900: only `tests/site-wide/`, after Accounts Chromium | 1440×900 |

Every flow runs on Desktop Chromium and Phone Chromium on each pull request. The full matrix runs before a
release and nightly. The player account tests open registration, a setting that changes every page's
header, so they run in "Accounts Chromium" once the others are done (on each pull request too; locally
`--project="Accounts Chromium" --no-deps` runs them alone). The project has one worker, so its files run
one after another; each opens registration at its start and closes it again at its end.
Tests that change what every page shows (the menus, P4-FE-11; maintenance mode, P4-FE-13) live in
`tests/site-wide/` and run in "Site-wide Chromium", after the account tests, one file at a time (locally
`--project="Site-wide Chromium" --no-deps`). Each puts back what it changed in `afterAll`. The site crawl
(`tests/site-wide/crawl.spec.ts`, P4-FE-12) runs there too, so no other test adds or deletes data while it
reads: from `/` and every sitemap page it checks for broken links, unreachable games, a missing `h1`, title
or description, breadcrumbs that differ from their `BreadcrumbList`, and indexable pages that share a title
(seo.md section 13). The ad tests (`tests/site-wide/ads.spec.ts`, Phase 5) run there as well: they turn
ads, test mode and AdSense on, and the emergency switch off again. Google's script is answered by the test
with `page.route`; a request to any other Google ad host is stopped and fails the test, so no test reaches
Google. The analytics settings tests (`tests/site-wide/analytics-settings.spec.ts`, Phase 7) turn
collecting off, set a Google Analytics id with the STUB consent banner (the Google tag is answered by
`page.route`) and switch the features off, then put the `analytics` and `features` groups back. The calculated lists
(`tests/site-wide/rankings.spec.ts`, P7-FE-07) run there because the worker's `compute-trending` scores
every public game: the test seeds daily statistics and play counts for six games of its own, sets the badge
counts to 2 and 3, runs the real job once (`pnpm --filter @zappyo/worker run-job compute-trending`, BE-0034),
checks `/popular-games`, `/trending-games` and the homepage's trending, most-played and category sections
(also on a Pixel 7 context), and puts every game's scores, the homepage and the settings back.

**Analytics in browser tests (Phase 7).** The website servers the Playwright configs start set
`ANALYTICS_COUNT_AUTOMATED_BROWSERS=true`, so the automated browser sends events like a visitor's.
`support/analytics-state.ts` answers `POST /api/v1/analytics/events` itself with `202` and keeps each
batch, checked with the shared schema, so tests read what the page sent and nothing is stored. Playwright
cannot catch a beacon sent while a page really unloads; tests that check what leaving sends fire the page's
own `pagehide` instead.

The website server the config starts begins with an empty data cache (`.next/cache/fetch-cache` is
removed before the build). Next.js keeps tag revalidations in the server's memory only, so a new server
would otherwise serve what an earlier run left on disk until its lifetime ran out (found 2026-12-16: the
ad tests' last AdSense configuration made a later run's game pages ask Google for its script).

### Test data

- Tests run against the real API with a seeded test database. No mocked API in Playwright.
- The Playwright config reads the root `.env` (without `NODE_ENV`), so the tests reach the same database,
  Redis and revalidation secret as the servers they start. When a test must change what the API serves
  (until admin flows can be driven), it uses the helpers in `apps/web/tests/support/` and restores the
  value in `finally`. Such a test runs in one project only, so parallel projects never fight over the data.
- The config starts the website on port 3100 and gives both servers `WEB_ORIGIN=http://localhost:3100`
  (`.env` names the development port): the API accepts a browser's `POST` only from the website's origin.
- The seed has: a few categories with hues, about 30 published games across them, one draft game, one
  hidden game, one desktop-only game, one game with ads disabled, a collection, tags (one indexable, one
  not), CMS pages, blog posts, navigation and footer menus, homepage sections, ad placements using the
  `test` provider.
- Real, small game builds live in `tests/fixtures`: a plain HTML5 Canvas game, a Phaser game, a small Unity
  WebGL build, each also in a version that uses the SDK. They are the same fixtures the cross-app tests use.

### Flows that must exist

| # | Flow | Phase |
|---|---|---|
| 1 | The shell renders: header, sidebar, footer; sidebar collapses and remembers; drawer on a phone (`tests/shell.spec.ts`) | 1 |
| 2 | Theme switch changes the theme, survives a reload, and causes no flash | 1 |
| 3 | 404 page for an unknown URL with a real 404 status | 1 |
| 4 | A real HTML5 game: Play → loading → playing; Restart; Fullscreen and exit (Play, playing and Restart on the game page: `tests/game-page.spec.ts`, P2-FE-13; the real upload and serving, and Fullscreen: `tests/e2e/real-builds/game-page.spec.ts`, P2-FE-15) | 2 |
| 5 | A real Phaser game and a real Unity WebGL game reach `playing` (both in `tests/e2e/real-builds/game-page.spec.ts`; Unity with an open-source Brotli build and its Gzip and uncompressed variants re-packed from it, decision 0023; the decompression-fallback mode waits for the owner's build) | 2 |
| 6 | An SDK game reports progress and `game_ready`; the progress bar moves (`tests/e2e/real-builds/game-page.spec.ts`) | 2 |
| 7 | A game that never becomes ready shows the timeout state; Retry works (`tests/e2e/real-builds/game-page.spec.ts`) | 2 |
| 8 | A desktop-only game on a phone shows the unsupported state and creates no iframe (`tests/e2e/real-builds/game-page.spec.ts`) | 2 |
| 9 | No iframe exists and no request goes to the game domain before Play (`tests/game-page.spec.ts`; with a real upload: `tests/e2e/real-builds/game-page.spec.ts`) | 2 |
| 10 | Home shows the configured sections in the configured order | 3 |
| 11 | Category page: games listed, sort changes the URL and order, pagination links work, page beyond the end is 404 | 3 |
| 12 | Search: a query finds a game; an unknown query shows the empty state | 3 |
| 13 | Favorites: heart a game, see the count change, see it on `/favorites`, survive a reload, remove it | 3 |
| 14 | Recently played: playing a game adds it to "Continue playing" and `/recently-played` | 3 |
| 15 | A draft or hidden game URL returns 404 | 3 |
| 16 | Like and dislike send a vote and show the active state | 3 |
| 17 | Player account: register, log in, favorites sync to the account, log out (when registration is on) | 3 |
| 18 | Metadata: title, description, canonical and Open Graph tags on home, game, category, blog post (after an admin edit, the title and canonical of a game, a CMS page and a blog post: `tests/e2e/scenarios/18-…`, `20-…`, `tests/e2e/public-site/cms-page-revisions.spec.ts`) | 4 |
| 19 | `robots.txt` and the sitemap index are valid; a newly published game appears; an unpublished one disappears (the game and blog sitemaps following the admin panel: `tests/e2e/scenarios/18-…` and `20-…`) | 4 |
| 20 | A changed slug redirects with a permanent redirect (`tests/e2e/scenarios/20-…`, `tests/e2e/public-site/cache-refresh.spec.ts`; an admin's redirect: `tests/e2e/public-site/redirects.spec.ts`) | 4 |
| 21 | A CMS page and a blog post render sanitised rich text; a script in the content does not run (the shared hostile set through a CMS page and a game: `tests/e2e/public-site/hostile-rich-text.spec.ts`) | 4 |
| 22 | Navigation and footer change after an admin edits them (cache tag refresh) (`tests/site-wide/navigation.spec.ts`, P4-FE-11; from the admin panel: `tests/e2e/public-site/footer-navigation.spec.ts`) | 4 |
| 23 | Ad slots reserve space; layout shift ≤ 0.1 on home, lists, game page, blog list and post, on a computer and a phone, with ads late or never coming (`tests/site-wide/ads.spec.ts`, P5-FE-04, P5-PL-03) | 5 |
| 24 | With the test provider returning `blocked`, `error` and `timeout`, the game still plays (`ads.spec.ts`: a failed pre-game advert, mid-game `error`, `blocked` and `timeout`, a blocked, unfilled and hanging AdSense script; end to end: `tests/e2e/scenarios/23-…`) | 5 |
| 25 | With consent refused, no provider request is made (`ads.spec.ts`, the STUB banner; before an answer, end to end: `tests/e2e/scenarios/23-…`) | 5 |
| 26 | An SDK game requests an interstitial: the game is paused, the overlay shows, the game resumes (`ads.spec.ts`: asked through the SDK inside the Canvas SDK example's frame, rewarded shown and skipped, fullscreen, the time limit; `tests/e2e/scenarios/23-…`: at the game's own break, then held back by the frequency limit, P5-FE-08) | 5 |
| 27 | Emergency global off removes every ad, and a mid-game `requestAd` answers `unavailable` (`ads.spec.ts`, P5-FE-14; from the admin panel: `tests/e2e/scenarios/19-…`) | 5 |
| 28 | `/submit-game`: validation errors, a successful submission with a resumable upload, the verify page | 6 |
| 29 | Contact form and game report dialog submit successfully; rate limit message is shown | 6 |
| 30 | Analytics: page views on first load, client navigation and back; `category_view`; the player funnel (play click, launch attempt, load success with its signal, `game_started`, `game_over`, session end on leaving); search and favorite events; nothing from a preview (`tests/analytics.spec.ts`); collecting off sends nothing, Google Analytics only with an id and consent, switched-off features have no control (`tests/site-wide/analytics-settings.spec.ts`). A failed load's event is unit-tested (`player-analytics.test.ts`). End to end, a real play counted in the game's report and the dashboard, the trending order following activity, and the site name, maintenance mode and the `ratings` flag changed on the admin screens reaching the website: `tests/e2e/analytics-and-settings/` (P7-PL-03) | 7 |

Flows 4–9 are also the frontend half of the spec's required end-to-end scenarios.

### Writing Playwright tests

- Find elements by role and accessible name (`getByRole('button', { name: 'Play' })`), not by CSS classes.
- No fixed waits. Wait for a visible result.
- Each test sets up and cleans what it needs; tests do not depend on each other.
- Trace recording is off by default and turned on only to debug a failure.

## 5. Accessibility checks

- **Automatic:** every Playwright page flow runs axe on the final screen. Any serious or critical finding
  fails the test. Runs in both themes.
- **Keyboard pass (manual, each phase):** reach and use everything on the new screens with the keyboard
  only; focus is always visible; focus order makes sense; dialogs and the drawer trap and return focus;
  the game can be left with the keyboard.
- **Screen reader pass (manual, Phase 8, key flows earlier):** home, a category, a game page through Play,
  search, favorites. One desktop and one phone screen reader.
- **Reduced motion:** with the setting on, no transition runs.
- **Zoom:** at 200% zoom nothing is cut off or overlaps.
- **Contrast:** token pairs are checked by a unit test that computes contrast for the documented pairs in
  both themes.

## 6. Visual consistency checks

The goal is to catch a screen drifting away from [ui-ux-design-system.md](./ui-ux-design-system.md).

- A small "component gallery" page (`/internal/gallery`) shows every `packages/ui` component and the main
  feature components in all their states. `/internal/gallery/games` shows the game tiles, cards, grids and their
  skeletons with sample games (P3-FE-02), and `/internal/gallery/sections` the section and row components
  (P3-FE-03). It answers only when `WEB_ENABLE_GALLERY=true` (local `.env` and
  the Playwright server; never production). Run the browser tests with
  `pnpm turbo run test:e2e --filter=@zappyo/web`, which builds the packages first.
- Playwright takes screenshots of the gallery and of the key pages (home, category, game page idle, game
  page playing with a fixture, favorites empty, 404) in **dark and light**, at desktop and phone widths.
- A change in a screenshot fails CI until someone looks at it and accepts the new image on purpose.
- The approved images are the ones Playwright's own Chromium draws (`playwright install chromium`), which
  is what CI uses. A different Chromium build (`PLAYWRIGHT_CHROMIUM_PATH`) smooths text a little
  differently: the phone gallery images (and, since the footer is in view on a phone, the Phone Chromium
  shell images) then differ by about 2% and fail locally, though they look the same. Accept new images from a CI run, not from such a browser (2026-12-05: the two phone gallery images
  were replaced with CI's after exactly this). When a screenshot test fails in CI, the step "Print the drawn screenshots"
  writes every drawn image into the job log as base64 between `=== SCREENSHOT <path>` and `=== END
  SCREENSHOT`, so a new image can be taken from the log, looked at, and committed as the approved one.
- Screenshots use seeded data and fixture thumbnails so they are stable. Animations are disabled. The
  homepage shows whatever games exist, and other tests publish games while it is drawn, so
  `tests/home.spec.ts` gives the homepage a layout of its own (hand-picked games with fixed titles,
  `support/homepage-state.ts`), runs in Desktop Chromium only, one test at a time, draws the phone images
  from a Pixel 7 context of its own, and puts the saved layout back. The shell screenshots use the 404 page,
  whose content never changes.
- A lint rule forbids raw colour values and default palette colours in app code, so token drift is caught
  before the screenshots.
- At the end of Phase 3, the built home, category and game pages are compared by eye against the three
  prototype screenshots, and differences are either fixed or written in
  [prototype-reference.md](./prototype-reference.md).

## 7. Performance and layout-shift checks

- A Playwright test measures layout shift on home, a category page and a game page with ads on. The limit
  is 0.1; the goal is 0.
- A Playwright test asserts that no request goes to the game domain before Play.
- Bundle size and Lighthouse budgets: see [performance.md](./performance.md).

## 8. Security tests

From [security.md](./security.md), each as an automated test:

- A message from the wrong origin, the wrong source or with the wrong session id is ignored.
- The iframe never has a forbidden sandbox token.
- A script tag, an event attribute and a `javascript:` link in rich text do not survive rendering.
- A game title containing `</script>` does not break JSON-LD.
- A `next` redirect parameter with a full external URL is ignored.
- The CSP header is present on HTML responses and contains `frame-ancestors 'none'`; pages report no CSP
  violation; another origin cannot frame the site (`tests/security-headers.spec.ts`).
- No secret-looking value appears in the client bundle (a build check).

## 9. What every page must cover before its step is ticked

- [ ] Unit tests for every rule the page added.
- [ ] Component tests for new components, including loading, empty and error states.
- [ ] One Playwright flow for the main path, on desktop and phone.
- [ ] Missing content gives a real 404.
- [ ] axe passes in both themes.
- [ ] Screenshots added or updated on purpose.
- [ ] No layout shift.
- [ ] Metadata checked (from Phase 4 on).

## 10. Running tests

The exact commands are created in Phase 1 and listed in [../getting-started.md](../getting-started.md).
The intent:

| Command intent | What it runs |
|---|---|
| Unit and component tests for the frontend | Vitest in `apps/web` and the frontend packages |
| Page flows | Playwright in `apps/web/tests` against a locally running stack with seeded data |
| One test with a trace | The same Playwright test with tracing turned on |
