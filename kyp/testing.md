# Testing

What we test, with which tool, and when. Area detail:
[backend/testing.md](./backend/testing.md), [frontend/testing.md](./frontend/testing.md),
[adminpanel/testing.md](./adminpanel/testing.md).

> **Status:** in use since Phase 1 (finished 2026-12-05). Sections 6, 8 and 10 say what is built: the
> end-to-end scenarios, CI and the coverage floors.

## 1. Principles

1. **A plan step is done only when its tests pass.** Tests are planned with the step, not added "later".
2. **Test behaviour, not implementation.** A test says what the system should do for a user or caller.
3. **Use the real thing where it matters.** Integration tests run against real PostgreSQL, Redis and Garage
   in Docker — not mocks of them.
4. **Never claim what was not tested.** Engine support is "verified" only after a real build of that engine
   ran successfully. Features waiting on outside approval are "blocked", not "done".
5. **A bug fix starts with a failing test** that shows the bug.
6. **Tests must be trustworthy.** A test that fails randomly is fixed or removed at once, never ignored.

## 2. Tools

Per the tech stack: **Vitest** for unit and integration tests, **Playwright** for end-to-end tests. No Jest.

| Level | Tool | Runs against | Speed | Where the files live |
|---|---|---|---|---|
| Unit | Vitest | Pure code, no network or database | Milliseconds | Next to the code: `thing.test.ts` |
| Component | Vitest + Testing Library | One React component in a simulated browser | Fast | Next to the component: `game-card.test.tsx` |
| Integration | Vitest | Real PostgreSQL, Redis and Garage in Docker | Seconds | Next to the module: `games.integration.test.ts` |
| End-to-end | Playwright | The whole running system in real browsers | Slow | `tests/e2e/` for flows that cross apps and for all admin flows; `apps/web/tests/` for flows inside the public website only |

## 3. What each level covers

**Unit** — rules and calculations that can go wrong in small ways:
game engine detection; upload and archive validation; archive extraction safety; publication rules;
permission checks; SEO metadata generation; ad provider configuration; analytics calculations; URL
validation; submission workflow transitions; slug generation; message validation for the game SDK.

**Integration** — parts working together with real services:
database operations and constraints; the upload and processing workflow; object storage; background jobs;
authentication and sessions; game publication; build rollback; CMS operations; ad configuration; cache
invalidation.
Emails are read back from Mailpit, the local mail catcher (`MAILPIT_URL`), never sent to a real mailbox;
each test sends to its own random `@example.test` address.

**End-to-end** — what a real person does, in a real browser, on desktop and mobile sizes.

## 4. The required end-to-end scenarios

From the spec. All 23 must pass before launch. Each is built in the phase shown.

| # | Scenario | Phase |
|---|---|---|
| 1 | Admin logs in (password, then the code when two-factor is on) | 1 |
| 2 | Admin creates a category | 2 |
| 3 | Admin uploads a **real** Unity WebGL game ZIP | 2 |
| 4 | The system processes the game successfully | 2 |
| 5 | Admin previews the game | 2 |
| 6 | Admin adds game metadata | 2 |
| 7 | Admin publishes the game | 2 |
| 8 | A visitor discovers and plays the game | 3 |
| 9 | Admin uploads a new game version | 2 |
| 10 | Admin rolls back to an older version | 2 |
| 11 | Admin unpublishes the game | 2 |
| 12 | The game becomes unavailable on public routes | 3 |
| 13 | Admin integrates a Phaser game | 2 |
| 14 | Admin integrates a standard HTML5 Canvas game | 2 |
| 15 | Admin integrates an authorised external iframe game | 2 |
| 16 | A developer submits a game | 6 |
| 17 | Admin reviews the submission and converts it into a draft | 6 |
| 18 | Admin publishes a blog post | 4 |
| 19 | Admin configures advertising placements | 5 |
| 20 | Sitemap and metadata update correctly | 4 |
| 21 | Unauthorised access to draft assets is prevented | 2 |
| 22 | Malicious archive extraction is prevented | 2 |
| 23 | An advertising failure does not interrupt gameplay | 5 |

