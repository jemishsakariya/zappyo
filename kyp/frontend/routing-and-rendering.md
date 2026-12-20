# Routing and Rendering

Every public URL of Zappyo: how it is rendered, how it is cached, what data it needs, whether search engines
may index it, and which phase builds it.

> **Status:** every route in the tables below is built (checked against `apps/web/app` in P8-FE-10,
> 2026-12-17). The "Phase" column says which phase first built it. Add a row here in the same commit that
> adds a route.

## 1. Rendering modes

| Mode | Meaning | We use it for |
|---|---|---|
| **Cached data + on-demand refresh** | The page renders per request from API data kept in the Next.js data cache under its tags. The data is fetched again when its tags are refreshed or its time limit passes ([FE-0012](./decisions/FE-0012-dynamic-pages-over-a-tagged-data-cache.md)). | Almost every public page |
| **Dynamic (SSR)** | Rendered on each request. | Search results; pages that depend on the query in ways we do not want to cache |
| **Client island** | A small client component inside a server-rendered page. | Anything that depends on the visitor or the device |
| **Client page** | The shell is server-rendered; the list is filled in the browser. | Favorites, recently played |

Rules:

- No public page is a client-only single-page app. Game descriptions, categories, navigation and blog text
  are always in the server HTML.
- Pages never read cookies during rendering, so they stay cacheable. Visitor-specific parts are islands.
- How "static + on-demand refresh" is built (P1-FE-07, [FE-0012](./decisions/FE-0012-dynamic-pages-over-a-tagged-data-cache.md)):
  the root layout calls `connection()`, so pages render per request and `next build` never calls the API;
  `services/api-client.ts` stores each server-side `GET` that has a cache policy with `cache: 'force-cache'`
  and `next: { tags, revalidate }`; `/internal/revalidate` calls `revalidateTag(tag, { expire: 0 })`.
  Never `export const dynamic = 'force-dynamic'` on a page: it switches the data cache off. In the route
  tables below, "Static + refresh" means this.

## 2. Cache tags

The website caches API data with tags. After an admin action, the API queues a job and the worker calls the
website's internal revalidation endpoint with the tags to refresh ([../backend/caching.md](../backend/caching.md) lists which
action refreshes which tags). Tag names are built by `cacheTags` in `@zappyo/validation` (`packages/validation/src/web-cache/cache-tags.ts`), so the API and the website use the same functions; `apps/web/lib/cache-tags.ts` re-exports them.

| Tag | Covers |
|---|---|
| `settings` | Site name, logo, default theme, feature switches. The game page carries it too (P4-FE-14): its rating appears only above the rating minimum (settings group `player`), and a settings save refreshes `settings`, not each game's tag |
| `navigation` | Header, sidebar and footer menus |
| `home` | Homepage sections and their game lists |
| `games` | Every list of games (new, popular, trending, all, search suggestions) |
| `game:{slug}` | One game page |
| `categories` | The list of categories (sidebar, popular categories) |
| `category:{slug}` | One category page |
| `tags` | The list of tags |
| `tag:{slug}` | One tag page |
| `collections` | The list of collections |
| `collection:{slug}` | One collection page |
| `pages` | The list of CMS pages |
| `page:{slug}` | One CMS page |
| `blog` | Blog lists |
| `blog-post:{slug}` | One blog post |
| `blog-category:{slug}` | One blog category page |
| `faqs` | Global FAQ |
| `ads` | Ad providers and placements |
| `seo` | SEO defaults, robots rules, redirects, verification codes. Since P4-FE-01 the game, category, tag and collection fetchers also carry it, because their `seo` block uses the SEO settings and a settings save refreshes `seo`, not each item tag. Every page reads the SEO settings for its metadata (`getSeoSettings`). A `general` settings save refreshes it too (P4-FE-14): the site name and tagline fill the API's titles and last-resort descriptions. |

A safety time limit is also set on every cached fetch (for example 1 hour for lists, 24 hours for single
pages), so a missed refresh heals itself.

### What each admin change refreshes

