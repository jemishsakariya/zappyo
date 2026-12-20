# Project Understanding — Zappyo

Everything Zappyo is and must do, in one place. This is a faithful digest of the owner's original spec
([reference/original-spec.md](./reference/original-spec.md)), adjusted by the owner's tech stack sheet
([tech-stack.md](./tech-stack.md)). If you need the exact original wording, read the spec.

## 1. What Zappyo is

Zappyo is a website where people discover and play browser games instantly — no download, no install, no
sign-up needed. It is in the same space as Poki and CrazyGames, with its own name, look and code.

It is a **long-term commercial product**, not a demo:

- real backend, real database, real game hosting;
- an admin panel that runs the whole platform without code changes;
- production deployment, security and SEO from the first day.

**The one sentence that defines success:**

> A non-technical administrator can upload a browser-ready game ZIP, fill in its information, assign
> categories, preview it, publish it, manage its ads and SEO, and see it live on the website — without
> anyone touching the source code.

## 2. Goals

| # | Goal |
|---|---|
| 1 | Visitors find and play browser games without downloading anything. |
| 2 | Earn revenue through Google AdSense, Google H5 Games Ads and other ad providers. |
| 3 | Support many game engines and several ways to integrate a game. |
| 4 | Admins upload, configure, publish, update and remove games without code changes. |
| 5 | Rank well in search through technical SEO and good content. |
| 6 | Independent developers can submit games for review and publication. |
| 7 | One admin panel manages the whole platform dynamically. |

## 3. The people who use it

| Who | What they do | Where |
|---|---|---|
| **Visitor** | Browses, searches, plays, favourites, rates, reports a game. No account needed. | Public website |
| **Registered player** (optional) | Same as a visitor, plus favourites, history and preferences synced across devices. | Public website |
| **Developer** | Submits a game for review through a public form. Gets emails about the result. | `/submit-game` |
| **Admin** | Manages games, content, ads, SEO, submissions and settings, according to their role. | Admin panel |

Admin roles: Super Admin, Administrator, Game Manager, Content Manager, SEO Manager, Advertising Manager,
Submission Reviewer, Analytics Viewer. Roles are bundles of fine-grained permissions.

## 4. The parts of the system

| Part | What it is | Docs |
|---|---|---|
| Public website | Server-rendered Next.js site visitors use | [frontend/](./frontend/README.md) |
| Admin panel | Separate Next.js app on its own subdomain | [adminpanel/](./adminpanel/README.md) |
| API | Fastify backend, a modular monolith | [backend/](./backend/README.md) |
| Worker | Background jobs: game processing, scanning, images, email, analytics | [backend/jobs-and-worker.md](./backend/jobs-and-worker.md) |
| Database | PostgreSQL through Prisma | [backend/database-design.md](./backend/database-design.md) |
| Cache and queues | Redis (or Valkey) with BullMQ | [backend/caching.md](./backend/caching.md) |
| File storage | Garage (S3-compatible), self-hosted | [backend/storage.md](./backend/storage.md) |
| Game hosting | One host per game, `{gameKey}.zappyo.games`, behind Cloudflare on its free certificate ([decision 0039](./decisions/0039-game-hosts-one-label-under-zappyo-games.md)) | [architecture.md](./architecture.md) |

How they connect is in [architecture.md](./architecture.md).

## 5. Feature areas

Each area below lists what must exist. The phase that builds it is in [plans/README.md](./plans/README.md).

### 5.1 Universal game integration — the most important module

Any browser-compatible static game build with a valid entry point must work, without changing platform code.

**Supported game types:** Unity WebGL / WebAssembly, HTML5, HTML5 Canvas, Phaser, plain JavaScript,
Construct, Godot web exports, PlayCanvas, Three.js, external iframe games, and custom browser games
(extensible). Most exported HTML5 games run through one common hosted adapter; an engine does not get its
own player unless it truly needs one.

**Four ways to add a game:**

| Method | What the admin does |
|---|---|
| A — ZIP upload | Uploads one ZIP of a complete exported game. |
| B — Folder upload | Drags in a whole game folder. Structure and relative paths are kept. |
| C — External URL | Enters a trusted HTTPS URL. The game runs in an iframe and is not hosted by us. We check HTTPS, embedding permission, allowed domains and availability. We never try to get around a site's iframe restrictions. |
| D — Custom configuration | Sets advanced options: custom entry point, runtime parameters, aspect ratio, fullscreen permission, browser capabilities, extra security headers, SDK integration, external network allowlist. |

We accept **compiled, browser-ready builds only**. Raw Unity projects or uncompiled source must be exported
first, outside the platform.

