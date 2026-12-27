# KYP — Know Your Project (Zappyo)

**Read this file first. Every time. Before writing any code.**

`kyp` is the single place that explains what Zappyo is, how it is built, what was decided and why, and what
to build next. Code and `kyp` must always tell the same story.

> **Current state (update this line when it changes):** **Phase 1 — Foundation is done** (2026-12-05,
> [plan](./plans/phase-1-foundation.md)). Built: the monorepo with shared config, commit hooks, the local
> Docker services and `pnpm run setup`; the API (config, logging, errors, health checks, database, Redis,
> cache, rate limits, admin sign-in with optional two-factor, permissions, audit log, admin users and roles,
> settings and maintenance mode) and the worker (email, session cleanup) with the storage package; the
> website foundation (tokens, fonts, base components, API client, theme, security headers, site shell, error
> pages); the admin panel foundation (sign-in, guards, layout shell, building blocks, admin users, roles, My
> account, dashboard); Dockerfiles for the four apps; CI (the admin panel's tests and the end-to-end
> scenarios on every browser); and end-to-end scenario 1. Waiting for the owner: the Gmail details for real email and the final domain names (the
> branch rule on `main` was set on 2026-12-20). **Phase 2 — Universal Game Management is done, with the
> owner's exception** (2026-12-19, started 2026-12-06, [plan](./plans/phase-2-game-management.md)): Construct
> and Unity's decompression fallback are not verified, because no build exists, and the owner chose to launch
> with the tested open-source samples ([decision 0038](./decisions/0038-owner-launch-answers.md) point 14).
> What it built: the plans are reviewed (P2-PL-01), the
> test fixtures are generated (P2-PL-02), and ClamAV and the local proxy for game hosts, previews and media
> run in Compose (P2-PL-03), with an automated test of the headers every kind of game file is served with
> (P2-PL-04). Backend: the catalogue and game tables exist (P2-BE-01) and every Phase 2 route has its
> request and response schemas (P2-BE-02); the categories and tags modules are built (P2-BE-03,
> P2-BE-04), game ZIP uploads go straight to quarantine and become queued builds (P2-BE-05), and the
> media library turns uploaded images into WebP and AVIF variants in the worker (P2-BE-07); rich text is
> sanitised on save (P2-BE-08), and the games module creates, edits, copies and bins games with their
> categories, tags, media and runtime configuration (P2-BE-09). In the worker, the archive check refuses
> unsafe ZIPs before anything is extracted, with build path rules shared with the API (P2-BE-10), and safe
> extraction counts real bytes so a lying archive stops at its declared size (P2-BE-11); extracted files are
> checked for forbidden types, disguised programs and suspicious scripts (P2-BE-12), and the worker scans
> files with ClamAV, never treating "no answer" as clean (P2-BE-13), and finds each build's entry page
> (P2-BE-14) and suggests its engine, refusing a Unity project uploaded instead of its WebGL build
> (P2-BE-15), and decides the headers every game file is stored with, checked against the same table as
> the proxy's header test (P2-BE-16). Game folders upload file by file with their structure kept, after the
> API checks every path and limit (P2-BE-06). The `process-build` job runs these stages in order on each
> queued build, resuming after a crash where it stopped, and ends it `READY` with its files and headers
> stored, or `REJECTED` / `FAILED` with a reason and nothing left behind (P2-BE-17). Admins can follow a
> build's progress, correct its entry point or engine, retry a failed build and cancel one in progress
> (P2-BE-18). A ready build can be previewed privately in the admin panel's frame through a 15-minute link,
> and the proxy serves a game's pages only when the API allows it, with that game's own security headers
> (P2-BE-19). An admin can make any ready build the live one, or roll back to an older one, in one step that
> two admins cannot interleave (P2-BE-20). A game can be sent for review, published, scheduled, hidden,
> archived, or switched off in an emergency; it is published only when every requirement on the checklist is
> met, by the button or at its scheduled time, and its pages follow each change at once (P2-BE-21). A game
> can also be another site's page: its address is checked at once and every day (secure address, trusted
> domain, a real web page that allows being embedded), without ever reaching our own network, and it can be
> published only while the check passes (P2-BE-22). Storage no longer grows on its own: an admin can delete an
> old version (never the live one), old versions are removed daily beyond the number kept, abandoned uploads
> and leftover temp folders are cleaned up every hour, a build whose job was lost is queued again, and
> turning cross-origin isolation on or off rewrites the stored headers of every build (P2-BE-23). An admin can
> publish, hide, archive, delete or re-categorise up to 100 games at once and see which succeeded and why
> each other one did not, and can set the manual order of games (P2-BE-24). The admin dashboard has real
> numbers: games per status, builds in progress and failed, and the newest builds (P2-BE-25). An admin who
> may upload can read the upload limits, so the panel shows them before a file is chosen (P2-BE-28). A game in
> the bin can be deleted forever, with its versions and every stored file; if the cleanup cannot be queued,
> nothing is deleted (P2-BE-29). The backend
> steps of Phase 2 are done, the check with real game builds (P2-BE-26) last. The website steps have started: the game and the site now share one definition of every message
> they exchange, and each side drops a message that is not exactly right, with the reason (P2-FE-01). The
> player's states (waiting, checking, loading, playing, timed out, failed, unsupported, rotate) and the only
> moves between them are plain tested code, with the loading timeout and the limit of three retries
> (P2-FE-02). Before anything loads, the player can say why a game cannot run here: wrong device, no
> keyboard, no WebGL or WebAssembly, offline, or a phone held the wrong way (P2-FE-03). Every game frame
> gets its address, sandbox and browser permissions from one tested function that refuses anything unsafe,
> and the website may frame only game hosts (P2-FE-04). The player listens only to its own game frame:
> each message must come from the game's exact address, belong to the current play, stay within a rate
> limit and use only features the game has, and a request for a missing feature gets a polite "no"
> (P2-FE-05). Plain HTML5, Phaser, Construct, Godot, PlayCanvas and Three.js builds now have the player's
> default way to load: ready when the game says so, or when the page has loaded if it does not use the SDK
> (P2-FE-06). Unity games have their own way to load, which refuses browsers without WebGL 2 or
> WebAssembly and warns phone players before a large game (P2-FE-07). Games on trusted outside sites load
> in the same sandbox, and the website now lets its pages frame exactly the sites admins trust (P2-FE-08).
> Games with a custom setup load with exactly the options an admin chose, and never with an unsafe one
> (P2-FE-09). The player itself is built: a Play screen with the game's artwork, a loading bar, and a
> clear screen for every problem, with Retry and Restart, fullscreen (or a full-screen fallback on
> iPhone) and a "turn your device" prompt; the game's frame exists only after Play and is removed when the
> player leaves the page, and the game pauses while the tab is hidden (P2-FE-10). Game makers now have the
> Game SDK: one small file they copy into their game (or a package they bundle) that tells the player how
> far loading is and when the game is ready, asks for ads and saves progress, and does nothing harmful when
> the game runs outside Zappyo; uploads that include it get the basic SDK feature switched on (P2-FE-11).
> A developer guide and four small example games (plain HTML5 Canvas and Phaser, each with and without the
> SDK), plus a bridge for Unity games, show how to use it; each example is played in the real player in an
> automatic browser test (P2-FE-12). The API now gives a published game to the public site, with what the
> player needs to play it (P2-BE-27). A published game now has its own page on the website, `/games/{slug}`:
> its name, short description and the player, with Restart and Fullscreen below it; it is hidden from
> search engines until the full page comes in Phase 3, and a change shows within a minute (P2-FE-13).
> The player can also show a private preview of a build that is not published: it loads only the
> preview address the API gives for that build, keeps the same sandbox, picks up a refreshed address
> without reloading the game, and keeps a log of what the player and the game do (P2-FE-14).
> The admin panel's first Phase 2 building block is in: lists and category trees that the admin reorders by
> dragging or with the keyboard, saving each change at once and putting the old order back if the save
> fails (P2-AD-01, AD-0008).
> The image upload widget is in too: it shows the formats and limits first, refuses a wrong file before
> sending anything, sends the image straight to storage with a preview and a progress bar, waits for the
> worker, then shows it from the media host with an alt-text field. It runs on our own small upload client
> instead of Uppy (P2-AD-02, AD-0009).
> The media library is in the panel at `/media`: a grid of every image with search and type and status
> filters, an upload button, and a details panel to write a title and alt text, see where the image is
> used, and delete it while nothing uses it. Forms get a media field with a picker that lists ready
> images and can upload a new one (P2-AD-03).
> Forms can now hold rich text: a TipTap editor with a small toolbar (headings, bold, italic, lists, links,
> images from the media library, tables where allowed), and one viewer that cleans stored text again in the
> browser before showing it. The editor, the viewer and the API's sanitiser use one shared set of rules, so
> a link the editor accepts is one the server keeps (P2-AD-04, AD-0010).
> The categories tree is in the panel at `/categories`: every category with its visibility, featured flag
> and game count, reordered and nested up to three levels by dragging, the keyboard or the row menu, each
> move saved at once and still there after a reload; the row menu also hides, shows and features a
> category (P2-AD-05). A category is created and changed in its own form at `/categories/new` and
> `/categories/<id>`: name, slug (it follows the name until edited), parent (never itself or one of its own
> subcategories, and only where three levels still fit), icon and banner from the media library, a
> rich-text description, shown on the website and featured; a slug another category uses shows on the slug
> field (P2-AD-06). A category is merged into another (its games move there; the admin types its name) or
> deleted (its games move to the category the admin picks) from the tree's row menu; one with
> subcategories says to move them first (P2-AD-07). Tags are managed at `/tags`: a table searched by name
> or slug and sorted by name, published games or date, with create and edit in a dialog (a slug another tag
> uses shows on the slug field), merge into another tag found by a search in the dialog (every game keeps
> the target once; the admin types the name) and delete (P2-AD-08). Games are listed at `/games`: icon,
> title, status, type, primary category, developer, active and newest build, plays and dates, searched,
> filtered by status, type, category and newest build, sorted and paged by the API with the state in the
> URL. Selected games are published, hidden, archived or deleted at once, each button only for an admin
> who may; a refused game is listed with its reason (what a game not ready is missing). Change the order
> places the first 100 games by drag, keyboard or Move up / Move down, each move saved at once. Every role
> reads the category tree now, for the filter (P2-AD-09). New game opens `/games/new`: title, slug (it
> follows the title) and one of the four ways a game is added, each explained in a line; a slug another
> game uses shows on the slug field with a free one to try, and the new draft opens on its Builds tab, or
> Game configuration for an external URL (P2-AD-10). A game opens in the editor at `/games/<id>`: its
> title, address, status and View on site (once published) above a tab bar where each tab is its own
> address, with a warning dot on a tab that misses what publishing needs. Builds is a plain summary for
> now; the editor is read only, and says why, without Edit games or for a game in
> the bin (P2-AD-11). The Basic tab, now the first one, edits the title, slug, descriptions,
> categories (one primary, chosen by path), tags (found by a search), developer, release, language, age
> classification and licensing; a published game warns before its slug changes, and a save made from an
> older version opens the stale-update dialog (P2-AD-12). The Media tab chooses the icon, thumbnail,
> featured image, banner, preview GIF and screenshots (added, removed and reordered) from the media library,
> says the size each needs and warns about a smaller image; its save sends every image with the game's
> version (P2-AD-13). The Game configuration tab has three parts that save on their own: the game setup
> (how the game is added, kept as it is while published or scheduled; supported devices; the active
> version and the engine, which also sets the version's engine), an external game's address with Check URL
> and a line per check, and the player settings (screen, loading, permissions, servers and start
> parameters one per line, the defaults until saved once). Checking an address is a game edit with its
> version, like any save (P2-AD-14). System › Settings opens the Games settings: the trusted external
> domains, one per line, and how many old versions each game keeps and for how long; a refused domain on
> the Game configuration tab links there for an admin who may change it (P2-AD-26). The Content tab edits
> how to play, features, tips and tricks and more about the game in rich text, and the controls as rows of
> a key and what it does, added, reordered and removed, an empty row left out (P2-AD-15). The Builds tab
> uploads a build: a ZIP or the game's folder, the limits shown first and broken ones refused before
> anything is sent, straight to storage with progress, speed and time left; Pause and Resume carry on
> from what arrived, a dropped connection waits and carries on by itself, and Cancel deletes the upload
> (P2-AD-16). Above the upload, the newest build's status panel follows it every two seconds until it
> ends: its steps and stage in words, progress, Stop processing, and a card for a ready build (engine,
> start file, files, size), a failed one (what to do, the worker's reason, Retry only where it can help,
> Set the start file when none was found) or a rejected one (no Retry, Upload a different build). Each
> build has its page with the detection, the safety checks and the whole log (P2-AD-17). Below it, the
> version history lists every build newest first, with its status, size, who uploaded it, when, and the
> Active tag, and follows new uploads without a reload (P2-AD-18). A ready build can be played privately
> from its card or the history's menu: the shared game player on a private address on the game domain,
> renewed before it ends, with Desktop, Tablet and Phone widths, Reload, Fullscreen and the player's event
> list. It is the only admin screen allowed to frame the game hosts, so it always loads in full (P2-AD-19,
> AD-0011). From the history's menu a version is made live, an older one with a rollback warning, and an
> inactive version's files are deleted while it stays listed; the Active tag moves at once, and an
> activation by another admin in the meantime is named (P2-AD-20). The Publication tab shows the publish
> checklist, each missing line linked to the tab that fixes it, and only the status changes the game's
> status allows: Publish and Schedule (in the admin's time zone) stay off until every line is done, then
> Cancel schedule, Send for review, Hide, Archive and the emergency Disable and Enable with a reason; a
> publish the server refuses marks the missing lines (P2-AD-21). A game is duplicated (the draft copy opens)
> or moved to the bin from the games list's row menu or the Publication tab, with Undo in the toast; the Bin
> (`/games/trash`) restores a game or deletes it forever once its title is typed, and a game in the bin opens
> read only with Restore (P2-AD-22). The dashboard shows admins with `dashboard.view` the games by status, each
> number opening the games list filtered by it, the builds in progress and failed, and the latest builds, each
> opening its build page (P2-AD-23). Several games are put in a category at once from the game table's bulk
> bar, each refused game listed with its reason (P2-AD-25). The Phase 2 end-to-end suite has its
> admin-driven scenarios (2, 4, 6, 13 and 14 in the admin panel, 21, 22) on every browser and phone, and
> the role matrix every Phase 2 route (P2-AD-24, part A). The website plays the uploaded Canvas, Phaser and
> SDK builds on the real game page in every browser, with the progress bar, the time limit and Retry,
> fullscreen and the desktop-only notice (P2-AD-24 part B, P2-FE-15 part 1); open-source Godot, PlayCanvas
> and Three.js samples play too, an open-source Unity 6 build with Brotli files and its Gzip and
> uncompressed variants re-packed from it are uploaded, previewed and played until Unity has started
> (2026-12-15), the Brotli one published with the panel's Publish button, so a real Unity build goes from
> upload to published and playing, and CI frames a real external game (scenario 15). The security code meets its
> 95% coverage floors. The Phase 2 docs and the Phase 3 plans were reviewed against the code (P2-PL-07, part
> 1), which also moved the last hand-written storage keys onto `storageKeys` and audit-logs every preview
> token. **Phase 2 closed on 2026-12-19** (P2-PL-06, P2-PL-07, P2-BE-26, P2-FE-15; CI run 50470290464 green
> on every job): Construct, Unity's decompression fallback and the Unity bridge stay "not verified" until the
> owner sends a build. Not checked: a very large Unity build on a slow connection and a real phone (checks on
> real devices come after launch, decision 0038 point 15).
>
> **Phase 3 — Public Gaming Experience is done** (2026-12-16, started 2026-12-15 at the owner's request,
> [plan](./plans/phase-3-public-experience.md)). Its four plans were reviewed against the code first
> (P3-PL-01). Backend: the Phase 3 tables and search columns (P3-BE-01); the public game list, page, related
> games and `…/play` (P3-BE-02); public categories and tags (P3-BE-03); search with suggestions
> (P3-BE-04); collections (P3-BE-05); homepage sections (P3-BE-06); cache refresh of the website and Redis
> caching (P3-BE-07, P3-BE-08); player accounts (P3-BE-09); favorites, plays, ratings and saved progress
> (P3-BE-10 to P3-BE-13); account settings and deletion (P3-BE-14); game tiles for a list of slugs
> (P3-BE-15); no per-IP limit on the website server's own requests (P3-BE-16); and a Featured filter on the
> admin games list (P3-BE-17). Website: the homepage with every prototype section on real data; category, tag, collection and
> the all, new, popular and trending lists; search; the full game page with the player, which downloads
> nothing before Play, and its votes, favorite and share bar; ad slot placeholders; favorites, recently
> played and saved progress on the device, synced to a player account on sign-in; sign-in, register and
> account pages; and phone, tablet and desktop layouts in both themes with keyboard access and
> axe checks (P3-FE-01 to P3-FE-18). Admin panel: the homepage editor with 15 section types, collections,
> featuring, View on site, player settings and the Phase 3 end-to-end suite (P3-AD-01 to P3-AD-10).
> Platform: an admin change reaches the cached website on its own (P3-PL-02); `pnpm db:seed:demo` fills a
> demo catalogue and CI runs a Lighthouse report on the home, category and game pages for phone and desktop,
> with layout shift as the one gate (P3-PL-03, decision 0024); scenarios 8 and 12 and the visitor features
> run on all five browser projects (P3-PL-04); and the phase review compared every screen with the
> prototype, fixed the phone player's start screen and the trending chips' tap areas, and moved the rest to
> Phase 4 plans or recorded it as an accepted difference (P3-PL-05). Not done by design: the menus stay a
> fixed default until admins manage them in Phase 4 (P4-FE-11), and the 404 page's popular games come in
> P4-FE-12 (both since built). Not checked: a test on a real phone (only emulated phones in Playwright). Known gap: every page
> loads 279 KiB of JavaScript against the 110 kB budget, handed to P8-FE-02 (frontend/performance.md section 11).
>
> **Phase 4 — SEO and CMS is built and tested; it waits only for the owner's check of P4-FE-03** (started 2026-12-16 at the owner's request,
> [plan](./plans/phase-4-seo-cms.md)): its four plans were reviewed against the code (P4-PL-01), with the
> open choices settled in [decision 0025](./decisions/0025-phase-4-seo-and-content-rules.md). Backend so far: the content and SEO
> tables, SEO settings and overrides, redirects, the sitemap and robots data, CMS pages, content preview
> tokens, the blog, scheduled publishing of pages and posts, FAQs, the draft policy pages, navigation menus, the
> SEO reports and the cache tags for all of them: **the Phase 4 backend steps are done** (P4-BE-01 to P4-BE-13).
> Website so far: every page's metadata (title, description, canonical, robots, sharing tags, icons, web
> manifest) built from the API's SEO values (P4-FE-01, P4-FE-02); structured data builders, with the site-wide,
> game and category JSON-LD in place (P4-FE-03 built; its check in Google's online validators waits for the owner);
> the sitemaps and `robots.txt` (P4-FE-04, P4-FE-05); one-hop redirects for moved content and upper-case
> addresses (P4-FE-06); rich text with heading anchors and scrolling tables (P4-FE-07); CMS pages at `/{slug}`
> and their preview (P4-FE-08); the blog list, category and post pages and the post preview (P4-FE-09); the `/faq` page and the game and category FAQ blocks (P4-FE-10); the header, sidebar, footer and social menus drawn from the admin panel's menus, with
> no coded default (P4-FE-11); the maintenance page, which the proxy answers with (`503`, `Retry-After`) within
> 30 seconds of the switch (P4-FE-13); `BreadcrumbList` on every page with a breadcrumb, popular games on the
> 404 page, and a site crawl that finds no broken link and reaches every game (P4-FE-12); every admin change
> refreshes each page that shows it, checked per content type (P4-FE-14). Admin panel so far: the SEO screens
> and cards, the CMS pages, revisions, the blog, FAQs and navigation menus (P4-AD-01 to P4-AD-16), and the
> Phase 4 end-to-end suite: scenarios 18 and 20, a CMS page with revision restore, a redirect, a footer link
> and hostile rich text, with the role matrix and axe on the new screens (P4-AD-17, P4-PL-04, and the
> end-to-end part of P4-PL-02).
> The SEO checks crawl every page type and the sitemaps (P4-PL-03), and the phase review (P4-PL-05) checked the
> draft policy pages and their "Needs legal review" marker, the seo.md checklist on every route, and the Phase 5
> plans against the code (notes on each affected step). CI run 49783058918 is green on every job. Not done: P4-FE-03's
> check of one game, one category, one blog post and the home page in Google's Rich Results test and the
> Schema.org validator, which needs a person with a browser (Google answers automated requests with a bot
> check). The policy pages stay drafts until a professional legal review before launch.
>
> **Phase 5 — Advertising and Monetization is built and tested; what is left waits for Google and the owner**
> (started 2026-12-16 at the owner's request, [plan](./plans/phase-5-advertising.md)): the plans were reviewed
> against the code (P5-PL-01) and the open choices settled in
> [decision 0027](./decisions/0027-phase-5-advertising-rules.md). Backend: the ad tables and seed, provider
> settings with their secrets encrypted and never returned, placements, ad units, campaigns, the ad rules and
> consent settings, the emergency switch, one public `GET /v1/ads/config`, `ads.txt`, each game's ad switch,
> the reports model with its honest "waiting for the provider" state, and the `ads` cache tag with an audit
> entry for every change (P5-BE-01 to P5-BE-10, P5-BE-12). Website: `@zappyo/ad-providers` with the test
> provider, our own promotions, and the AdSense display and H5 Games Ads adapters; the real `AdSlot` on every
> page type, which never moves the page (a slot that cannot be filled keeps its room while seen,
> [FE-0029](./frontend/decisions/FE-0029-a-failed-ad-slot-keeps-its-room-while-seen.md)); the consent state,
> Google Consent Mode defaults and a test consent banner; ad breaks inside games through the SDK and a
> pre-game advert; child-directed pages; `/ads.txt`; the Content Security Policy for enabled providers only;
> and the emergency drill (P5-FE-01 to P5-FE-05, P5-FE-08, P5-FE-10 to P5-FE-12). Admin panel: the ads
> overview with the emergency switch and the top-bar chips, providers, placements, ad units, campaigns, ad
> rules, `ads.txt`, consent settings, the reports screen and each game's Advertising tab, with the role
> matrix and a check that no ad script loads in the panel (P5-AD-01 to P5-AD-08, P5-AD-11). The policy
> checklist, 24px from every control and no layout shift on a computer or a phone (P5-PL-03), and end-to-end
> scenarios 19 and 23 (P5-PL-04). CI run 49853776281 is green on every job. The phase review (P5-PL-05) also reviewed the
> Phase 6 plans against the code (notes in each for P6-PL-01). The demo seed turns test mode on, so the site shows labelled test ads.
> **Blocked:** sending the AdSense and H5 Games Ads applications (P5-PL-02: they review a live site on its
> own domain, with the owner's Google accounts); live AdSense and H5 Games Ads delivery and the AdSense
> host list checked against live reports (P5-FE-07, P5-FE-09, P5-FE-13); the adapter for a Google-certified
> consent tool (P5-FE-06, P5-AD-09, and P5-FE-14's "consent tool blocked" case), since built for Cookiebot
> in Phase 8 (P8-FE-13, P8-AD-17, P8-BE-18);
> provider report fetching and its numbers (P5-BE-11, P5-AD-10).
>
> **Phase 6 — Developer Submission System is built and tested; what is left waits for the owner's Gmail details**
> ([overview plan](./plans/phase-6-developer-submissions.md)); the whole phase passed CI on 2026-12-16 (run 49926811709).
> Backend built and tested: the tables, contracts and transition table (P6-BE-01), the bot check and
> idempotency (P6-BE-02), the whole submission flow (P6-BE-03 to P6-BE-11: create, email confirmation and
> expiry, uploads with the upload token, `scan-submission-file` with private preview builds under
> `submissions/`, the status page, the review queue, decisions, the private preview through
> `X-Zappyo-Preview-Prefix`, conversion to a draft game; [BE-0029](./backend/decisions/BE-0029-submission-flow-details.md)),
> developers, contact and reports (P6-BE-12 to P6-BE-14), email settings and templates (P6-BE-15) and
> submission retention (P6-BE-16). Admin built and tested: every step P6-AD-01 to P6-AD-11 (the submissions
> queue, review screen, private preview, review actions and convert to draft, the inboxes, counts, settings,
> developers and the Phase 6 browser suite).
> Website built and tested: every step (P6-FE-01 to P6-FE-09):
> `/submit-game` (the programme, limits from the settings, the form, resumable uploads straight to
> quarantine storage, the closed notice), `/submit-game/verify` and `/submit-game/status` (the emailed token
> read and removed from the address, no referrer, re-upload on changes requested), `/contact-us` and the
> game report dialog; every protected form has the bot check (P6-PL-03). Platform: Mailpit as the local
> mail catcher (P6-PL-02), Cloudflare Turnstile ([decision 0029](./decisions/0029-cloudflare-turnstile-for-public-forms.md)),
> and scenarios 16 and 17 plus the public forms test, which read every email from Mailpit (P6-PL-04). The
> Phase 7 plans were checked against the code (P6-PL-05).
> **Blocked:** real email delivery (P6-BE-15, the real-mailbox checks of P6-FE-05 and the admin's
> developer emails) waits for the owner's Gmail address and app password, given as environment variables.
>
> **Now: Phase 8 — Production Hardening** ([overview plan](./plans/phase-8-production-hardening.md)), in
> progress. P8-PL-01 is done: the owner's answers (hosting later, staging on the same server, hosted Sentry,
> uptime checker later), the team choices and what launches are in
> [decision 0031](./decisions/0031-phase-8-production-rules.md). Everything that can be built and tested
> without the real server is built first; the server, Cloudflare and the owner's accounts come after.
> Monitoring (2026-12-17): error tracking through `@zappyo/monitoring` (Sentry, errors only, one scrubber)
> in all four apps, the `check-operations-health` alert job and the website's CSP reports to our own API are
> built and tested locally (P8-BE-12 done; P8-PL-08 and P8-FE-08 wait for the owner's Sentry project).
> Deploy (2026-12-17, [decision 0032](./decisions/0032-deploy-and-rollback-on-one-server.md)): the images go
> to GHCR after CI passes on `main` and deploy to staging, a release tag deploys them to production, and the
> server's deploy script migrates, checks every app's readiness and rolls back on its own (tested on the
> production-stack check); the server setup script and the Cloudflare setup notes with the worker's edge
> purge are written and tested as far as they can be without the server (P8-PL-03, P8-PL-05 and P8-PL-06
> wait for the server, the deploy secrets and the owner's Cloudflare account).
> Backups (2026-12-17, [decision 0033](./decisions/0033-backups-from-one-container.md)): a backup image dumps
> the database encrypted with age and copies the games and media buckets to an off-server S3 store every day
> and before each deploy; `pnpm backup:check` backs up a stack, restores it into a new one and plays a game
> from it (P8-PL-07 waits for the owner's store and the server). Migrations are checked for live-database
> safety and the restore is timed (P8-BE-11 waits for staging).
> Database users (2026-12-19, [BE-0044](./backend/decisions/BE-0044-the-api-and-worker-connect-as-an-app-role.md)):
> in production the API and the worker connect as `zappyo_app`, which reads and writes rows but cannot change
> the schema; the migrate step creates or resets it after every migration, and only it and the backup use
> the owner (P8-BE-17; the stack with both users is started by `pnpm prod:check` in CI).
> Runbooks (2026-12-17): [runbooks.md](./runbooks.md) has every runbook the phase lists (deploy, roll back,
> restore, rotate a secret, a dependency down, a stuck or failed build, a queue backing up, storage full,
> Redis lost, a failed migration, a game or all ads switched off, a lost two-factor device, a malicious game,
> a stolen admin account), checked against the code by three unit tests; following each on staging with a
> second person and the timed recovery rehearsal wait for the server (P8-BE-13, P8-PL-12).
> Security review (2026-12-17): every protection in [security.md](./security.md) is matched to its code and
> test in its section 9, with the hand attacks automated (a hostile game on every browser, a player session
> on every admin route) and each host's policy reviewed; no high-severity finding. P8-PL-09 waits for
> staging (the Public Suffix List request was withdrawn by [decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md); admin sign-in alerts
> were settled by decision 0038 point 8).
>
> End-to-end on the release images (2026-12-17, [decision 0034](./decisions/0034-scenarios-on-the-release-images.md)):
> `pnpm release-stack` starts the release images in `docker-compose.prod.yml` with the test settings of
> `check/compose.e2e.yml`, and the nightly run (`nightly.yml`) runs every end-to-end suite on every browser
> and phone project against it, with the admin panel's other projects; a read-only smoke set
> (`pnpm test:smoke`) runs after each staging deploy (P8-PL-11 waits for the first green nightly run and
> for staging).
>
> Follow-ups (2026-12-19): admins choose the website's accent colour (purple, coral, blue, violet or green)
> in General settings, and every page uses it (P8-BE-16, P8-FE-11, P8-AD-14). Cookiebot is the consent
> tool (owner's answer 9): admins choose it and enter its Domain Group ID, and the website loads it and
> follows its answer, with ads on or off (P8-BE-18, P8-FE-13, P8-AD-17,
> [FE-0036](./frontend/decisions/FE-0036-cookiebot-consent-adapter.md)).
>
> **Phase 7 — Analytics and Administration** ([overview plan](./plans/phase-7-analytics-admin.md)):
> **Blocked** — every step is built and tested, and the whole phase passed CI on 2026-12-17 (run 50013349272).
> Owner answers and team choices: [decision 0030](./decisions/0030-phase-7-analytics-and-administration-rules.md)
> (core events, raw events kept 90 days, a per-tab visitor id, no web vitals, no public contact details).
> Backend (P7-BE-01 to P7-BE-12): event ingest into a Redis buffer, bot filtering and a daily-salted visitor
> hash (no raw IP), batch writes into a day-partitioned `analytics.analytics_events` table
> ([BE-0032](./backend/decisions/BE-0032-analytics-raw-events-and-day-partitions.md)), daily rollups and
> exactly-once play counts, popularity and trending scores with HOT and TOP badges, the report and dashboard
> endpoints (a part that fails is listed, the rest still loads), the append-only audit log and its search,
> the queue inspector, storage usage, the remaining settings groups (analytics, features, player defaults,
> branding by media id), feature flags that switch routes off, and the retention jobs
> ([BE-0034](./backend/decisions/BE-0034-retention-of-inbox-items-tokens-and-running-a-job-by-hand.md)).
> Website (P7-FE-01 to P7-FE-07; P7-FE-05 dropped): the analytics event client, page views and player
> events, Google Analytics only with an id and consent, switched-off features hidden, and Popular, Trending
> and the badges following the stored scores. Admin (P7-AD-01 to P7-AD-11): charts with a table view, the
> real dashboard, the analytics reports and the game Analytics tab, the audit log viewer, every remaining
> settings screen, feature flags, jobs, failed uploads and storage. Platform: the correctness check drives
> known traffic through the real API and matches every report exactly (P7-PL-02,
> [BE-0035](./backend/decisions/BE-0035-the-correctness-check-runs-the-real-api.md)); the cross-app scenarios in `tests/e2e/analytics-and-settings/`
> (P7-PL-03); the public settings secret test and the Phase 8 plan review (P7-PL-04).
> **Blocked:** the advertising revenue numbers wait for the ad providers' approval (Phase 5); the final
> per-region consent rule waits for the legal review; the live Google Analytics check waits for an id, if the
> owner wants one.

---

## 1. The working rule

Follow these steps for every piece of work, small or large. Do not skip a step.

| # | Step | What it means |
|---|------|---------------|
| 1 | **Read** | Read this file, then the docs for the area you will touch (section 3), then the plan for the phase. |
| 2 | **Plan** | Find the step in the plan that covers your work. If there is none, add it to the plan **before** coding. A plan step always says how it will be tested. |
| 3 | **Code** | Write the code the way [conventions.md](./conventions.md) and the area conventions say. |
| 4 | **Test** | Write and run the tests the plan step lists. A step is not done until its tests pass. |
| 5 | **Update kyp** | In the same commit: tick the plan step, update the plan status, and update every doc your change made out of date. If you made an important technical choice, add a decision record. |

Short version: **read → plan → code → test → update kyp.**

### What "update kyp" means in practice

| You changed… | Update… |
|---|---|
| Any planned work | The plan file: tick the step, set the status, add a line to its change log |
| An API route, request or response | [api-design.md](./api-design.md) rules if a rule changed, and [backend/api-design.md](./backend/api-design.md) |
| A database table or column | [backend/database-design.md](./backend/database-design.md) |
| A folder, package or app | [folder-structure.md](./folder-structure.md) and the area `folder-structure.md` |
| A colour, spacing value, component or screen | [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md) or [adminpanel/ui-ux.md](./adminpanel/ui-ux.md) |
| A setup command, env variable or service | [getting-started.md](./getting-started.md) and `.env.example` |
| Anything about security | [security.md](./security.md) and the area `security.md` |
| A tool, library or version | [tech-stack.md](./tech-stack.md), plus a decision record if it replaces something |
| An important technical choice | A new file in the right `decisions/` folder |
| What is built, tested or blocked | The "Current state" line at the top of this file and the roadmap in [plans/README.md](./plans/README.md) |

If the code and a `kyp` file disagree, that is a bug. Fix whichever one is wrong in the same change.

---

## 2. How kyp is organised

```text
kyp/
├── README.md                  ← you are here
├── project-understanding.md   What Zappyo is and everything it must do
├── tech-stack.md              The tools we use and why (source of truth for technology)
├── architecture.md            How the parts fit together
├── folder-structure.md        Where every kind of file lives
├── conventions.md             How we write code so any person can read it
├── api-design.md              Rules every API endpoint follows
├── security.md                Threats and the protections we build
├── testing.md                 What we test, with which tool, and when
├── getting-started.md         How to run the project on your machine
├── deployment.md              How it runs in production
├── runbooks.md                Step-by-step instructions for production: deploy, restore, incidents
├── owner-launch-steps.md      What the owner does by hand before launch: keys, settings, checks
├── glossary.md                Words we use and what they mean
├── decisions/                 Project-wide technical decisions (one file each)
├── plans/                     Phase plans: step-by-step work with tests and status
├── reference/                 The owner's original inputs, kept unchanged
├── frontend/                  kyp for the public website   (apps/web + UI, player, SDK packages)
├── backend/                   kyp for the API and worker   (apps/api, apps/worker, database, storage)
└── adminpanel/                kyp for the admin panel      (apps/admin)
```

Each of `frontend/`, `backend/` and `adminpanel/` has the same shape as the root:

```text
<area>/
├── README.md        Start here for that area
├── *.md             Area docs (folder structure, conventions, security, …)
├── decisions/       Decisions that only affect that area
└── plans/           That area's detailed steps for each phase
```

**Root or area?** If something affects more than one area, it lives at the root. If it affects only one
area, it lives in that area's folder. Area docs may add detail to root docs but must never contradict them.

---

## 3. What to read for each kind of work

| If you are working on… | Read, in this order |
|---|---|
| Anything at all | This file → [project-understanding.md](./project-understanding.md) → [conventions.md](./conventions.md) |
| The public website | [frontend/README.md](./frontend/README.md) and the docs it lists |
| The API, worker, database or storage | [backend/README.md](./backend/README.md) and the docs it lists |
| The admin panel | [adminpanel/README.md](./adminpanel/README.md) and the docs it lists |
| Docker, Nginx, CI or servers | [deployment.md](./deployment.md) → [getting-started.md](./getting-started.md) |
| Something is wrong in production | [runbooks.md](./runbooks.md) |
| A new phase | [plans/README.md](./plans/README.md) → the phase plan → the three area plans for that phase |
| A choice between two approaches | [decisions/README.md](./decisions/README.md) — check it was not decided already |

---

## 4. Order of authority

When two sources disagree, the higher one wins:

1. What the owner says now.
2. Decision records in `decisions/` (newest accepted record wins).
3. [tech-stack.md](./tech-stack.md) — the owner's tech stack sheet.
4. The other `kyp` docs.
5. [reference/original-spec.md](./reference/original-spec.md) — the original requirements.

The tech stack sheet beats the original spec wherever they differ. See
[decisions/0001-tech-stack-sheet-is-source-of-truth.md](./decisions/0001-tech-stack-sheet-is-source-of-truth.md).

---

## 5. What the code must always be

These are the owner's standing requirements. Every plan, review and commit is checked against them.

- **Scalable** — more games and more players must not need a rewrite.
- **Easy to manage** — one clear place for each thing; small modules with one job.
- **Reliable** — errors are handled, never hidden; every feature has tests.
- **Optimised** — fast pages, lazy game loading, no wasted queries.
- **Consistent** — the same problem is solved the same way everywhere.
- **Readable by any person** — plain names, short functions, comments that explain *why*.

How to meet them is written in [conventions.md](./conventions.md).

---

## 6. Honesty rules for status

- **Implemented** means the code exists.
- **Tested** means automated tests exist and pass.
- **Blocked** means it waits on something outside the code (an ad account, a domain, a real game build).
- Never write "done" for something that is not tested. Never mark game-engine support as verified without
  running a real build of that engine.

---

## 7. Open questions for the owner

Things that still need the owner. Remove a line when it is answered and record the answer in the right doc.
The numbers stay fixed so that plans can refer to them; gaps are questions already answered.

| # | Still open | Needed by |
|---|----------|-----------|
| 5 | **Gmail credentials.** Gmail is the chosen SMTP server (confirmed 2026-12-19, [decision 0038](./decisions/0038-owner-launch-answers.md) point 9). The owner puts the Gmail address and an app password in the server's environment file themselves — never typed into chat or committed; the steps are in [owner-launch-steps.md](./owner-launch-steps.md). | Launch, for real sending. Development uses a local mail catcher |
| 6 | **Ad accounts.** No AdSense or H5 Games Ads account yet. Zappyo launches without ads and the owner applies after launch (2026-12-19, decision 0038 point 17); the consent tool is Cookiebot (point 7). | After launch, for real ads. The ad system is built and tested without them |
| 7 | **Hosting.** The owner chooses the server later, preferring free or cheap services (2026-12-19, decision 0038 point 1). Everything is written for a plain Ubuntu server; staging runs as a second Compose project on the same server ([decision 0031](./decisions/0031-phase-8-production-rules.md)). | Phase 8 |
| 9 | **Optional: vector (SVG) logo files**, the icon with a transparent background, and the logo font's name. The WebP files received work; SVG stays sharp at every size. Not blocking. | Phase 3, nice to have |

## 8. Answers the owner has given

A record of what was decided and where it is written down.

| Date | Answer | Recorded in |
|---|---|---|
| 2026-12-04 | The project is named **Zappyo**. | Everywhere |
| 2026-12-04 | Follow the tech stack sheet wherever it differs from the spec. | [decisions/0001](./decisions/0001-tech-stack-sheet-is-source-of-truth.md) |
| 2026-12-04 | Work on the `main` branch. | — |
| 2026-12-04 | Storage rules: Garage, environment variables, keys only in the database, URLs built at read time, easy to move. | [backend/storage.md](./backend/storage.md) |
| 2026-12-04 | The main domain is `zappyo.games`. | [architecture.md](./architecture.md), [deployment.md](./deployment.md) |
| 2026-12-04 | The brand name is Zappyo; the owner will supply the logo. | [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md) |
| 2026-12-04 | Candidate sites for external iframe games. | [backend/game-pipeline.md](./backend/game-pipeline.md) section 12 |
| 2026-12-04 | Email is sent through Gmail. | [tech-stack.md](./tech-stack.md) |
| 2026-12-04 | The reverse proxy is Nginx. | [decisions/0014](./decisions/0014-nginx-as-the-reverse-proxy.md) |
| 2026-12-04 | Rich text cleaning: the team chooses — sanitize-html. | [decisions/0015](./decisions/0015-sanitize-html-for-rich-text.md) |
| 2026-12-04 | The policy pages: the team decides and writes them. | [security.md](./security.md), Phase 4 plan |
| 2026-12-04 | **All proposed decisions are accepted** (16 records, including TanStack Query). | The four `decisions/` folders |
| 2026-12-04 | Game builds, ad accounts and hosting come later. | The open questions above |
| 2026-12-04 | Do not start development yet. | The "Current state" line at the top |
| 2026-12-04 | Drop "Online Games.io" from the external game sites. | [backend/game-pipeline.md](./backend/game-pipeline.md) section 12 |
| 2026-12-04 | Gmail address and app password will be supplied later, as environment variables. | Open question 5 above |
| 2026-12-05 | Do not use the tech stack sheet's example name as the game domain. The game domain stays open and is written as `<GAME_DOMAIN>`. | Replaced by the next row, [architecture.md](./architecture.md) section 2, [decisions/0005](./decisions/0005-game-isolation-subdomain-per-game.md) |
| 2026-12-05 | Games use a subdomain of the main domain, not a second domain. The team chose `play.zappyo.games` (one host per game) and the protections this needs. The risks it brings are listed in the decision for the owner to confirm. | [decisions/0016](./decisions/0016-game-hosts-under-play-zappyo-games.md), [architecture.md](./architecture.md) section 2 |
| 2026-12-05 | The logo is supplied: the full logo and the icon (replaced the same day, see below). | [reference/brand/](./reference/brand/README.md), [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md) |
| 2026-12-05 | Permission to embed is confirmed for all five external game sites (the owner checked). | [backend/game-pipeline.md](./backend/game-pipeline.md) section 12 |
| 2026-12-05 | Legal review: the owner asked the team to decide. Decided: a professional review of the pages with legal weight before launch. | [security.md](./security.md) section 6 |
| 2026-12-05 | Game builds, the Gmail details and hosting will come later; ad accounts will be set up later. | Open questions 3, 5, 6 and 7 above |
| 2026-12-05 | The owner replaced the logo with a second version (white "Zappyo" with purple and yellow-to-orange outlines), and the theme colours follow it: **purple, yellow, orange**. | [reference/brand/](./reference/brand/README.md), [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md), [frontend/decisions/FE-0008](./frontend/decisions/FE-0008-brand-colours-from-the-logo.md) |
| 2026-12-05 | Start Phase 1 development. | The "Current state" line at the top, [plans/phase-1-foundation.md](./plans/phase-1-foundation.md) |
| 2026-12-14 | Use open-source sample builds for the engines the owner has no build for, and run the external game test in CI. | [plans/phase-2-game-management.md](./plans/phase-2-game-management.md) blocked items, [decisions/0022](./decisions/0022-third-party-game-test-runs-only-in-ci.md), [decisions/0023](./decisions/0023-open-source-engine-samples-as-test-builds.md) |
| 2026-12-15 | Use an open-source Unity sample for the Unity tests. | [decisions/0023](./decisions/0023-open-source-engine-samples-as-test-builds.md), [plans/phase-2-game-management.md](./plans/phase-2-game-management.md) |
| 2026-12-15 | Make re-packed Gzip and uncompressed Unity variants from the sample. | [decisions/0023](./decisions/0023-open-source-engine-samples-as-test-builds.md) |
| 2026-12-15 | Start Phase 3 development. | The "Current state" line at the top, [plans/phase-3-public-experience.md](./plans/phase-3-public-experience.md) |
| 2026-12-16 | Start Phase 4 development. | The "Current state" line at the top, [plans/phase-4-seo-cms.md](./plans/phase-4-seo-cms.md) |
| 2026-12-19 | Launch answers: hosting and budget later; domain most probably `zappyo.games`; Cloudflare free plan; no backups; no uptime service; load target 500 players, 50,000 visits a day, 1,000 requests at once; Cookiebot; F4 accepted (audit log enough); Gmail SMTP; Turnstile; Sentry in production only; branch rule, deploy settings, keys and validators done by the owner from written steps; launch with the open-source engine samples; second person's checks after launch; legal pages researched and written; launch without ads; Public Suffix List after the domain; review the Dependabot pull requests; delete leftover test data. | [decisions/0038](./decisions/0038-owner-launch-answers.md), [owner-launch-steps.md](./owner-launch-steps.md), [deployment.md](./deployment.md) |
| 2026-12-19 | No second domain and no paid certificate: every host one label under `zappyo.games` on Cloudflare's free Universal certificate, with the admin panel on `admin.zappyo.games`, staging on `staging.zappyo.games`, and each game on a host named by its ID (first the slug was chosen, then the ID): `{gameKey}.zappyo.games`. No nested names. Verify HTTPS, wildcard routing and isolation before deployment. | [decisions/0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md), [architecture.md](./architecture.md) section 2, [deployment.md](./deployment.md) sections 2, 4 and 5, [security.md](./security.md) section 9.7, [infrastructure/cloudflare/README.md](../infrastructure/cloudflare/README.md) |
| 2026-12-27 | The website's header: the heart is only a heart, with no number; the search box comes right after the logo and starts where the sidebar ends. | [frontend/decisions/FE-0037](./frontend/decisions/FE-0037-header-search-beside-the-logo-and-a-plain-heart.md), [frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md) section 7.1 |
| 2026-12-27 | The admin panel: a collapsed sidebar that looks right, dropdowns and checkboxes in our theme in the whole panel, an account button that matches the theme button, and row menu buttons in line with the table. | [adminpanel/ui-ux.md](./adminpanel/ui-ux.md) sections 2, 4 and 5, [frontend/decisions/FE-0038](./frontend/decisions/FE-0038-themed-select-checkbox-and-radio.md) |