Checked in P4-FE-14 against the API's rules (`apps/api/src/**/*.cache-tags.ts`; every action is listed in
[../backend/caching.md](../backend/caching.md) section 6) and the tags each service in `apps/web/services/`
passes to `cachedRead`. The API sends the tags after the commit through the worker's `revalidate-web-cache`
job (BE-0018); no admin change needs a manual cache clear or a rebuild. Browser test:
`tests/e2e/public-site/cache-refresh.spec.ts` and the files beside it.

| Content | Admin change | Tags the API refreshes | Pages that read those tags |
|---|---|---|---|
| Game | Published, hidden, archived, disabled, binned, restored or deleted; a card field edited (title, slug, short description, categories, tags, featured, devices, type, images); a build that becomes or stops being playable | `game:{slug}`, `games`, `home`, `categories`, `tags`, the game's `category:`, `tag:` and `collection:` tags before and after, `collections` when it is in one; a new slug also the old page and `seo` | `/games/{slug}`; every game list (`/games`, `/new-games`, `/popular-games`, `/trending-games`, the game page's related and popular strips, the `games` sitemap); `/`; the sidebar categories; its category, tag and collection pages |
| Game | Anything only its page shows (texts, SEO fields, runtime settings, a new live version) | `game:{slug}` | `/games/{slug}` |
| Game | Manual order; trending recomputed | `games`, `home` | Every game list, `/` |
| Category | Created, edited, reordered, merged, deleted | `categories`, `navigation`, `home`, `games`, `category:{slug}` (old and new); a new name, slug, visibility or parent also the `category:` tag of every category under it (their breadcrumb shows it, and under a hidden one they are gone) and `game:{slug}` of its public games; a moved address also `seo` | `/category/{slug}` and the categories under it, the sidebar and menus, `/`, game cards (primary category), game pages, the `categories` sitemap |
| Tag | Created, edited, merged, deleted | `tags`, `tag:{slug}` (old and new); a new name, visibility, a merge or a delete also `game:{slug}` of its public games; a moved address also `seo` | `/tag/{slug}`, the category pages' tag pills, game pages, the `tags` sitemap |
| Collection | Any change while published before or after | `collections`, `collection:{slug}` (old and new), `home`, `navigation`; a new slug also `seo` | `/collection/{slug}`, `/`, menus that link to it, the `collections` sitemap |
| CMS page | Any change while public before or after | `pages`, `page:{slug}` (old and new), `navigation`; published, unpublished, deleted, a new slug or index switch also `seo`; `developer-terms` appearing or leaving also `settings` (it opens and closes submissions, decision 0028) | `/{slug}`, menus that link to it, the `pages` sitemap |
| Blog post | Any change while public before or after | `blog`, `blog-post:{slug}` and `blog-category:{slug}` (old and new); published, unpublished, deleted, a new slug, index switch or category also `seo` | `/blog`, `/blog/{slug}` (every post page also reads `blog`: related posts, category names), `/blog/category/{slug}`, the `blog` sitemap |
| Blog category, tag, author | Edited or deleted (a category also when created) | `blog`; a category also `blog-category:{slug}`, and `seo` for a new slug or a delete | Every blog page |
| FAQ, site or developer | A group or question changed | `faqs` | `/faq` (the developer FAQs: `/submit-game`, Phase 6) |
| FAQ, game | A group or question changed | `game:{slug}` while the game is public | `/games/{slug}` |
| FAQ, category | A group or question changed | `category:{slug}` while the category is visible | `/category/{slug}` |
| Navigation | A menu or item changed | `navigation` | Every page (header, sidebar, footer, social links, `Organization.sameAs`) |
| Settings | Any group saved | `settings`; `player` also `games` and `home`; `general` and `seo` also `seo` | Every page (the layout: name, logo, theme, accent, registration, submissions open or closed for the footer and the homepage's developer blocks), `/contact-us` (the inquiry types), `/manifest.webmanifest`, game pages and lists (the rating minimum); with `seo`, every page's title and description |
| SEO settings, a fixed page's SEO values, a redirect | Saved or deleted | `seo` (the settings also `settings`) | Every page's metadata, every game, category, tag, collection, CMS page and blog post read, `robots.txt`, the sitemaps, the redirect lookup |
| One item's SEO values | Saved | That item's tag while the public sees it; a changed index switch also its list and `seo` | That item's page |
| Homepage sections | A section, its order or its games changed | `home` | `/` |
| Media file | A new alt text (P4-FE-14) | `game:{slug}` of each public game that shows it as a screenshot; `blog` and `blog-post:{slug}` of each published post that features it | Those game and post pages and the blog cards |

Not refreshed by tag, on purpose:

- **The maintenance switch and the trusted game domains:** the proxy reads `/v1/settings` itself, by time
  (at most 30 seconds for maintenance, section 8), not through the data cache.
- **Votes:** a vote refreshes nothing (BE-0022); like counts on tiles and game pages follow within the cache
  lifetimes. The rating buttons read the live answer.
- **The NEW badge** (14 days after publishing) follows within the lists' lifetime (1 hour).
- **A game's `lastmod` in the `games` sitemap after an edit only its page shows:** it follows within the
  sitemap's lifetime (1 hour), because refreshing `games` for every text edit would rebuild every list.

### The internal revalidation endpoint

- Path: `/internal/revalidate` on the website. It is **not** under `/api`, because `/api/*` is sent to the
  backend by the reverse proxy.
- Only the API may call it, over the private network, with a shared secret header. The reverse proxy blocks
  `/internal/*` from the public internet.
- `POST`, header `X-Revalidate-Secret: <REVALIDATE_SECRET>` (compared in constant time), body
  `{ "tags": ["settings", "game:car-racing"] }` (1–100 tags). The contract is `RevalidateRequestSchema` in
  `@zappyo/validation`.
- Answers `200 { "refreshed": [...] }` (each tag once), `401` for a missing or wrong secret, `400` for a bad
  body or any unknown tag (`details.unknownTags`; nothing is refreshed then). Built in
  `app/internal/revalidate/route.ts` with the logic in `lib/revalidate.ts`.

## 3. Route table

"Index" says whether search engines may index the page. Full rules: [seo.md](./seo.md).

### Catalog

| URL | Mode | Cache tags | Data needed | Index | Phase |
|---|---|---|---|---|---|
| `/` | Static + refresh. "Continue playing" is an island. | `home`, `settings` (the games come inside the homepage response, so `home` covers them; every page also carries the shell's `navigation` and `categories`) | Homepage sections with their games, featured game, featured categories, intro text | Yes | 3 |
| `/games` | Static + refresh per page and sort | `games` | Paginated published games | Yes (page 1 and following pages; sort variants canonical to the default) | 3 |
| `/games/{slug}` | Static + refresh. Player, votes and favorite are islands. | `game:{slug}`, `seo`, `settings` (24 hours); related games `game:{slug}` and `games`, popular games `games` (1 hour); `ads` from Phase 5 | Game details, playable data, related games, popular games | Yes, unless the game is set to noindex (kept for a day and refreshed by the API on every change since P3-PL-02; the Phase 2 minimal page kept it for one minute: [FE-0020](./decisions/FE-0020-minimal-game-page-cache-index-and-player-loading.md)) | 2 (minimal), 3 (full) |
| `/category/{slug}` | Static + refresh per page and sort | `category:{slug}`, `games`, `tags` | Category, its tags, paginated games (FAQs from Phase 4) | Yes, when the category is indexable | 3 |
| `/tag/{slug}` | Static + refresh per page and sort | `tag:{slug}`, `games` | Tag, paginated games; `BreadcrumbList` JSON-LD (the tag named without `#`) | Only when the tag is marked indexable | 3 |
| `/collection/{slug}` | Static + refresh per page | `collection:{slug}`, `games` | Collection, its games in order; `BreadcrumbList` JSON-LD | Yes | 3 |
| `/new-games` | Static + refresh per page | `games` | Paginated games, newest first; `BreadcrumbList` JSON-LD (all four fixed lists) | Yes | 3 |
| `/popular-games` | Static + refresh per page | `games` | Paginated games by plays | Yes | 3 |
| `/trending-games` | Static + refresh per page | `games` | Paginated games by trend score | Yes | 3 |
| `/search?q=` | Dynamic | none | Search results | **No** (`noindex, follow`) | 3 |

### Personal (never indexed)

| URL | Mode | Data needed | Index | Phase |
|---|---|---|---|---|
| `/favorites` | Client page | Favorite slugs from the device (a copy of the account's while logged in), then the game cards | No | 3 |
| `/recently-played` | Client page | Recent slugs from the device (a copy of the account's while logged in), then the game cards | No | 3 |
| `/login` | Static shell + form island | — | No | 3 |
| `/register` | Static shell + form island | — | No | 3 |
| `/account` | Static shell + client island (the session is read in the browser) | Player profile and preferences | No | 3 |
| `/verify-email` | Static shell + island | The `token` from the emailed link, sent to `POST /v1/auth/verify-email` | No | 3 |
| `/forgot-password` | Static shell + form island | — | No | 3 |
| `/reset-password` | Static shell + form island | The `token` from the emailed link | No | 3 |

All six account pages (`/login`, `/register`, `/account`, `/verify-email`, `/forgot-password`,
`/reset-password`) exist only when player registration is turned on in settings (`registrationOpen` in
`GET /v1/settings`). Otherwise they return 404 and the header has no account corner
([FE-0025](./decisions/FE-0025-player-session-in-the-browser-and-closed-registration.md)). They are never
indexed. Who is logged in is known only in the browser: `/account` sends a visitor to
`/login?next=%2Faccount`, and `next` is followed only when it is a path on this site.
The emailed links point to `/verify-email?token=…` and `/reset-password?token=…`; the "account exists" email
links to `/login` and `/forgot-password` ([BE-0020](../backend/decisions/BE-0020-player-account-rules.md)).

### Content

| URL | Mode | Cache tags | Data needed | Index | Phase |
|---|---|---|---|---|---|
| `/blog` | Static + refresh per page | `blog` | Paginated published posts; `BreadcrumbList` JSON-LD | Yes | 4 |
| `/blog/{slug}` | Static + refresh | `blog-post:{slug}`, `blog`, `seo` | Post, author, related posts, "On this page" from the API's table of contents; `BlogPosting` and `BreadcrumbList` JSON-LD. `/blog/category` and `/blog/page` are never posts (`isReservedBlogPostSlug`) | Yes, unless set to noindex | 4 |
| `/blog/category/{slug}` | Static + refresh per page | `blog-category:{slug}`, `blog` | Blog category, paginated posts; `BreadcrumbList` JSON-LD | Yes, when it has posts (`noindex` while empty) | 4 |
| `/faq` | Static + refresh | `faqs` | Global FAQ groups (`GET /v1/faqs?scope=GLOBAL`), `FAQPage` and `BreadcrumbList` JSON-LD; game and category FAQs come with the game and category answers | Yes | 4 |
| `/{slug}` (CMS pages: `/about-us`, `/privacy-policy`, `/terms-and-conditions`, …) | Static + refresh (`app/(content)/[slug]`, built in P4-FE-08) | `page:{slug}`, `seo` (24 hours) | CMS page: breadcrumb, title, last updated, text; `BreadcrumbList` JSON-LD. A reserved slug is a 404 without asking the API; a page the public cannot see goes through the redirect step (section 7) | Yes, unless set to noindex | 4 |
| `/contact-us` | Static + refresh, form island (`features/contact`, built in P6-FE-07) | `settings`, `seo` | Fixed page text (decision 0028 section 3: no CMS page is read), the inquiry types from `GET /v1/contact/config`; `BreadcrumbList` JSON-LD. The form posts `POST /v1/contact` from the browser with the bot-check token and an `Idempotency-Key` | Yes | 6 |
| `/submit-game` | Static + refresh, form island (`features/submissions`, built in P6-FE-01 to P6-FE-06) | `settings`, `page:developer-terms` (the config: open or closed, terms version, allowed game types, file limits), `page:submission-guidelines`, `faqs`, `seo` | Fixed text about the programme with the allowed game types and limits from `GET /v1/submissions/config`, the `submission-guidelines` page once published, the `DEVELOPER` FAQ groups; `BreadcrumbList` and `FAQPage` JSON-LD. Then the form, or the closed notice (`SWITCHED_OFF`, `TERMS_NOT_PUBLISHED`). The form, the uploads (straight to storage) and the resend run in the browser | Yes | 6 |
| `/submit-game/verify` | Dynamic (`features/submissions`, P6-FE-05) | none | The server never reads the token: the page takes `?token=` out of the address in the browser (`history.replaceState`) and sends it to `POST /v1/submissions/verify-email`. Shows the game in the review queue (or waiting for its files), a used or expired link with a resend, or a link that is not valid. `Referrer-Policy: no-referrer` (header and meta) | No (`noindex, nofollow`) | 6 |
| `/submit-game/status` | Dynamic (`features/submissions`, P6-FE-09) | `settings` (the file limits) | As the verify page, with `POST /v1/submissions/status`: status, dates, the team's change request or reason as plain text, files, history; while changes are requested, a fresh upload token (`POST /v1/submissions/status/upload-token`), the upload areas and "Send for review". `Referrer-Policy: no-referrer` | No (`noindex, nofollow`) | 6 |
| `/preview/pages/{pageId}?token=`, `/preview/blog/posts/{postId}?token=` | Dynamic, never cached | none | The page or post in any status from `GET /v1/preview/pages/{pageId}?token=` or `GET /v1/preview/blog/posts/{postId}?token=` (`no-store`), with a visible "Preview" banner. The admin panel opens these (`publicPaths.previewPage`, `publicPaths.previewBlogPost`; P4-AD-09, P4-AD-12). A refused or expired token shows a plain "This preview link has expired" page; an id that is not one, or a deleted page, is a 404. Both routes are built: `app/preview/pages/[pageId]` (P4-FE-08, the same `CmsPage` view as `/{slug}`) and `app/preview/blog/posts/[postId]` (P4-FE-09, the same `BlogPostView` as `/blog/{slug}`); both read through `services/content-preview.ts`. | **No** (`noindex`; `/preview/` is in `ROBOTS_ALWAYS_DISALLOWED`) | 4 |

### System

| URL | Mode | Notes | Phase |
|---|---|---|---|
| `/robots.txt` | Route handler (dynamic) reading the tagged cache (`seo`) | Built from SEO settings; `503` when the API cannot answer (P4-FE-05) | 4 |
| `/manifest.webmanifest` | Route handler (dynamic, `Cache-Control: public, max-age=3600`) | Web manifest: site name and tagline from settings, the 192 and 512 icons (P4-FE-01) | 4 |
| `/sitemap.xml` | Route handler (dynamic) reading the tagged cache (every listed type's tag and `seo`) | Sitemap index; `503` when the API cannot answer (P4-FE-04) | 4 |
| `/sitemaps/{name}.xml` | Route handler (dynamic) reading the tagged cache (the file's list tag and `seo`) | Child sitemaps: `static`, `games` (or `games-1`, `games-2`, … above 5,000 URLs), `categories`, `tags`, `collections`, `pages`, `blog`; an unlisted name is `404` | 4 |
| `/ads.txt` | Route handler (dynamic) reading the tagged cache (`ads`) | Text managed by admins; `404` while none is saved, `503` when the API cannot answer (P5-FE-12) | 5 |
| `/internal/revalidate` | Server only | See above. Blocked from the public. | 1 |
| `/internal/health` | Server only | Health check for the proxy and Docker | 1 |
| `/internal/gallery` | Dynamic | Component gallery for development and tests. 404 unless `WEB_ENABLE_GALLERY` is on. | 1 |
| `/internal/gallery/error-check` | Dynamic | Throws on purpose so tests can check the error page. 404 unless `WEB_ENABLE_GALLERY` is on. | 1 |
| `/internal/gallery/games`, `/internal/gallery/sections` | Dynamic | The game surfaces (tiles, cards, strips, skeletons) and the homepage sections with sample data, for the screenshot tests. 404 unless `WEB_ENABLE_GALLERY` is on. | 3 |
| `/internal/gallery/content` | Dynamic | A rich-text sample (repeated headings, a wide table, links, an unsafe `onclick` and `<script>`) drawn through `RichText`, for review and for the browser tests of headings, tables and links. 404 unless `WEB_ENABLE_GALLERY` is on. | 4 |

### Order of matching

Fixed routes win over the catch-all CMS route. `/{slug}` is only tried after every other route. Admins
cannot create a CMS page whose slug is a reserved word (`games`, `category`, `tag`, `collection`, `blog`,
`search`, `favorites`, `recently-played`, `login`, `register`, `account`, `forgot-password`,
`reset-password`, `verify-email`, `faq`, `submit-game`, `contact-us`, `new-games`, `popular-games`,
`trending-games`, `api`, `internal`, `sitemaps`, `admin`, `preview`). The list is `RESERVED_SLUGS` in
`@zappyo/validation` (`packages/validation/src/routes/public-paths.ts`), so the backend and the website
use the same one; `lib/routes.ts` re-exports it, and a test checks that every first-level folder of
`apps/web/app` is in it.

## 4. Query parameters

| Parameter | Used on | Values | Default |
|---|---|---|---|
| `page` | Every paginated list | Whole number from 1 | 1 |
| `sort` | Game lists | `popular`, `new`, `rated` | `popular` (`new` on `/new-games`) |
| `q` | `/search` | The search text | — |

- Parameters are parsed and validated by one function (`parseListQuery`). A bad value becomes the default; a
  page number beyond the last page returns 404.
- `?page=1` is never linked; page 1 is the plain URL. Neither is the default sort. `lib/routes.ts`
  (`routes.*`, `withListQuery`) builds every URL this way, `sort` before `page`.
- Unknown parameters are ignored and never appear in canonical URLs.

## 5. Layouts

| Layout | Applies to | Contains |
|---|---|---|
| Root layout | Everything | `<html lang>`, fonts, theme script, skip link, toasts, and `SiteShell` (`SiteHeader`, `Sidebar`, `<main>`, `SiteFooter`). It reads the brand and default theme (`settings`), the menus (`navigation`, `GET /v1/navigation`: header, sidebar, footer and social links, P4-FE-11), the sidebar categories (`categories`) and whether accounts are open, so every page also carries those tags. If the menus cannot be read, the shell draws none (and logs a warning) rather than a coded default. Since Phase 5 it also draws the Consent Mode defaults script first in `<head>`, `ConsentProvider` and `AdServicesProvider` (the page's ad registry) around the shell, and the footer's "Cookie settings" button while a consent tool is chosen; it puts the site's `Organization` and `WebSite` JSON-LD on every page. Since Phase 7 it also draws `AnalyticsRoot` (decides once per page load whether events are sent, sends a `page_view` for every page shown, loads Google Analytics only with an id and consent; FE-0031); a page that knows more than its path (the game page, a category page, the 404 page) draws a hidden `AnalyticsPageMarker` read after the navigation commits, which works because no route has a `loading.tsx`. Since P8-FE-08 it draws `BrowserErrorMonitoring` (Sentry's browser SDK, only with a DSN and consent; FE-0032). There is no separate shell layout: the `(catalog)` and `(personal)` route groups only group folders |
| Game page | `/games/{slug}` | Uses the shell. In fullscreen the player covers the shell. |

The shell is server-rendered. Its interactive parts (sidebar toggle, search box, favorites count, theme
toggle, login state) are small client islands.

## 6. Not found and errors

| Case | Result |
|---|---|
| The slug does not exist, or the item is not published | `notFound()` → the 404 page with a real `404` status. The page checks this before anything streams ([FE-0013](./decisions/FE-0013-real-404-before-streaming.md)) |
| A page number beyond the last page | `404` |
| The API is down or answers `5xx` | `app/error.tsx` inside the shell: "Something went wrong", no details, and "Try again" (Next.js `retry`, which fetches the page again). Status `500`. Cached data keeps being served while it exists; the shell itself falls back to the built-in brand and theme. |
| A JavaScript error in an island | That island's error boundary. The rest of the page stays usable. |
| An error in the root layout | `global-error.tsx`: a minimal page with its own `<html>`, styles and fonts, the dark theme, and no data |

The 404 page keeps the shell, says the page was not found in plain words, and offers a search box and a link
home, then links to the six most popular games with "See all" to `/popular-games` (P4-FE-12; the section is
left out when the games cannot be read). It is `noindex`. Outside production every page is
`noindex, nofollow`: a page that sets its own robots rule builds it with `robotsFor` (`lib/robots.ts`), so
it cannot undo that.

A draft, hidden, scheduled or archived game returns exactly the same 404 as a game that never existed.

## 7. Redirects for changed slugs

- When an admin changes a slug, the backend stores a redirect from the old path to the new one.
- When a page lookup returns "not found", the website asks the API whether a redirect exists for that path
  before showing 404 (`GET /v1/seo/redirects/resolve?path=`). If yes, it answers with a redirect to the new
  URL: `308` for a stored `301`, `307` for a stored `302` (a Server Component can only send Next.js's
  `permanentRedirect` and `redirect`; search engines treat `308` and `307` as `301` and `302`).
- Built (P4-FE-06): `redirectOrNotFound(path)` (`features/seo/lib/redirects.ts`) is called where the game,
  category, tag and collection pages find nothing; it reads `resolveRedirect` (`services/redirects.service.ts`).
  The CMS page route `/{slug}` calls it too (P4-FE-08), so an old first-level path (an admin's redirect
  from `/old-page`) works as well.
- Admin-managed redirects (any old path → new path) use the same lookup.
- Redirect lookups are cached with the `seo` tag, which a redirect change and a slug change refresh. A path
  the API refuses as a path has no redirect.
- Redirects never chain: the stored target is always the final URL, and a redirect to the path itself is
  ignored.

## 8. Maintenance mode

- Maintenance mode is a setting. When it is on, the website's proxy answers every visitor page with a
  `503` status, a `Retry-After` header and a simple branded page (built in P4-FE-13,
  [FE-0028](./decisions/FE-0028-maintenance-page-written-by-the-proxy.md)).
- The API side is built (P1-BE-21): `GET /v1/settings` returns `maintenance.isEnabled`, its message and
  `retryAfterSeconds`, and every other visitor `/v1/*` route answers `503 MAINTENANCE_MODE` with `Retry-After`.
- `proxy.ts` reads the switch from `GET /v1/settings` (`services/maintenance.service.ts`) through an
  in-memory cache of at most 30 seconds (`lib/maintenance.ts`, decision 0025 point 5), so a switch reaches
  the site within that. Until the API has answered once the site stays open, and later the last answer is
  kept while the API cannot be read: failing to read the switch never closes the site.
- While it is on, every path the proxy sees answers the page, `robots.txt` and the sitemaps included, before
  anything reads the API. `/internal/*` (health, revalidation) and the page's logo
  (`/brand/zappyo-logo.webp`) keep working; `/api/*` is the API's own `503`. The admin panel is a separate
  app and keeps working.
- The page is written by the proxy (`lib/maintenance-page.ts`): the built-in logo, the site name, the
  admin's message (or a default), the dark theme's colours, system fonts, one `<style>` with the request's
  nonce. No data, no render, no script.
- The answer carries `Cache-Control: no-store`, so no browser, CDN or proxy keeps the `503` page.

## 9. Trailing slashes, case and host

- No trailing slash. `/games/` redirects to `/games`.
- URLs are lower-case. A request with upper-case letters redirects (`308`) to the lower-case URL, or straight
  to a redirect's target when its lower-case path has one, so it is still one hop. This happens in the
  same not-found step as section 7 (a slug with upper case never matches `SLUG_PATTERN`).
- One canonical host. Other hosts (for example `www`) redirect to it at the proxy.