## 5. Test fixtures

Real and deliberately bad inputs, kept in `tests/fixtures/`:

| Fixture | Used for |
|---|---|
| A small real Unity WebGL build (compressed and uncompressed variants). Brotli: an open-source Unity 6 build downloaded at test time; Gzip and uncompressed: re-packed from it (decision 0023); the decompression fallback has no build and is not verified: the owner chose to launch with the open-source samples ([decision 0038](./decisions/0038-owner-launch-answers.md) point 14) | Scenario 3 and the Unity variants of 4 and 5; MIME and `Content-Encoding` checks |
| A small Phaser game | Scenario 13 |
| A plain HTML5 Canvas game | Scenario 14 |
| Open-source engine samples: Three.js, PlayCanvas and the official Godot "Pong" demo, exported by the Godot editor at test time ([decision 0023](./decisions/0023-open-source-engine-samples-as-test-builds.md)) | Engine detection, stored headers, admin preview and play (`tests/e2e/real-builds/`) |
| A threaded game of ours: a page and a worker sharing memory (`SharedArrayBuffer`, `Atomics`) | The cross-origin isolation option, in every browser (`tests/e2e/real-builds/cross-origin-isolation.spec.ts`, [FE-0035](./frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md)) |
| A game that uses the Zappyo SDK | Lifecycle events, ad requests, progress save |
| A ZIP with a nested root folder | Entry-point detection |
| A ZIP with no `index.html` | Missing entry point error |
| A ZIP with `../` paths | Directory traversal rejection |
| A ZIP bomb | Size and ratio limits |
| A ZIP containing a symlink | Symlink rejection |
| The EICAR test file | Malware scan (it is a harmless standard test string) |
| A corrupt ZIP | Invalid archive error |