**The processing pipeline** (asynchronous, never inside a web request):

```text
Upload → upload session → private quarantine storage → queue job → security scan
→ validate and extract → detect entry point → detect engine → configure runtime
→ store versioned build → isolated preview → admin review → publish → serve through CDN
```

Upload requirements: drag and drop, progress, resumable multipart uploads straight to storage with signed
URLs, configurable size / extracted-size / file-count limits, archive validation, directory-traversal
prevention, ZIP-bomb protection, symlink and unsafe-file rejection, malware scan and suspicious-script
detection, quarantine, checksums, automatic retry, progress and error logs, failed-upload recovery,
temporary-file cleanup, cancellation where possible.

**Every uploaded game is untrusted executable content, even after a clean scan. We never run uploaded code
on our servers.**

Engine detection is advisory (file extensions, folder structure, loader scripts, manifests, known build
signatures) and can be overridden by hand. Uploaded files are not modified unless necessary.

**Unity WebGL** must really work: `.wasm`, `.data`, `.js`, `.framework.js`, `.loader.js`, `.unityweb`, `.br`,
`.gz`, StreamingAssets, compressed and uncompressed builds, WebAssembly streaming, correct MIME types and
`Content-Encoding`, no double compression, correct relative paths, memory needs, and optional multithreading
with cross-origin isolation as a per-game runtime setting (never switched on globally).

**Build versioning:** every game has independent, immutable build versions. Admins upload a new version,
preview it privately, publish it, roll back, see history, remove inactive versions, and see size and
status. Uploading a new version never interrupts the live one. Switching the active build is atomic.

Details: [backend/game-pipeline.md](./backend/game-pipeline.md).

### 5.2 Universal game player and SDK

One reusable game player handles every integration type through a shared adapter interface (hosted HTML5,
Unity WebGL, external iframe, custom) and an adapter registry, so new game types need no change to core
logic.

The player provides: responsive container, loading screen with real progress when the game reports it, play
button, fullscreen and exit, restart, loading timeout, error message and retry, orientation detection,
landscape and portrait support, keyboard and touch support, desktop-only restrictions, instructions, browser
and WebGL checks, related games, reporting, favourites and recently played.

**A game loads only when the visitor asks for it** — never while browsing the homepage or a list.

**Optional Game SDK** (a small JavaScript/TypeScript library): `initialize`, `gameReady`, `gameStarted`,
`gamePaused`, `gameResumed`, `gameOver`, `requestAd('interstitial' | 'rewarded')`, `saveProgress`,
`loadProgress`. Documented with examples for Unity WebGL, Phaser, vanilla JavaScript, HTML5 Canvas and
external iframe games. Games without the SDK stay fully playable; in-game ads, reward callbacks, lifecycle
analytics and cloud saves are capabilities switched on only for games that support them.

Host and game talk only through `postMessage`, with checks on origin, source, message schema, session id
and game permissions. Login tokens and sensitive data are never given to a game.

Details: [frontend/game-player.md](./frontend/game-player.md).

### 5.3 Public website

Modern, fast, responsive, with its own visual identity. The look and behaviour are defined by the owner's
prototype: [frontend/prototype-reference.md](./frontend/prototype-reference.md) and
[frontend/ui-ux-design-system.md](./frontend/ui-ux-design-system.md).

- **Homepage:** navigation, collapsible category sidebar, search, featured games, trending, most played, new
  games, popular categories, recommended, recently played, favourites, promotional banners, SEO intro text,
  ad placements, footer. Admins control which sections show, their titles, their order and their games.
- **Listing pages:** all games, new, popular, trending, by category, by tag, search results, curated
  collections. Game cards with thumbnail, title, optional badge, optional hover preview, lazy loading.
  Pagination that search engines can follow, even if infinite scroll is offered on top.
- **Game page** (`/games/{slug}`): title, player, thumbnail, short and long description, how to play,
  controls, features, screenshots, developer info, release and update dates, supported devices, category
  and tags, related and popular games, favourite, like/dislike or rating, share, report, game FAQ, ad
  placements, breadcrumbs, original SEO text. Ads must never interfere with play or invite accidental clicks.
- **Player accounts (optional):** playing never needs an account. Accounts add synced favourites, history,
  progress where supported, and preferences. Anonymous favourites and history use local storage.

### 5.4 Categories and tags

Fully dynamic — **nothing is hardcoded.** Admins create, edit, delete, reorder and nest categories; assign
several categories and one primary category to a game; assign tags; upload icons and banners; set
visibility, SEO metadata, descriptions and FAQs; feature categories; and safely merge duplicates.

