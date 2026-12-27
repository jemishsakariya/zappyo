# Frontend Folder Structure

Where every frontend file goes. This adds detail to the root
[../folder-structure.md](../folder-structure.md) and must not contradict it.

> **Status:** the structure as built, checked against the code in P8-FE-10 (2026-12-17). Folders are
> created in the phase that first needs them. Never create an empty folder "for later". Update this file
> when a folder is added, renamed or removed. Test files (`*.test.ts`, `*.test.tsx`) sit beside the file
> they test and are not listed.

## 1. `apps/web` — the public website

```text
apps/web/
├── app/                          Routes only. Thin files that fetch data and compose features.
│   ├── layout.tsx                Root layout: <html>, fonts, theme script, shell
│   ├── page.tsx                  Home  /
│   ├── not-found.tsx             404 page
│   ├── error.tsx                 Error boundary for a route
│   ├── global-error.tsx          Last-resort error page
│   ├── robots.txt/route.ts       /robots.txt from the SEO settings, 503 when the API cannot answer (P4-FE-05)
│   ├── manifest.webmanifest/route.ts  The web manifest: site name, tagline, the 192 and 512 icons (P4-FE-01)
│   ├── ads.txt/route.ts          /ads.txt from the admin's text, 404 while none is saved (P5-FE-12)
│   ├── sitemap.xml/route.ts      Sitemap index
│   ├── sitemaps/[name]/route.ts  Child sitemaps
│   ├── (catalog)/                Route group: pages that list or show games
│   │   ├── games/page.tsx                  /games
│   │   ├── games/[slug]/page.tsx           /games/{slug}
│   │   ├── category/[slug]/page.tsx        /category/{slug}
│   │   ├── tag/[slug]/page.tsx             /tag/{slug}
│   │   ├── collection/[slug]/page.tsx      /collection/{slug}
│   │   ├── new-games/page.tsx
│   │   ├── popular-games/page.tsx
│   │   ├── trending-games/page.tsx
│   │   └── search/page.tsx
│   ├── (personal)/               Route group: pages that depend on the visitor (noindex)
│   │   ├── favorites/page.tsx
│   │   ├── recently-played/page.tsx
│   │   ├── login/page.tsx                  The six account pages: 404 while registration is closed
│   │   ├── register/page.tsx
│   │   ├── account/page.tsx
│   │   ├── verify-email/page.tsx           The emailed links land on these two
│   │   ├── reset-password/page.tsx
│   │   └── forgot-password/page.tsx
│   ├── (content)/                Route group: CMS and blog
│   │   ├── blog/page.tsx
│   │   ├── blog/[slug]/page.tsx
│   │   ├── blog/category/[slug]/page.tsx
│   │   ├── faq/page.tsx
│   │   ├── submit-game/page.tsx        The programme, the form and the uploads (P6-FE-01 to 04)
│   │   ├── submit-game/verify/page.tsx The emailed verify link lands here (P6-FE-05)
│   │   ├── submit-game/status/page.tsx The emailed status link: status, history, re-upload (P6-FE-09)
│   │   ├── contact-us/page.tsx
│   │   └── [slug]/page.tsx                 CMS pages: /about-us, /privacy-policy, …
│   ├── preview/                  The admin panel's preview links, never cached, noindex (P4-FE-08, 09):
│   │                             pages/[pageId]/page.tsx and blog/posts/[postId]/page.tsx
│   └── internal/                 Server-only endpoints called by our own systems
│       ├── health/route.ts       Health check for Docker and the proxy
│       ├── gallery/              Component gallery: page.tsx + _parts/ (404 unless WEB_ENABLE_GALLERY=true);
│       │                         games/ shows the game tiles, cards and grids, sections/ the homepage
│       │                         sections and rows, both with the sample games in _parts/; content/ a
│       │                         rich-text sample (P4-FE-07); error-check/ fails on purpose for the error-page tests; bot-check/ is a
│       │                         demo form with the bot-check widget (tests/bot-check.spec.ts)
│       └── revalidate/route.ts   The backend calls this to refresh cache tags
│
├── features/                     One folder per feature. Most code lives here.
│   ├── home/                     Homepage sections and the section renderer; components: HomepageSections
│   │                             (the renderer, P3-FE-04), PromoBanner, Hero, PlayPill, MostPlayedRow; lib: homepage-blocks.ts (the intro text and the developer
│   │                             block share one panel; 1-based large tile positions to indexes)
│   ├── catalog/                  Game lists, cards, tiles, list banner, sorting, pagination. components:
│   │                             GameTile, HeroSideTile, GameCard, TileGrid, GameGrid, their skeletons,
│   │                             GameArt (image + swatch), GameBadge, GameRating, HeartMarker, SectionHeader,
│   │                             HorizontalStrip, CategoryCard, ContentPanel, ListBanner, ListPage (the one
│   │                             list page template, P3-FE-05), TagPills; lib: sort-options.ts, format.ts
│   │                             (play counts and dates with Intl), list-query.ts (`page` and `sort`),
│   │                             media-image-loader.ts (the media variant for a width, FE-0023),
│   │                             list-page-size.ts (24), category-page.ts (title, tagline, breadcrumb),
│   │                             fixed-lists.ts (the all, new, popular and trending lists),
│   │                             tag-and-collection-pages.ts (their hues and banner texts). Client
│   │                             components import its index, so nothing in it reads server-only code
│   ├── fixed-lists/              FixedListPage and fixedListMetadata: /games, /new-games, /popular-games,
│   │                             /trending-games (P3-FE-07; server only, so out of catalog/)
│   ├── game/                     Game page (P3-FE-12): GameInfoPanel (server only: rich text), GameScreenshots,
│   │                             RelatedPanel, PopularStrip, GameActions (the action bar's RatingButtons,
│   │                             the favorite heart and ShareButton, P3-FE-13); lib: playable-game.ts
│   │                             (`toPlayableGame`), game-details.ts (engine, age, language, release
│   │                             month), rating-votes.ts (the vote shown before the API answers);
│   │                             GameInfoPanel takes `reportAction` for the end of its credits row;
│   │                             CrossOriginIsolatedPage and lib/isolated-page-navigation.ts keep an
│   │                             isolated game page in a document of its own (FE-0035)
│   ├── game-report/              The game report (P6-FE-08; out of game/, whose index is server only, so
│   │                             the client player can import it): ReportGameProvider (the page's one
│   │                             dialog, `useReportGame().openReport(reason?)`), ReportGameDialog,
│   │                             ReportGameForm (reasons, details, email, bot check), ReportProblemButton;
│   │                             lib/report-details.ts (reason labels, the game's build, page and window size)
│   ├── player/                   The GamePlayer client island (uses packages/game-adapters): `PlayerFrame`,
│   │                             `PlayerActionBar` and `GamePagePlayer` (records a play when the game is
│   │                             ready, P3-FE-11; imports `PlayerFrame` directly, FE-0020 update);
│   │                             ads (P5-FE-08, P5-FE-10): `AdBreakOverlay`, `usePlayerAds`; lib:
│   │                             website-ad-breaks.ts (`createShowAdBreak`, `inGameConsentOf`),
│   │                             ad-break-container.ts (the box the test provider draws a break in)
│   ├── search/                   The results page's texts (hue, count line); the box is `SearchBox` in navigation/
│   ├── favorites/                Favorites on the device (P3-FE-10): storage and store (lib), useFavorites,
│   │                             FavoriteButton, FavoriteMarker and
│   │                             favoriteMarkerFor (cards), FavoritesList (the page's games),
│   │                             FavoritesSection (the homepage's FAVORITES section), page texts
│   ├── recently-played/          Recently played on the device (P3-FE-11): storage and store (lib),
│   │                             useRecentlyPlayed, recordPlay, ContinueCard, RecentlyPlayedSection (the
│   │                             homepage's RECENTLY_PLAYED section), RecentlyPlayedList, page texts
│   ├── account/                  Player accounts (P3-FE-15, FE-0025): session store and useSession (who is
│   │                             logged in, read in the browser), the forms (login, register, forgot and
│   │                             reset password, account details), VerifyEmail, AccountPanel,
│   │                             DeleteAccountDialog, AccountButton (the header corner), safeNextPath,
│   │                             account messages; lib/library-sync.ts keeps favorites and recently
│   │                             played in step with the account (P3-FE-16, FE-0026)
│   ├── navigation/               The shell: SiteShell (skip link, header, sidebar, main, footer), SiteHeader,
│   │                             Logo, SearchBox (also on /search, filled in), FavoritesButton (header-buttons.tsx),
│   │                             Sidebar (+ nav, state, before-paint script, and the phone drawer, loaded on
│   │                             first opening by SidebarDrawerLoader, P8-FE-02),
│   │                             SidebarCategories (the "Categories" group, P3-FE-06), HeaderNav, MenuLink,
│   │                             SiteFooter (with the social links); lib: navigation.ts (the SiteNavigation
│   │                             shape, safe rel for other sites), load-navigation.ts (the admin's menus from
│   │                             GET /v1/navigation plus the sidebar categories, P4-FE-11), sidebar storage,
│   │                             brand from settings, sidebar-categories.ts (the top-level categories)
│   ├── theme/                    Theme script (applies the saved choice before paint), toggle, storage
│   ├── ads/                      AdSlot (server: decides, draws nothing when off), AdSlotView (client: fills
│   │                             near the viewport, collapses), AdErrorBoundary, AdServicesProvider (the
│   │                             page's registry, P5-FE-04); lib: ad-slot-decision.ts (decideAdSlot: the
│   │                             switches in order, P5-FE-03), ad-slot-style.ts (sizes as CSS variables,
│   │                             device classes), fill-slot.ts, display-slot-request.ts (the provider
│   │                             request with the child-directed flag, P5-FE-11), test-ad-outcomes.ts (the
│   │                             test provider's answers from a cookie), ad-outcome-report.ts
│   ├── consent/                  lib: consent-signals.ts (Consent Mode signals → ConsentState),
│   │                             consent-rules.ts (effectiveConsent: requireConsent, withoutConsent),
│   │                             consent-adapter.ts (ConsentToolAdapter), stub-consent.ts (the STUB tool's
│   │                             cookie), consent-mode.ts (the denied-by-default snippet) (P5-FE-06),
│   │                             cookiebot.ts (the Cookiebot adapter, P8-FE-13);
│   │                             components: ConsentModeScript, ConsentProvider (useConsent),
│   │                             StubConsentBanner, CookieSettingsButton, CookiebotScript
│   ├── cms/                      CmsPage (the /{slug} page and its preview), PreviewBanner, ExpiredPreview;
│   │                             lib/page-text.ts (description from the text, the preview notice)
│   ├── blog/                     BlogListPage, PostCard/PostGrid, BlogPostView, TableOfContents, PostImage;
│   │                             lib/post-text.ts
│   ├── faq/                      FaqGroups: the FAQ groups of /faq and the game and category FAQ blocks
│   ├── bot-check/                The Turnstile widget of the public forms (decision 0029): useBotCheck
│   │                             (token, status, reset after a refused submit, retry), BotCheck (the box,
│   │                             a loading line, a clear message with Try again); lib/turnstile-script.ts
│   │                             loads the script on demand, once, with a 15-second limit
│   ├── submissions/              The developer pages (Phase 6): SubmitGamePage (the programme, the
│   │                             guidelines, the developer FAQ, the closed notice), SubmitGameFlow (the
│   │                             form, then the files), SubmissionDetailsForm, SubmissionFiles,
│   │                             FileUploadArea/UploadRow, ResendVerification, SubmissionVerifyResult,
│   │                             SubmissionStatusView, DeveloperLinkCard; hooks: useSubmissionUploads
│   │                             (resumable uploads with @zappyo/upload-client), useAddressTokenRequest;
│   │                             lib: the form schema, file checks, labels, messages, the upload API and
│   │                             address-token.ts (reads the emailed token and strips it from the address)
│   ├── contact/                  /contact-us (P6-FE-07): ContactPage (the fixed text, decision 0028) and
│   │                             ContactForm (topics from the settings, bot check, Idempotency-Key)
│   ├── seo/                      lib/: metadata builders (site-metadata.ts, page-metadata.ts,
│   │                             route-metadata.ts), load-site-seo.ts, redirects.ts (`redirectOrNotFound`),
│   │                             sitemap-xml.ts, robots-txt.ts, web-manifest.ts, crawler-responses.ts;
│   │                             json-ld/: the JSON-LD builders (site, breadcrumb, video game, blog posting,
│   │                             FAQ page), their switches and the `JsonLd` component
│   ├── monitoring/               Error tracking (P8-FE-08, FE-0032): BrowserErrorMonitoring (starts Sentry's
│   │                             browser SDK after analytics consent, stops it when withdrawn);
│   │                             lib/monitoring-gate.ts, lib/report-error.ts (the error boundaries' report)
│   └── analytics/                Our own analytics (Phase 7, FE-0031): lib/analytics-client.ts (typed
│                                 `track`, batches of 20, beacon on leaving, never throws), analytics-page.ts
│                                 (the page's one client: early events, the on/off decision), analytics.ts
│                                 (wired to the browser: `trackEvent`, `startAnalytics`, `flushAnalytics`),
│                                 tab-identity.ts (in-memory tab id, none under DNT/GPC), arrival-entry.ts,
│                                 analytics-gate.ts, page-types.ts, page-details.ts, page-view.ts,
│                                 player-analytics.ts (player events → events), ad-slot-event.ts;
│                                 providers/google-analytics.ts (the optional Google tag, after consent);
│                                 components: AnalyticsRoot (root layout), PageViewTracker,
│                                 AnalyticsPageMarker (what a page says about itself), SearchPerformed,
│                                 GoogleAnalytics; hooks: usePlayerAnalytics (the game page's player)
│
├── components/                   Small pieces shared by several features of this app only
│   ├── form-alert.tsx            FormAlert: the message at the top of a form (refused, or a confirmation)
│   └── rich-text.tsx             RichText: the one renderer of rich text, cleaned again on the server
├── hooks/                        Hooks shared by several features of this app only
│   ├── use-game-tiles.ts         useGameTiles(slugs): the tiles of a device list, each game asked for once
│   └── use-idempotency-key.ts    useIdempotencyKey(): one Idempotency-Key per send, kept while the same data is retried
├── services/                     The typed API client and one file per API resource
│   ├── api-client.ts             The only place that calls fetch
│   ├── api-errors.ts             Typed errors: one class per status, contract and network errors
│   ├── api-base-url.server.ts    `#api-base-url` for server code: the private API address (config)
│   ├── api-base-url.ts           `#api-base-url` for client code: `/api` (package.json `imports` picks)
│   ├── catalog-request.ts        `cachedRead` and `readItemBySlug`, shared by the catalogue services
│   ├── settings.service.ts
│   ├── games.service.ts          `getGame(slug)`, `listGames(filter)`, `listRelatedGames(slug)`
│   ├── categories.service.ts     `listCategories()`, `getCategory(slug)`
│   ├── tags.service.ts           `listTags(filter)`, `getTag(slug)`
│   ├── collections.service.ts    `getCollectionPage(slug, page)`: the collection and one page of its games
│   ├── homepage.service.ts       `getHomepage()`: the homepage sections
│   ├── search.service.ts         `searchGames(text, page)` (never cached), `searchSuggestions(text)`
│   ├── game-lookup.service.ts    `lookupGames(slugs)`: tiles for the device's lists, from the browser
│   ├── ratings.service.ts        `getRating`, `vote`, `removeVote`: the visitor's vote, from the browser
│   ├── analytics.service.ts      `sendAnalyticsBatch` (keep-alive request), `beaconAnalyticsBatch`
│   │                             (`sendBeacon`): `POST /v1/analytics/events` through `/api` (P7-FE-01)
│   ├── seo.service.ts            `getSeoSettings()` (`seo` tag): canonical origin, verification, fixed pages' SEO
│   ├── sitemap.service.ts        The sitemap index and pages, the robots rules (`getRobotsRules`)
│   ├── redirects.service.ts      `resolveRedirect(path)` (`seo` tag): where an old path goes now
│   ├── pages.service.ts          `getPage(slug)`: a published CMS page, and its preview read
│   ├── blog.service.ts           The blog's posts, post, categories and preview read
│   ├── faqs.service.ts           `listFaqGroups(scope)` (`faqs` tag)
│   ├── content-preview.ts        `readContentPreview`: one never-cached preview read (page or post)
│   ├── trusted-domains.service.ts  `fetchCspSettings`: the trusted external domains and the enabled
│   │                             ad providers and consent tool (`adSources`), for the proxy's CSP
│   ├── ads.service.ts            `getAdsConfig()` (`GET /v1/ads/config`, `ads` tag), `getAdsTxt()`
│   ├── maintenance.service.ts  The maintenance switch, message and wait, for the proxy
│   ├── game-isolation.service.ts Whether a game's page must be cross-origin isolated, for the proxy
│   ├── navigation.service.ts   The admin's menus (`GET /v1/navigation`, `navigation` tag)
│   ├── player-auth.service.ts    Register, log in and out, the session, password and email links (browser)
│   ├── player-library.service.ts The signed-in player's favorites, plays and saved progress (browser)
│   ├── contact.service.ts        `getContactConfig()` (`settings` tag), `sendContactMessage(body, key)` (browser)
│   ├── game-reports.service.ts   `sendGameReport(slug, body, key)` (browser)
│   ├── submissions.service.ts    The developer submission calls: the config (`settings` tag), create,
│   │                             verify, resend, status, upload sessions and parts, finish (Phase 6)
│   └── csrf-token.ts             The CSRF token the API asks for on a player's changes
├── lib/                          App-level helpers with no React: config, cache tags, routes, formatting
│   ├── accounts.ts               `accountsOpen()` and `requireAccountsOpen()`: whether registration is on
│   ├── ads-config.ts             Server only: `loadAdsConfig()`, the ad configuration once per request (off on failure)
│   ├── analytics-settings.ts     Server only: `loadAnalyticsSettings()`, what the root layout gives AnalyticsRoot
│   ├── feature-flags.ts          Server only: `loadFeatureFlags()`, the admins' feature switches (all on on failure)
│   ├── google-analytics-csp.ts   The Google Analytics hosts for the CSP, only while a measurement id is set
│   ├── config.ts                 Reads and validates environment variables once
│   ├── field-props.ts            `fieldError`, `inputErrorProps`: a form field's error wiring (aria-invalid, describedby)
│   ├── form-messages.ts          The words a refused form shows (offline, 429 wait, bot check, field problems)
│   ├── idempotency-key.ts        `attemptFor`: a new key for new data, the same key for a retry of the same data
│   ├── submissions.ts            `submissionsOpen()`: whether developer submissions are open (off on failure)
│   ├── external-frame-sources.ts The proxy's CSP settings (trusted domains as `frame-src` sources, the ad
│   │                             providers' hosts), cached in its process (`createCspSettingsSource`)
│   ├── settings-source.ts        The proxy's in-memory cache of a value from the public settings
│   ├── maintenance.ts            Maintenance mode in the proxy: the 30-second switch, open paths, the 503
│   ├── maintenance-page.ts       The maintenance page's HTML (FE-0028)
│   ├── page-csp-sources.ts       What the forms add to every page's CSP: the bot check and the storage
│   │                             upload origin (0028, FE-0034)
│   ├── tokens/                   Token values copied for the maintenance page, which has no stylesheet
│   ├── fonts.ts                  The two fonts, self-hosted with next/font/local
│   ├── cache-tags.ts             The cache tag functions (from @zappyo/validation) and the cache time limits
│   ├── revalidate.ts             The logic of /internal/revalidate (secret, tags), testable alone
│   ├── robots.ts                 `robotsFor`: a page's robots rule, always `noindex` outside production
│   ├── request-nonce.ts          `requestNonce()`: this request's CSP nonce, set by proxy.ts
│   ├── cross-origin-isolation.ts The isolated game page's headers and the proxy's per-game isolation cache
│   │                             (`createGameIsolationSource`, FE-0035)
│   ├── request-page-isolation.ts `isIsolatedPageRequest()`: whether proxy.ts made this game page isolated
│   ├── rich-text-layout.ts       Heading ids and scrolling table boxes added to cleaned rich text (P4-FE-07)
│   ├── routes.ts                 Every URL of the site, as functions
│   ├── sanitize-rich-text.ts     Server only: sanitize-html on the shared rules (what RichText renders)
│   ├── server-log.ts             `logServerWarning`: one JSON line on the server's console
│   └── security-headers.ts       The CSP builder, the nonce, and the headers that never change
├── styles/
│   └── globals.css               Imports Tailwind and the tokens from packages/ui
├── public/                       Static files that never change: favicon.ico, icon.png, icon-192.png,
│   │                             icon-512.png, apple-icon.png (made from the owner's icon, P3-FE-18) and
│   │                             social-default.png (the default sharing picture)
│   └── brand/                    Work copies of the owner's logo and icon (used until admins upload)
├── tests/                        Playwright tests for this app only (`*.spec.ts`)
│   ├── bot-check.spec.ts         The bot-check widget on the gallery's demo form, Turnstile faked (P6-FE-04)
│   ├── contact.spec.ts           /contact-us: a sent message, a refused check, the rate limit, axe (P6-FE-07)
│   ├── game-report.spec.ts       The report dialog from the game page and the player's timeout (P6-FE-08)
│   ├── seo-metadata.spec.ts, sitemaps.spec.ts, structured-data.spec.ts, redirects.spec.ts  Metadata,
│   │                             sitemaps and robots.txt, JSON-LD, stored redirects (Phase 4)
│   ├── blog.spec.ts, cms-pages.spec.ts, faq.spec.ts, rich-text.spec.ts  The blog, CMS pages and their
│   │                             previews, /faq, rich text on the gallery's sample (Phase 4)
│   ├── shell.spec.ts, theme.spec.ts, system-pages.spec.ts, global-styles.spec.ts, security-headers.spec.ts,
│   │   health.spec.ts, revalidate.spec.ts, gallery.spec.ts  The shell, theme, 404 and error pages, styles,
│   │                             headers, health, the refresh endpoint and the component gallery (Phase 1)
│   ├── __screenshots__/          The approved screenshots, made by CI's Chromium
│   ├── game-page.spec.ts         The game page on the real website and API (P2-FE-13)
│   ├── home.spec.ts              The homepage on a layout of its own (P3-FE-04)
│   ├── category.spec.ts          The category page on categories and 29 games of its own (P3-FE-06)
│   ├── lists.spec.ts             /games, /new-games, /popular-games, /trending-games walked page by page
│   ├── tag-collection.spec.ts    Tag and collection pages (P3-FE-08)
│   ├── search.spec.ts            Search from the header, with and without JavaScript (P3-FE-09)
│   ├── favorites.spec.ts         Heart, card marks and /favorites on games of its own (P3-FE-10)
│   ├── recently-played.spec.ts   A real game played joins /recently-played after Play only (P3-FE-11)
│   ├── game-page-content.spec.ts The full game page: content without JavaScript, related, popular (P3-FE-12)
│   ├── game-actions.spec.ts      Votes that survive a reload, the count, Share's copied link (P3-FE-13)
│   ├── responsive.spec.ts        No sideways scroll at five widths, 44px tap areas and fullscreen on a phone (P3-FE-17)
│   ├── visual-review.spec.ts     Player, empty favorites and empty search in both themes; favicons; a failing list (P3-FE-18)
│   ├── submit-game-page.spec.ts  /submit-game without JavaScript, its metadata and JSON-LD, axe (P6-FE-01)
│   ├── submit-game-verify.spec.ts  The verify link: confirmed, expired, used, resend, no referrer (P6-FE-05)
│   ├── submit-game-status.spec.ts  The status link: details, history, invalid links, re-upload (P6-FE-09)
│   ├── analytics.spec.ts         The events the browser sends: page views, category_view, the player
│   │                             funnel, search, favorites, nothing from a preview (P7-FE-01 to 04)
│   ├── accessibility.spec.ts     axe on every page type in both themes, and the keyboard-only flow (P8-FE-04)
│   ├── third-parties-and-images.spec.ts  No third party before consent, no game domain before Play, no
│   │                             oversized picture, one high-priority picture at most (P8-FE-03)
│   ├── accounts/                 With registration opened, in the "Accounts Chromium" project that runs
│   │                             after the others, one file at a time: accounts.spec.ts (P3-FE-15) and
│   │                             library-sync.spec.ts (favorites, plays and progress on two devices, P3-FE-16)
│   ├── player/                   Games inside the player: sdk-examples.spec.ts and support/player-harness.ts,
│   │                             a bare page around the real player controller (FE-0019)
│   ├── site-wide/                Tests that change every page, in "Site-wide Chromium": crawl, maintenance,
│   │                             navigation, ads.spec.ts (the six placements in test mode, collapse,
│   │                             the pre-game advert, the STUB banner, ads.txt, the emergency drill, P5)
│   │                             submissions-closed.spec.ts (the developer blocks and footer links, P6-FE-06)
│   │                             and submit-game.spec.ts (the form, uploads, limits, resume, P6-FE-01 to 04),
│   │                             analytics-settings.spec.ts (collecting off, Google Analytics and consent,
│   │                             feature switches, P7-FE-01, 04, 06), rankings.spec.ts (seeded statistics,
│   │                             the worker's compute-trending, list orders and badges, P7-FE-07),
│   │                             cookiebot.spec.ts (a fake `uc.js`: accept, decline, withdraw, P8-FE-13)
│   └── support/                  Helpers that set up data through PostgreSQL and Redis (`pg`, `ioredis`);
│                                 csp-test.ts (the `test` every spec uses: it fails a test on any CSP
│                                 violation, P8-FE-07); policy-state.ts waits until the policy follows the
│                                 ad and analytics settings; live-links.ts finds a link that still answers
│                                 200 (other specs remove their data meanwhile); site-crawl.ts (the crawl's
│                                 walk, P4-FE-12); google-tag-fake.ts (the Google tag faked, P8-FE-13); ad-fakes.ts (Google's ad code faked, shared with the
│                                 end-to-end scenarios); backend-state.ts (settings written straight to
│                                 PostgreSQL and Redis); database.ts (the connection); game-state.ts creates and publishes a game;
│                                 example-game.ts answers its address with the Canvas SDK example;
│                                 homepage-state.ts makes fixed home content, swaps the homepage layout and
│                                 puts it back; catalog-state.ts makes categories, tags and published games
│                                 for the list pages; cache-refresh.ts makes the API's and website's caches
│                                 stale; screenshots.ts hides what other tests change; account-state.ts
│                                 opens and closes registration and makes email link tokens;
│                                 tap-targets.ts finds controls without a whole 44px tap area;
│                                 ads-state.ts sets the ad settings, placements and AdSense, and puts them back;
│                                 analytics-state.ts answers the analytics route and keeps each batch,
│                                 and sets and puts back the analytics and features settings;
│                                 rankings-state.ts seeds daily statistics and play counts, runs the
│                                 worker's compute-trending (`pnpm run-job`) and puts every score back;
│                                 bot-check-fake.ts fakes Turnstile with page.route (pass, fail, unreachable)
│                                 and stops anything else bound for Cloudflare; submissions-state.ts opens
│                                 and closes developer submissions, sets their limits and puts them back;
│                                 inbox-state.ts forgets the public form rate limits and reads what was
│                                 stored; submission-records.ts seeds submissions with their emailed
│                                 tokens; token-page.ts checks an emailed token left the page
├── test/                         Vitest setup and stand-ins (setup.ts, empty-module.ts for `server-only`);
│                                 fixtures/ (`gameSummary()`, a tile's game; `publicGame()`, a game page's game;
│                                 `testModeAdsConfig()`, `testPlacement()`; blog-post.ts; site-seo.ts, the
│                                 site facts the metadata builders read); setup.ts stands in for
│                                 `loadAdsConfig` (ads off) in every unit test
├── scripts/run-next.mjs          Runs the Next.js CLI with the root .env loaded and telemetry off
├── instrumentation.ts            Reads the config at server start, so a bad variable stops the server;
│                                 starts the server's error monitor and reports request errors (`onRequestError`)
├── instrumentation-client.ts     Runs in the browser first: Zod without `eval` (CSP)
├── proxy.ts                      Next.js request proxy ("middleware" before Next.js 16): CSP, nonce, frame hosts,
│                                 the CSP report target (`Reporting-Endpoints`), the isolated game page's
│                                 COOP and COEP (FE-0035)
├── next.config.ts                Also sets the security headers that are the same on every response
├── vitest.config.ts              Unit and component tests (jsdom)
├── playwright.config.ts          Browser tests: five browser projects plus "Accounts Chromium" and "Site-wide
│                                 Chromium"; starts the API and a production build
├── tsconfig.json
└── package.json
```

### Inside a feature folder

Every feature has the same inner shape. Create only the parts it needs.

```text
features/favorites/
├── components/           React components of this feature
│   ├── favorite-button.tsx
│   └── favorite-button.test.tsx
├── hooks/                Hooks of this feature
│   └── use-favorites.ts
├── lib/                  Plain functions (no React): rules, mappers, storage
│   ├── favorites-storage.ts
│   └── favorites-storage.test.ts
├── types.ts              Types that are local to this feature
└── index.ts              The public surface of the feature
```

Rules:

- A file in `app/` is short. It reads params, calls services, and renders feature components. No business
  rules, no markup details.
- A feature imports from `packages/*`, `services/`, `lib/`, `components/`, `hooks/`. A feature may import
  another feature **only** through that feature's `index.ts`.
- A feature whose `index.ts` client components import (`catalog`) exports nothing that reads server-only
  code (`lib/config`, `services/` on the server); such parts go in a feature of their own (`fixed-lists`).
- A function a server component calls is never exported from a `'use client'` file (it would arrive as a
  client reference); put it in a plain file next to it (`favorite-marker-for.tsx`).
- `services/` is the only place that knows API paths. `lib/routes.ts` is the only place that knows site
  URLs. Components never build a URL string by hand.
- Tests sit next to the file they test.

## 2. `packages/ui` — shared components and tokens

```text
packages/ui/
├── src/
│   ├── tokens/
│   │   ├── tokens.css            CSS variables for dark and light, plus fixed colours
│   │   ├── theme.css             Tailwind v4 @theme mapping (colours, radius, fonts, shadows)
│   │   ├── category-color.ts     swatch and tint from a hue
│   │   ├── brand-colors.ts       The brand colours as hex, for the web manifest and the browser's theme colour
│   │   ├── tokens.test.ts        Token values = the design system table; WCAG AA for every text pair
│   │   └── contrast.test-helpers.ts  oklch → WCAG contrast (tests only, not built)
│   ├── components/               Generic components, one per file with tests beside them: button,
│   │                             icon-button, badge, chip, tag-pill, input, textarea, select, checkbox,
│   │                             radio, field,
│   │                             field-styles (the shared look of the fields), skeleton, empty-state,
│   │                             error-state (state-block), toast, dialog, menu (Radix dropdown menu),
│   │                             breadcrumb, pagination (+ pagination-items), sort-switch, faq-item, key-cap,
│   │                             style-nonce (gives the CSP nonce to Radix's <style> elements), drawer
│   ├── lib/                      cn (class merging with the type scale), link (LinkComponent), hue
│   ├── icons/nav-icons.ts        The allowed navigation icons (NAV_ICONS, isNavIconName)
│   └── index.ts
├── test/setup.ts                 Vitest setup (jsdom cleanup)
└── package.json
```

- Only generic pieces go here: things that do not know what a "game" is. A `GameCard` lives in
  `apps/web/features/catalog`; the `Badge` it uses lives in `packages/ui`.
- shadcn/ui components are added here, then restyled with our tokens.
- The admin panel imports the same tokens and base components.

## 3. `packages/game-adapters` — the player core

```text
packages/game-adapters/
├── src/
│   ├── player/
│   │   ├── player-machine.ts     The states and the only moves between them (no React)
│   │   ├── player-controller.ts  Everything the player does but drawing (no React)
│   │   ├── player-copy.ts        Every word the player shows
│   │   ├── use-game-player.ts    One controller per mounted player, for React
│   │   ├── use-fullscreen.ts     Fullscreen on the stage, the fill-the-screen fallback, orientation lock
│   │   ├── game-player-stage.tsx The stage: one screen per state, the iframe in loading and playing
│   │   ├── game-player.tsx       Hook and stage in one element (the admin preview)
│   │   ├── player-debug-log.ts   The admin preview's log: usePlayerDebugLog and the line wording
│   │   ├── player-debug-log-list.tsx  Draws the log as a list
│   │   └── player.test-helpers.ts  A clock moved by hand and two browsers (not built)
│   ├── ads/                      In-game ads, host side (P5-FE-08, P5-FE-10)
│   │   ├── in-game-ad-decision.ts  decideInGameAd: whether an in-game ad may run, and through which provider
│   │   ├── ad-frequency.ts       createAdFrequencyLimit: the interstitial gap and per-visit maximum
│   │   ├── ad-break-host.ts      createAdBreakHost: decides, runs the break through the page's provider call, answers
│   │   └── in-game-ad.test-helpers.ts  A configuration with in-game ads on (not built)
│   ├── adapters/
│   │   ├── adapter-names.ts      Which adapter each integration method and engine needs (data)
│   │   ├── adapter.test-helpers.ts  Fake page, frame and game for the adapter tests (not built)
│   │   ├── hosted-html5.adapter.ts  Also `attachFrame`, shared by adapters that load the same way
│   │   ├── unity-webgl.adapter.ts
│   │   ├── external-iframe.adapter.ts
│   │   └── custom.adapter.ts
│   ├── registry.ts               Adapter registry
│   ├── frame/                    Builds the iframe URL (public play, external, admin preview), sandbox and allow
│   ├── checks/                   Browser, WebGL, WebAssembly, device, keyboard, orientation and online checks; `environment.ts` (`detectEnvironment`)
│   ├── messaging/                Host side of the postMessage protocol, with its rate limiter
│   ├── types.ts                  GameAdapter, PlayableGame, AttachContext, AdapterCallbacks, AdapterHandle, LoadWarning (player events are in `player/player-machine.ts`)
│   └── index.ts
└── package.json
```

Used by `apps/web` (public play) and `apps/admin` (build preview). It imports message **types** from
`packages/game-sdk` (and, since P2-FE-05, its `parseMessage` and `createMessage`) so both sides share one
definition. It also uses `@zappyo/validation` (the runtime-config allowlists the frame builder reads). Since
P2-FE-10 it is a React package like `packages/ui` (React is a peer dependency) and uses
`@zappyo/ui` (`Button`, `cn`) and `lucide-react` for the stage; both apps' Tailwind scan
`src/player` for its classes. Its component tests run in jsdom (files that start with
`// @vitest-environment jsdom`); the rest run in Node. Since P5-FE-08 it also uses `@zappyo/ad-providers` for the in-game ad
types (`ConsentState`, `AdBreakRequest`, `AdBreakResult`); the provider adapters themselves stay in that
package and the page passes their `showAdBreak` in.

## 4. `packages/game-sdk` — the optional SDK for game developers

```text
packages/game-sdk/
├── src/
│   ├── sdk.ts                    createGameSdk: the SDK a game calls (handshake, sending, requests, events)
│   ├── script.ts                 Entry of the one-file script: puts one SDK on window.ZappyoGameSDK
│   ├── messages.ts               Message envelope and every message type (shared with the host)
│   └── index.ts                  The npm package: messages.ts and sdk.ts
├── scripts/
│   ├── build-sdk-script.mjs      Bundles script.ts with esbuild into dist/zappyo-sdk.js
│   └── build-examples.mjs        Copies each example with the SDK script and Phaser into dist/examples/
├── examples/
│   ├── canvas-sdk/, canvas-plain/  Star Catcher in plain JavaScript / HTML5 Canvas, with and without the SDK
│   ├── phaser-sdk/, phaser-plain/  The same game in Phaser
│   └── unity/                    ZappyoSdk.jslib (the WebGL bridge) and ZappyoSdk.cs
├── README.md                     The developer guide: every call, every engine, external iframe games
└── package.json
```

It has no dependencies a game developer installs and is built as one small script that a game can load with
a `<script>` tag, and also as a workspace package (not on the npm registry yet). Its message schemas use `zod/mini`, bundled into the script
([FE-0015](./decisions/FE-0015-sdk-messages-on-zod-mini.md)). It imports none of our other packages. The
package `build` runs `tsc`, then the script build, then the examples build (`scripts/build-examples.mjs`); the script ships inside each game build as
`zappyo-sdk.js` ([FE-0018](./decisions/FE-0018-sdk-script-ships-inside-each-build.md)). `src/script.ts` is
left out of the `tsc` build, so the npm package has no side effects. The examples are plain browser scripts
built by copying ([FE-0019](./decisions/FE-0019-example-games-and-their-browser-check.md)); the built ones
are the test fixtures `example-*.zip` and run inside the player in `apps/web/tests/player/`.

## 5. `packages/ad-providers` — ad provider adapters

Built in Phase 5 (P5-FE-01, 02, 07, 09; [ads-and-consent.md](./ads-and-consent.md) section 4).

```text
packages/ad-providers/
├── src/
│   ├── types.ts                  AdProviderAdapter, the slot and break requests, the result types,
│   │                             allowsPersonalisedAds (consent and child-directed)
│   ├── consent.ts                ConsentState (adsAllowed, personalisedAdsAllowed, analyticsAllowed),
│   │                             NO_CONSENT, FULL_CONSENT
│   ├── registry.ts               createAdProviderRegistry: lookup, the time limits, never a throw, the
│   │                             one outcome callback
│   ├── timeout.ts                withTimeout and delay over a replaceable scheduler
│   ├── campaigns.ts              pickRunningCampaign, isCampaignRunning, campaignLinkOf
│   ├── script-loader.ts          loadScriptOnce: one <script> per document and address
│   ├── adsbygoogle.ts            Google's adsbygoogle queue (push, requestNonPersonalizedAds)
│   ├── csp-sources.ts            The hosts each provider needs in the website's CSP (P5-FE-13)
│   ├── providers/
│   │   ├── adsense-display.provider.ts
│   │   ├── h5-games-ads.provider.ts  Runs in whichever document it is given (decision 0027 point 8)
│   │   ├── internal-promo.provider.ts
│   │   └── test.provider.ts      Used in test mode and in automated tests; told any outcome
│   ├── ad.test-helpers.ts        Fresh pages, requests and campaigns for the tests
│   └── index.ts
└── package.json
```

It draws with the DOM only (no React), so it runs in the website and, for H5 Games Ads, inside a game
document. It imports `@zappyo/validation` (provider keys, formats, campaign and id schemas) and `zod`. Its
tests run in jsdom and never reach Google: they watch the `<script>` and `<ins>` elements the adapters add.

## 6. `packages/upload-client` — uploads from the browser to storage

Added in Phase 6 (decision 0028 section 8), from the admin panel's own client
([AD-0009](../adminpanel/decisions/AD-0009-our-own-upload-client-instead-of-uppy.md)).

```text
packages/upload-client/
├── src/
│   ├── upload-file.ts            Sends one file in parts through an upload session: slicing, parallel
│   │                             parts, progress, pause, resume, cancel
│   ├── xhr-part-sender.ts        Sends one part with XMLHttpRequest (for upload progress)
│   ├── retry.ts                  Retries a failed part after a pause; signs an expired URL again once
│   ├── errors.ts                 The upload's error types
│   └── index.ts
└── package.json
```

Each app passes its own API calls: the website's are in
`apps/web/features/submissions/lib/submission-upload-api.ts`, used by `useSubmissionUploads` on
`/submit-game` and the status page.

## 7. Where does a new frontend file go?

| You are adding… | Put it in… |
|---|---|
| A new URL | `apps/web/app/…/page.tsx`, plus a row in [routing-and-rendering.md](./routing-and-rendering.md) |
| A component that knows about games, categories, ads | `apps/web/features/<feature>/components/` |
| A generic component (button, dialog, chip) | `packages/ui/src/components/` |
| A hook used by one feature | `apps/web/features/<feature>/hooks/` |
| A call to the API | `apps/web/services/<resource>.service.ts` |
| A cache tag | `packages/validation/src/web-cache/cache-tags.ts` (shared with the API), re-exported by `apps/web/lib/cache-tags.ts` |
| A site URL | `apps/web/lib/routes.ts` |
| A colour, radius, font or shadow | `packages/ui/src/tokens/` and [ui-ux-design-system.md](./ui-ux-design-system.md) |
| A new kind of game loader | `packages/game-adapters/src/adapters/` and register it |
| A new SDK message | `packages/game-sdk/src/messages.ts` and [game-player.md](./game-player.md) |
| A new ad provider | `packages/ad-providers/src/providers/` and register it |

## 8. Walkthrough: adding a new page

Example: a page `/collection/{slug}` that lists the games of a collection.

1. **Plan.** Find or add the step in the phase plan. It must list its tests.
2. **Contract.** Check that the request and response schemas exist in `packages/validation`. If not, that is
   backend work first.
3. **Service.** Add `getCollectionPage(slug, page)` to `services/collections.service.ts` (the API sends the
   collection and one page of its games in one answer). It calls the API client and sets cache tags from
   `lib/cache-tags.ts`.
4. **Route helper.** Add `routes.collection(slug)` to `lib/routes.ts`.
5. **Feature.** If the page needs new pieces, add them under `features/catalog/`. Reuse `ListBanner`,
   `GameGrid`, `Pagination`.
6. **Page.** Create `app/(catalog)/collection/[slug]/page.tsx`. It reads `slug` and `page` (a collection keeps its own order), calls
   the services, returns `notFound()` when the collection does not exist, and renders the feature
   components. Add `generateMetadata` using the builders in `features/seo`.
7. **States.** No route-level `loading.tsx` on a page that can 404 ([FE-0013](./decisions/FE-0013-real-404-before-streaming.md));
   put a skeleton `Suspense` around a slow block instead. Make sure the empty state and error state exist.
8. **SEO.** Add the page to the right child sitemap and add its JSON-LD.
9. **Tests.** Write the tests the plan step lists.
10. **Docs.** Add the route to [routing-and-rendering.md](./routing-and-rendering.md). Tick the plan step.

## 9. Walkthrough: adding a new feature

1. Create `features/<name>/` with only the parts you need.
2. Put rules and data handling in `lib/` as plain functions and test them alone.
3. Put React pieces in `components/`. Server components by default; add `'use client'` only to the smallest
   piece that needs it.
4. Export the public pieces from `index.ts`.
5. Add the feature to the tree in this file.