Real game builds must come from the owner or be made by us from an open-source sample, with their licence
noted next to the fixture. Fixtures stay small; large builds are downloaded by a script, not committed. The
EICAR file is written at test time by the fixture script, never committed, so virus scanners on developer
machines do not quarantine the repository. The generated fixtures, how to use them and what each must
produce are in [backend/testing.md](./backend/testing.md#3-fixtures) section 3.

## 6. Browsers and devices

Playwright runs each end-to-end scenario on:

- Desktop: Chromium, Firefox, WebKit.
- Mobile sizes: a small Android phone and an iPhone viewport (portrait and landscape where the scenario
  involves the game player).

As built (P1-PL-10): the scenarios live in `tests/e2e/scenarios/` (one file per scenario, named by its
number), with the projects Desktop Chromium, Firefox and WebKit, Phone Chromium (Pixel 7) and Phone WebKit
(iPhone 15) in `tests/e2e/playwright.config.ts`. The config starts the system: the API and a production
build of the admin panel on the admin tests' ports (4101 and 3101), against the services `pnpm run setup`
prepared; the website joins with the first scenario that needs it. Test admins come from the admin panel's
helpers (`tests/e2e/fixtures/admin-accounts.ts` re-exports them through the `@admin-tests/*` path), so
there is one way to make one. A scenario that needs the game hosts starts its own proxy container with the
proxy's helper (`@proxy-tests/proxy-container`), pointed at the test API. It routes the browser's requests
for `*.games.localhost` to that container with their own Host header (scenario 5, P2-BE-19). Since P2-AD-20
the config also starts the worker (status port 4102), so a scenario can upload a real build through the
admin panel and wait for it to be processed; `tests/e2e/fixtures/game-builds.ts` holds the build helpers
(upload a ready version, Activate from the history, mark a game published in PostgreSQL, the build the
public game resource plays). Scenarios 9 and 10 use them. Since P2-AD-21, `tests/e2e/fixtures/publication.ts`
gives a game every publish requirement through the API (`fillPublishRequirements` and `makeTestGameReady`
from the admin helpers), runs the Publication tab's actions and reads the public game resource's status;
scenarios 7 (publish a game with a real build) and 11 (hide, publish again, archive; the admin half) use it.
Since P2-AD-24, `tests/e2e/fixtures/game-host.ts` holds the game-host helpers (start the proxy container,
ask it for a URL, route the browser's game-host requests to it, play a build in the panel's preview), and
`fixtures/integrations.ts` the admin half of scenarios 13 and 14; scenarios 2, 4, 6, 13, 14 (admin halves),
21 and 22 use them. Since P2-AD-24 part B the config also builds and starts the website on port 3102 (the
API gets `WEB_ORIGIN` for it), and `tests/e2e/real-builds/` plays real uploaded builds on the website's game
page (frontend P2-FE-15); `tests/e2e/fixtures/website.ts` publishes a real build (upload, process, make
live, publish, refresh the website's cache) and finds the page's Play button and game frame. It publishes
straight in PostgreSQL unless asked to publish through the panel (`publishWith: 'panel'`), as the Unity
Brotli test does.
Scenario 15 plays a real game from a third-party site, so it is skipped unless `E2E_EXTERNAL_GAMES=true`;
CI's scenarios job sets it ([decisions/0022](./decisions/0022-third-party-game-test-runs-only-in-ci.md)).
The end-to-end website reads the trusted external domains every second for it.
Since P3-AD-09, `tests/e2e/public-site/` checks that admin changes reach the public website: a hand-picked
homepage section, moving and hiding sections, featuring a game and a category, opening registration, and a
collection's public page; scenarios 7 and 11 also read the game's category page and the search. The
website is refreshed by the API's refresh job, so `tests/e2e/fixtures/public-site.ts` reads a page again
until the change is there (`expectOnWebsite`, up to 30 seconds) and removes the sections and collections a
test made. The homepage and the settings are shared by the whole site and saving the order sends every
section, so `public-site/homepage-and-settings.spec.ts` runs its tests one after another, in a sixth
project, "Site-wide Chromium", that starts once the five browser projects are done (since P3-PL-04, when
other tests began adding homepage sections; locally `--project="Site-wide Chromium" --no-deps` runs it
alone). The admin panel started by the config gets `WEB_ORIGIN` too, so "View on site" opens the test
website.
Since P3-PL-02, `public-site/cache-refresh.spec.ts` reads a game page and a category page first (so they are
cached) and then shows a title edit, a slug change, a category rename and hiding the game reaching them on
their own; it also checks that a refresh call without the secret is refused. The tests no longer refresh the
website themselves, except `publishRealBuild` when it publishes straight in the database (no API call, so no
refresh is sent). Since P4-FE-14 the same file has one test per other content type, each a change through
the admin API (`tests/e2e/fixtures/content.ts`): a tag rename, a CMS page's and a blog post's new title, FAQ
questions on the FAQ, game and category pages, a footer menu added and deleted, a new site name and a new SEO
title template (both put back), and a new rating minimum (put back). Where a change must leave other pages
alone, the test first reads a tag page written straight in PostgreSQL, then renames that tag there too
(`untouchedTagPage`): the website still showing the old name proves the change did not refresh that page's
data. A check like that is spoiled by any refresh another test sends meanwhile, so the file now runs in
"Site-wide Chromium" too, which takes one test at a time (`workers: 1`).
Since P3-PL-04, scenario 8 (`08-visitor-discovers-and-plays-a-game.spec.ts`) finds a real build published
through the panel from a homepage section, its category page and the header search, plays it, and finds it
in Recently played and Favorites after a reload; scenario 12 (`12-an-unpublished-game-is-gone-everywhere`)
hides one and sees its page answer `404`, the lists and the homepage drop it and its game host stop
serving it. `public-site/visitor-features.spec.ts` checks the sidebar (its rail, or the phone's drawer), the
theme switch, the phone's rotate hint and an axe check of each page type (home, category, game, search,
favourites, recently played, not found), once no colour transition is running (WebKit drew the 404 page
with its background still fading, which axe measured as a contrast failure in between; 2026-12-17); each
problem names its elements. `publishRealBuild` returns the slug of the category it made.
Since P4-PL-03, `public-site/seo-checks.spec.ts` crawls the site with JavaScript off (the website crawl of
P4-FE-12, reached as `@web-tests/site-crawl`), with the e2e website started with indexing on
(`WEB_ALLOW_INDEXING=true`, as in production). It checks each page type's title, description, `h1`,
canonical, Open Graph tags, robots rule and JSON-LD; that drafts, search, personal pages and the admin
panel stay out of search engines; and the sitemap files against the sitemap protocol. It runs in "Site-wide
Chromium" (now one file at a time), so no other test adds or deletes data while it reads.
Since P4-AD-17 (with P4-PL-02 and P4-PL-04), scenario 18 (`18-admin-publishes-a-blog-post.spec.ts`: a post
written, previewed with a real token, scheduled and published, then on `/blog`, its category page and the
blog sitemap with its title, canonical and author) and scenario 20 (`20-sitemap-and-metadata-update.spec.ts`:
a game's sitemap entry, title and canonical after publish, a meta title, a slug change with the old path
answering `308`, hide, publish again and the bin) are built. In `public-site/`: `cms-page-revisions.spec.ts`
(a CMS page previewed, published, edited and an older revision restored), `redirects.spec.ts` (a redirect
added on the Redirects screen and followed), `hostile-rich-text.spec.ts` (the shared hostile set saved
through a CMS page and a game's "How to play", pasted and through the API; nothing runs on the public page
and nothing unsafe is drawn or sent) and `footer-navigation.spec.ts` (a footer link to a CMS page, seen and
followed; it changes the shared footer, so it runs in "Site-wide Chromium" beside the homepage spec).
`tests/e2e/fixtures/cms-content.ts` makes CMS pages, blog authors and categories through the API, removes the
pages, posts, media, menus and redirects a test made, and reads the sitemaps, a path's first hop and a page's
title and canonical.
Since P5-PL-04, scenario 19 (`19-admin-runs-an-ad-campaign.spec.ts`: our promotions turned on, the "Below
the player" placement set to game pages on tablets and computers, a 728 × 90 banner uploaded and a campaign
run on it, all on the panel's own screens; the website shows it, labelled, on a computer and not on a phone
or other pages; the game's Advertising tab removes it from one game; the emergency switch, typed `ADS OFF`
and a reason, removes every ad; its second test: a campaign stops at its end, to the minute, and the ad
rules and `ads.txt` saved in the panel are what the public ad configuration and `/ads.txt` give) and scenario 23 (`23-a-broken-ad-provider-never-breaks-the-site.spec.ts`: a
real build of the Canvas SDK example with AdSense on the game page and Google's script blocked, never
answering or empty; no ad script before consent where it is required; an interstitial at the game's natural
break shown, held back by the frequency limit, and refused with every ad off, the game going on each time)
are built. Both change ads for the whole site, so they run in "Site-wide Chromium", take a snapshot of the ad
settings, placements and providers and put it back after every test (`tests/e2e/fixtures/ads.ts`, over the
website's `@web-tests/ads-state`); Google's script is answered by the test and any other request bound for a
Google ad host fails it (`@web-tests/ad-fakes`). The e2e website now starts with an empty data cache (`rm -rf
.next/cache/fetch-cache`), as the website's own config does: Next.js keeps tag refreshes in the server's
memory only. No short ads lifetime is needed: the worker refreshes the test website's `ads` tag after each
admin save.
Since P6-PL-04, scenario 16 (`16-a-developer-submits-a-game.spec.ts`: a developer fills in `/submit-game`
on the test website, uploads our real HTML5 Canvas example, an icon and a screenshot straight to storage,
opens the verification email's link read from the mail catcher, and the submission is scanned and joins the
review queue, which the status page from the next email shows; a submission whose email is never confirmed
is never scanned and is not in the reviewer's queue; an archive with the antivirus test file sent the same
way is rejected by the scan, nothing of it is stored for the game hosts, no reviewer gets a preview address
and the game-host proxy answers nothing for its key) and scenario 17
(`17-admin-reviews-the-submission-and-converts-it.spec.ts`: a Submission Reviewer finds it in the queue,
reads the scan's result, plays it in the private preview served by the real game-host proxy on the
submission's own preview host, in a frame that cannot reach the panel and gets no panel cookie, adds a
note and asks for changes; the developer sends a new build from the status page linked in the email; the
reviewer approves and converts it, and the draft game's public resource and website page answer `404`; the
developer receives the five emails in order; a rejected submission emails the reason, which the status
page shows) are built, with `public-site/public-forms-reach-the-inboxes.spec.ts` (a message sent on
`/contact-us` and a report sent from a game page's dialog appear in their admin inboxes).
`tests/e2e/fixtures/submissions.ts` sends a game on the website and follows the emails
(`fixtures/mail-catcher.ts`: `uniqueTestAddress`, `waitForEmails`, `caughtEmails`, `linkIn`); the bot
check is faked with the website's `@web-tests/bot-check-fake`, so nothing reaches Cloudflare. These tests
run in every browser project, and two things they share are taken in turns, through a PostgreSQL advisory
lock (`takeTurn`) held on a connection of its own (released when it closes, even if the worker dies):
**opening submissions** (the setting on and `developer-terms` published, which the home block and footer
follow) is done only for the moment a test fills in the form and sends its files, and the stored setting
and page are put back as the turn ends (nothing after the form needs submissions open); and **the limits
per address** (every browser comes from 127.0.0.1: 3 new submissions a day, 30 upload calls, 5 contact
messages, 10 reports an hour) are forgotten at the start of each turn, with no other test using those
routes until it ends. No other test outside "Site-wide Chromium" reads the developer blocks, and the
site-wide tests run after the browser projects, so none sees submissions open. The worker sends through
SMTP to Mailpit (`SMTP_HOST` and `MAILPIT_URL` from `.env`), and the quarantine bucket's CORS rule allows
uploads from the e2e website's origin (`STORAGE_UPLOAD_TEST_ORIGINS` gained `http://localhost:3102`).
Since P7-PL-03, `tests/e2e/analytics-and-settings/` takes analytics and the settings screens end to end. In
every browser project: a visitor plays a real build (the Canvas SDK example) on the website and leaves the
page, the website really sends the events (its test server counts automated browsers and the test API keeps
them, decision 0030 section 6), the worker's jobs run as an operator runs them
(`tests/e2e/fixtures/analytics.ts`: `pnpm run-job` with the test API as `API_INTERNAL_URL`, BE-0034, one
test at a time through an advisory lock), and the game's Analytics tab shows exactly one player load, launch,
successful load and session for today while the dashboard's launches for today went up by at least one
(other tests play at the same time); scripted visits for the second game of a new category (one more than
the trending minimum, posted to the ingest route) put it first in the category's Trending order after
flush, rollup and `compute-trending`; and an admin whose role (made through the API) holds only
`analytics.view` opens every report while every other screen sends them to `/no-access` and the API refuses
the rest. In "Site-wide Chromium" (`site-settings-reach-the-website.spec.ts`), each holding its settings
group's lock and putting it back: a site name saved on the General settings screen is the website's header
and `og:site_name`; maintenance mode turned on from its screen with the typed confirmation makes the website
answer `503` with the maintenance page while the panel's screens and API keep working, and turned off opens
it again; a publish, a role change and a settings change are in the audit log, filtered to the admin, with
their name, email, action and a time within the test; and the `ratings` flag switched off on the Feature
flags screen removes Like and Dislike from the game page (favorites stay) while the API answers `403
FEATURE_DISABLED`, then on again. Scenarios that read today's numbers are skipped in the last minutes of a
UTC day. The numbers themselves are checked exactly by the worker's correctness test (P7-PL-02, BE-0035).
Since P8-PL-09, `public-site/hostile-game.spec.ts` publishes a hostile game through the real worker and, in
every browser project, plays it on the website and in the admin preview: its top navigation, popup, cookie
and storage reads, forged and relayed messages, calls to our API, private and metadata addresses, a
WebSocket and an image beacon all fail, no request leaves the browser, and the preview's event log shows
each dropped message ([security.md](./security.md) section 9.2).
`pnpm test:e2e` runs every project; CI runs them on every pull request.
Since P8-PL-11 ([decisions/0034](./decisions/0034-scenarios-on-the-release-images.md)) the same suite also
runs against **the release images**: `pnpm release-stack up` builds the five release images (as `ci.yml` does),
starts them in `docker-compose.prod.yml` with the test settings of
`infrastructure/production/check/compose.e2e.yml` (the API and worker with `NODE_ENV=test`, so the
production refusal of `BOT_CHECK_MODE=test` and `ANALYTICS_TEST_TRAFFIC` stays in force for real production;
`BOT_CHECK_MODE=test` and `ANALYTICS_TEST_TRAFFIC=allow`; the website indexing, reading the trusted domains
every second and counting automated browsers; Mailpit; PostgreSQL, Valkey, Garage, Mailpit, the API and
the website published on free ports of `127.0.0.1` only) behind the real nginx proxy and its TLS, with a
test certificate authority, on `zappyo.localhost`. It writes the settings the tests need to a file
(`$TMPDIR/zappyo-release-stack/test.env`, and to `$GITHUB_ENV` in CI). `pnpm release-stack logs` and
`pnpm release-stack down` show its logs and remove it. The Playwright config then starts nothing
(`E2E_EXTERNAL_SERVERS=true`) and the fixtures read where things are from the environment:
`E2E_ADMIN_ORIGIN`, `E2E_API_URL`, `E2E_WEB_ORIGIN` (the browser's address) and `E2E_WEB_INTERNAL_URL`
(the website's own port, for `/internal/revalidate`, which the proxy refuses), `GAME_DOMAIN` and
`GAME_DOMAIN_PROTOCOL` (the game hosts are the stack's proxy, `E2E_GAME_HOST_ADDRESS`, asked over HTTPS
instead of a proxy container of their own) and `E2E_WORKER_CONTAINER` (the analytics jobs run with `docker
exec` in the worker image). The browsers must trust the test authority: Chromium through the user's NSS
database, Firefox through `PLAYWRIGHT_FIREFOX_POLICIES_JSON`, WebKit and Node through the system store and
`NODE_EXTRA_CA_CERTS`; Node also needs the site's names in `/etc/hosts` (the browsers find `*.localhost`
themselves). The tests import the website's and the admin panel's test helpers, which read their packages
from `dist/`; with no server to start, nothing builds those, so they are built first (`pnpm turbo run build
--filter=@zappyo/e2e^... --filter=@zappyo/web^... --filter=@zappyo/admin^...`). The nightly job does all
three; on a computer, follow what `pnpm release-stack up` prints.
`E2E_GLOBAL_TIMEOUT_MINUTES` raises the CI time limit for the longer run.
The admin panel's own suite runs on the same stack every night, one job per browser engine
(`apps/admin/playwright.config.ts` reads the same switch; [decisions/0035](./decisions/0035-admin-suite-on-the-release-images.md),
P8-AD-10). The proxy refuses `/internal/*` there, so the tests that open the building-blocks gallery skip
themselves ([decision 0036](./decisions/0036-release-stack-gallery-and-signed-downloads.md)). Both jobs share the composite action `.github/actions/release-stack`.
The **read-only smoke set** (`tests/e2e/smoke/`, `tests/e2e/smoke.config.ts`, `pnpm test:smoke` with
`SMOKE_BASE_URL`) checks a running site without changing anything: the API answers and its internal and
health routes are closed at the proxy, the sitemap and `robots.txt`, the homepage lists games, a category
page from the sitemap, the search finds a game, and that game's page starts its player. It starts nothing
and reads no `.env`. It runs after each staging deploy (`deploy.yml`).

## 7. Other kinds of checks

| Check | Tool | When |
|---|---|---|
| Type safety | `tsc --noEmit` | Every commit, CI |
| Lint and format | ESLint, Prettier | Every commit, CI |
| Accessibility | axe checks inside Playwright; manual keyboard pass | Each new page; full review in Phase 8 |
| Performance | Lighthouse CI on key pages against the Core Web Vitals targets (`pnpm lighthouse`, CI job "Lighthouse (website)", decision 0024) and the website's JavaScript budget (`pnpm js:budget`) | From Phase 3 as a report, with layout shift as the one gate; since P8-FE-02 LCP, layout shift, accessibility and the JavaScript budget fail the job, blocking time and the performance score warn (FE-0033) |
| Security | Dependency audit, secret scanning; a manual review against [security.md](./security.md) | CI; full review in Phase 8 |
| Load | k6 scripts in `tests/load/`: the website's page renders, analytics events, the game-origin check and admin reads ([backend/performance.md](./backend/performance.md) section 6) | By hand before a release that changes a hot read, and on staging (P8-PL-10) |
| Failure drills | PostgreSQL, Redis, Garage and ClamAV stopped and started through a TCP fault proxy (`startFaultProxy`), as integration tests (`failure-drills.integration.test.ts` in the API and the worker) | With the integration tests |
| Unity headers | An automated check that game hosts return correct MIME types and encodings | Phase 2 onward |
| Shell scripts | ShellCheck on `infrastructure/production/*.sh`; the deploy script's behaviour by `scripts/src/deploy/deploy-script.test.ts` with a stand-in `docker` ([decision 0032](./decisions/0032-deploy-and-rollback-on-one-server.md)) | CI "Checks" job, from Phase 8 |

## 8. When tests run

| When | What runs |
|---|---|
| While coding | The tests for the files you touch (watch mode) |
| Before each commit | Lint, type-check, unit tests for changed packages |
| On every pull request (CI) | Lint, type-check, all unit and integration tests, build, a smoke set of end-to-end tests |
| On `main` and nightly | The full end-to-end suite on all browsers |
| Before a release | Everything, plus performance and security checks |

A pull request cannot merge with a failing check.

As built (P1-PL-08, `.github/workflows/ci.yml`): every pull request and push to `main` runs format, lint,
type-check, unit tests and build; integration tests and the coverage floors; the admin panel's and the
website's browser tests on Chromium; the end-to-end scenarios on every browser and phone project; the Docker
image smoke test; and the dependency audit and secret scan. On `main` the admin panel's tests also run on
Firefox and WebKit. The website's own tests run on Desktop Firefox, Desktop WebKit and Phone WebKit
nightly (`.github/workflows/nightly.yml`, P8-FE-05). Since P8-PL-11 the nightly run also takes the admin
panel's tests on every project pull requests skip (Desktop Firefox, Desktop WebKit, the tablet and phone
Chromium and WebKit projects), the end-to-end suite on every browser and phone project against the
release images in the production Compose stack (section 6), and the admin panel's whole suite on every
project against the same stack (decision 0035). Started by hand, it can run one group of jobs (`suite`). Its first green run is pending
([plans/phase-8-production-hardening.md](./plans/phase-8-production-hardening.md), Blocked items).
The checks job also scans the website's built client bundle (`pnpm web:bundle-scan`, P8-FE-07) and
checks every link in kyp (`pnpm kyp:check-links`, decision 0031): a relative link must lead to a file or
folder, and a `#section` to a heading of the Markdown file it names.
The browser jobs stream Playwright's progress into the log, and in CI the end-to-end scenarios stop after
32 minutes (`globalTimeout`, below the job's 50; the run takes 20 to 25), so a stuck test still ends in a report that names it.
A red check blocks a merge: the owner set the branch rule on `main` on 2026-12-20 (ruleset `main: CI must
pass`, the nine checks in [owner-launch-steps.md](./owner-launch-steps.md) section 1.1). The three admin
browser checks run on `main` only, so they are not required.

## 9. Writing a good test

```ts
describe('findMissingPublishRequirements', () => {
  it('reports a missing thumbnail', () => {
    const game = buildGame({ thumbnailId: null });

    const missing = findMissingPublishRequirements(game);

    expect(missing).toContain('thumbnail');
  });
});
```

- The name states the behaviour in plain words.
- Three parts: arrange, act, assert — separated by blank lines.
- One reason to fail per test.
- Build test data with small factory helpers (`buildGame`, `buildAdmin`), not long hand-written objects.
- No sleeps or fixed waits; wait for a condition.
- Tests do not depend on each other or on the order they run in.
- Integration tests clean up their own data and can run in parallel.
- Turbo caches unit-test results by the package's own files. A test that reads a file from another package
  must name it as an input in that package's `turbo.json`, or a change to the file replays an old pass
  (for example `packages/storage/turbo.json` names the Prisma schema for the file-column guard).

## 10. Coverage

We care more about covering the risky rules than about a number. As a floor, CI enforces 80% line coverage
on `apps/api`, `apps/worker` and the logic packages (`validation`, `storage`, `game-adapters`,
`game-sdk`, `ad-providers`, `utilities`, `upload-client`). The security-critical code — archive extraction, permission
checks, session handling, message validation — must have every branch covered.

As built (2026-12-05): each of those packages that exists has a `test:coverage` script
(`vitest.coverage.config.ts`, V8 coverage of `src/`). `coverageOptions()` in `@zappyo/config/vitest` sets the
80% line floor; the API adds 95% for `src/common/auth/`, `src/common/crypto/` and `src/modules/admin-auth/`
(and since Phase 2 for the preview tokens, the proxy's game checks, safe fetch and the sanitiser), and the
worker 95% for the ZIP safety code ([backend/testing.md](./backend/testing.md) section 5). The API, worker and storage count unit and
integration tests in one run, so they need the Docker services. `pnpm test:coverage` runs them all, and CI
runs it in the integration job; a floor that is not met fails the run. Measured then: API 96.9%, storage
94.5%, worker 89.2%, validation 84.3%, utilities 96.2%. `game-sdk` has one since P2-FE-01, with 100% of lines
and branches required for `src/messages.ts` (the message checks; `coverageOptions` accepts a `branches`
floor) and, since P2-FE-11, for `src/sdk.ts`. The bundled script (`src/script.ts`) is tested by building it
and running the bundle (`src/script.test.ts`), which also checks its size limit. `game-adapters` has one since P2-FE-02, with 100% of lines and branches required for
`src/player/player-machine.ts`, `src/checks/` (P2-FE-03), `src/frame/` (P2-FE-04), `src/messaging/` (P2-FE-05), `src/adapters/` and `src/registry.ts` (P2-FE-06), and `src/player/player-controller.ts` and `src/player/player-copy.ts` (P2-FE-10), and `src/ads/` (P5-FE-08). The player's React layer (`src/player/*.tsx` and `use-*.ts`) needs 95% of lines and 90% (components) or 85% (hooks) of branches: the rest are null checks only React's types need. `ad-providers` has one since P5-FE-01: 95% of lines and 90% of branches for all of `src/` (measured 98.5% and 94.3% on 2026-12-16). `upload-client` has one since Phase 6 (decision 0028 section 8), with the 80% line floor (measured 97.7% of lines on 2026-12-16).

## 11. Reporting status honestly

Every plan and every status update uses these three words and no others:

| Word | Meaning |
|---|---|
| **Implemented** | The code exists. |
| **Tested** | Automated tests exist and pass in CI. |
| **Blocked** | Waiting on something outside the code. The plan says what. |