Routes: `/category/{slug}`, `/tag/{slug}`. Only category and tag pages with real content are indexed.

### 5.5 Admin panel

A separate, secure, responsive app. The admin manages the whole platform without code changes.

- **Dashboard:** total, published, draft, hidden and archived games; pending submissions; categories; game
  launches; active users; popular games; recent activity; processing jobs; failed uploads; storage usage; ad
  performance and revenue where provider data exists. Date filters and charts.
- **Game management table:** searchable, filterable, paginated; icon, title, type, categories, developer,
  active build, processing status, publication status, plays, dates, quick actions; bulk actions and
  drag-and-drop ordering.
- **Game editor**, with these groups of fields:
  - *Basic:* title, slug, short and long description, developer name and website, publisher, release date,
    language, categories, tags, age classification, licensing.
  - *Media:* icon, thumbnail, featured image, banner, screenshots, preview GIF or video.
  - *Game configuration:* type, integration method, ZIP/folder, external URL, entry point, aspect ratio,
    devices, orientation, fullscreen, browser permissions, runtime configuration, SDK capabilities, loading
    timeout.
  - *Content:* how to play, controls, features, tips, FAQs, extra rich text.
  - *SEO:* meta title and description, canonical URL, Open Graph fields, sharing image, index/noindex,
    structured-data settings, preview.
  - *Publication:* draft, in review, scheduled, published, hidden, archived.
  - *Also:* visibility, featured toggle, homepage placement, manual sort order, per-game ads on/off, preview,
    version management, duplicate, soft delete and restore.
- **Publish rule:** a game can be published only when its required metadata, its licensing confirmation and
  a validated active build are all complete.

Details: [adminpanel/screens.md](./adminpanel/screens.md).

### 5.6 Advertising and monetization

A core business module — a central, provider-independent ad system, not ad code scattered through pages.

- **Providers** (through provider adapters): AdSense display ads, AdSense H5 Games Ads, Google Ad Manager,
  other approved networks, direct sponsorship banners, internal promotions.
- **Ad types:** banner, sidebar, in-feed, responsive, interstitial, pre-game, mid-game at natural breaks,
  rewarded. Interstitial and rewarded formats are never faked with ordinary display units; in-game ads use an
  approved provider integration and real game lifecycle events.
- **Placements:** named slots on the homepage, the game grid, category pages, game pages, around the
  player, blog pages, the sidebar, between sections, and mobile-only spots.
- **Admin controls:** enable or disable providers; publisher and ad-unit ids; create, toggle and target
  placements by device and page; per-game ads on/off; interstitial frequency limits; internal banners;
  campaign dates; test mode; connection status; performance data; consent requirements; an emergency
  "all ads off" switch.
- **Safety:** no free-form third-party JavaScript through CMS fields — only reviewed provider adapters with
  validated settings. Provider credentials stay on the server, encrypted where appropriate.
- **Reporting** (only where an authorised provider API supplies it): impressions, requests, fill rate, clicks,
  CTR, CPM, RPM, estimated earnings, revenue by date, placement, game, device and country. Platform analytics
  and provider revenue are shown as clearly different things. **We never invent revenue numbers.**
- **Compliance:** follow each provider's policies; consent management with a provider-required CMP;
  `ads.txt` management; no misleading placement or accidental-click layouts; never generate or encourage
  clicks; ads never overlap game controls; respect child-directed-content limits; a blocked or missing ad
  never stops gameplay; rewarded callbacks only from approved integrations.
- **Provider approval is an outside dependency.** Per the tech stack sheet, revenue reports are built after
  AdSense and H5 Games Ads approve the site.

Details: [frontend/ads-and-consent.md](./frontend/ads-and-consent.md).

### 5.7 Developer submission portal

A public page, `/submit-game`, that explains why to publish on Zappyo, supported technologies, submission
and technical requirements, the review process, intellectual-property rules, monetization opportunities,
contact details and FAQs.

**The form collects:** developer or studio name, contact name, email, website, game title, description,
type, proposed categories, ZIP upload, external or demo URL, icon, screenshots, devices, controls,
licensing, notes, existing ad or third-party SDK details, confirmation of distribution rights, and agreement
to the submission terms. It has rate limiting, bot protection, email verification, validation and secure
uploads. Submitted files stay private and quarantined until reviewed.

**Workflow:**

```text
Submission → email verification → security validation → pending review → admin technical review
→ request changes / approve / reject → create draft game → final review → publish
```

Admins can view submissions and developer info, read scan results, preview in isolation, add internal notes,
request changes, approve, reject with a reason, email the developer, convert an approved submission into a
draft game, and see history. **Approval never publishes automatically.** The design leaves room for a
developer dashboard and revenue sharing later.

### 5.8 Content management (CMS)

- **Pages:** About, Contact, Privacy Policy, Terms, Cookie Policy, Disclaimer, FAQ, Developer Terms,
  Submission Guidelines, Copyright and Takedown, Advertising Policy, Community Guidelines, Content Reporting
  Policy, and any custom page. Create, edit, delete, slugs, rich text with headings, images, links and
  tables, SEO metadata, drafts, preview, publish and unpublish, scheduling, revision history and restore,
  header and footer visibility. All rich text is sanitised before it is shown. We ship starter policy
  templates clearly marked as **needing legal review**.
- **Blog:** `/blog`, `/blog/{slug}`, `/blog/category/{slug}`. Posts with rich text, featured image, author,
  categories and tags, SEO metadata, draft and publish flow, scheduling, related articles, reading time,
  table of contents, preview, revisions, internal links to games and categories, automatic sitemap entry.
- **FAQs:** global, per game, per category, for developers; groups, ordering, visibility.
- **Navigation:** header menus, sidebar menus, footer sections, internal and external links, social links,
  ordering, visibility — all editable, not hardcoded.

### 5.9 Contact and game reports

- **Contact form:** name, email, subject, message, configurable inquiry type.
- **Game reports:** not loading, broken controls, inappropriate content, copyright, misleading content, ad
  concerns, other.
- Admins manage both with status, internal notes, priority and resolution history. Email notifications,
  spam protection and rate limits apply.

### 5.10 SEO

SEO is built into the architecture from the start. The public site is **never** a client-only single-page
app: descriptions, categories, navigation and blog content are in the server-rendered HTML, independent of
the game iframe.

- **Technical:** server rendering, static generation and incremental regeneration; unique titles and
  descriptions; canonical URLs; Open Graph and social metadata; clean URLs; XML sitemap with a sitemap index;
  dynamic `robots.txt`; indexing rules; correct status codes; 301 redirects for changed slugs; custom 404;
  breadcrumbs; semantic HTML; internal links; alt text; pagination; duplicate-content prevention; Search
  Console verification; ready for multiple languages.
- **Structured data (JSON-LD):** Organization, WebSite, BreadcrumbList, VideoGame, SoftwareApplication where
  it fits, BlogPosting, Article, FAQPage. Only truthful, visible, applicable data. **No fake ratings or
  reviews.**
- **Admin SEO settings:** title templates, default descriptions and images, canonical domain, sitemap
  settings, redirects, robots, indexing controls, Search Console verification, analytics integration,
  per-page overrides, missing-metadata report, broken internal links.
- **Indexing rules:** published games are indexable by default; drafts, private and hidden games are never
  exposed; admin pages are never indexed; game build files must not compete with game pages in search;
  search results and thin filter pages are excluded; the sitemap updates after publish, unpublish, delete
  and slug change.
- **Content quality:** real descriptions, original instructions, useful category text and helpful articles.
  No thousands of thin or keyword-stuffed pages. We promise discoverability, not rankings.

URL structure:

```text
/                       /games                    /games/{slug}
/category/{slug}        /tag/{slug}               /collection/{slug}
/new-games              /popular-games            /trending-games
/blog                   /blog/{slug}              /blog/category/{slug}
/submit-game            /faq                      /about-us  /contact-us  /privacy-policy  /terms-and-conditions
```

Details: [frontend/seo.md](./frontend/seo.md).

### 5.11 Analytics and reporting

First-party, privacy-conscious analytics. Tracked: page views, player loads, launch attempts, successful and
failed loads, load duration, play clicks, sessions and their length where measurable, completion where the
SDK reports it, favourites, ratings, search queries, popular categories, devices, traffic sources, error
rates.

Iframe load, launch attempt and real gameplay are three **different** events and are reported separately.
Events are processed in the background and aggregated — no heavy synchronous writes. Reports filter by date,
game, category, device, country (where permitted), traffic source and game type. Google Analytics is an
optional integration behind consent. Popularity and trending use configurable time windows, real user
activity and basic bot filtering.

Details: [backend/analytics.md](./backend/analytics.md).

### 5.12 Global settings

One settings module, validated and stored in the database: site name, logo, favicon, contact details, social
accounts, default theme, homepage configuration, default SEO, email configuration, advertising
configuration, upload size limits, allowed game types, submissions on/off, registration on/off, maintenance
mode, storage retention, analytics settings, consent configuration, default player behaviour, feature flags.
Secrets are never returned by public settings endpoints.

## 6. Qualities the system must have

| Quality | What it means here |
|---|---|
| **Security** | Uploaded games are treated as hostile. Separate game origins, sandboxed iframes, strict headers, hardened uploads, RBAC, audit logs. See [security.md](./security.md). |
| **Performance** | Core Web Vitals at the 75th percentile: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. Page speed is measured separately from game download time. |
| **Scalability** | A modular monolith whose game processing, analytics, ads and search modules can be split out later. Game files never pass through the application server. |
| **Reliability** | Idempotent jobs, retries with backoff, dead-letter handling, graceful shutdown, health checks, backups, rollback. |
| **Maintainability** | Feature-based modules, strict TypeScript, shared contracts, consistent patterns, readable code. See [conventions.md](./conventions.md). |
| **No hardcoded business data** | Categories, navigation, placements, limits and flags are data, managed by admins. |
| **Accessibility** | Keyboard use, touch-friendly targets, readable type, reduced motion, clear labels for ads. |
| **Honesty** | Implemented, tested and externally blocked features are always reported separately. |

## 7. Edge cases the system must handle

Invalid ZIPs; missing entry points; nested ZIP folders; unsupported builds; malicious files; failed malware
scans; interrupted uploads; very large Unity builds; wrong WASM MIME types; wrong compression headers; asset
loading failures; external iframe restrictions; devices without WebGL; loading timeouts; wrong orientation
on mobile; failed version deployment; two admins publishing at once; duplicate slugs; deleting a category
that still has games; broken external URLs; ad provider outages; ad blockers; missing consent; storage
failures; database failures; cache invalidation failures; duplicate submissions; attempts to open draft
content without permission.

Errors are handled in one central, consistent way. Public users never see stack traces, secrets or internal
details.

## 8. Testing expectations

Unit, integration and end-to-end tests are part of every phase — see [testing.md](./testing.md). The spec
lists 23 end-to-end scenarios that must pass, including uploading a **real** Unity WebGL build. Engine
support is never marked verified without a real representative build.

## 9. How it is built

In 8 phases, each independently testable ([plans/README.md](./plans/README.md)):

1. Foundation
2. Universal Game Management
3. Public Gaming Experience
4. SEO and CMS
5. Advertising and Monetization
6. Developer Submission System
7. Analytics and Administration
8. Production Hardening

## 10. Where the spec's "before implementation" deliverables live

The spec (§27) asks for 14 design documents before coding. They are these `kyp` files:

| # | Deliverable | File |
|---|---|---|
| 1 | Functional and non-functional requirements | This file |
| 2 | Architecture design | [architecture.md](./architecture.md) |
| 3 | Architectural decisions and trade-offs | [decisions/](./decisions/README.md) and the three area `decisions/` folders |
| 4 | Complete directory structure | [folder-structure.md](./folder-structure.md) and the area `folder-structure.md` files |
| 5 | Database ER diagram | [backend/database-design.md](./backend/database-design.md) |
| 6 | Database schema | [backend/database-design.md](./backend/database-design.md) |
| 7 | API endpoint documentation | [api-design.md](./api-design.md) and [backend/api-design.md](./backend/api-design.md) |
| 8 | Game upload and deployment architecture | [backend/game-pipeline.md](./backend/game-pipeline.md) |
| 9 | Universal game adapter design | [frontend/game-player.md](./frontend/game-player.md) |
| 10 | Advertising provider architecture | [frontend/ads-and-consent.md](./frontend/ads-and-consent.md) and [architecture.md](./architecture.md) |
| 11 | Security threat model | [security.md](./security.md) |
| 12 | SEO implementation strategy | [frontend/seo.md](./frontend/seo.md) |
| 13 | Infrastructure and deployment plan | [deployment.md](./deployment.md) |
| 14 | Phase-wise implementation plan | [plans/](./plans/README.md) |

## 11. What depends on things outside the code

These cannot be finished by writing code alone. They are tracked as open questions in
[README.md](./README.md#7-open-questions-for-the-owner) and as `Blocked` steps in the plans.

| Dependency | Needed for |
|---|---|
| Google AdSense approval | Showing real display ads |
| Google H5 Games Ads approval | In-game interstitial and rewarded ads |
| A Google-certified consent tool | Ads for EU and UK visitors |
| Real game builds (Unity WebGL, Phaser, HTML5 Canvas, Godot, Construct) | Proving engine support |
| An authorised external game URL | Proving the iframe integration |
| Domains, Cloudflare account, a server | Going live |
| An SMTP server | Sending email |
| Legal review of the policy pages | Publishing Privacy Policy, Terms and the rest |
