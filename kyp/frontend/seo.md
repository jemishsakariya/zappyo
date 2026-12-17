# SEO

How the public website is made easy for search engines to find, read and index. SEO is part of the
architecture, not a late add-on. This file turns the SEO section of the original spec into concrete rules.

> **Status:** built, mainly in Phase 4 ([plans/phase-4-seo-cms.md](./plans/phase-4-seo-cms.md)); the
> basics (server rendering, clean URLs, semantic HTML) since Phase 1. Checked against the code in P8-FE-10
> (2026-12-17). Open: checking sample pages in Google's validators (P4-FE-03, a person) and the launch
> checklist on the production configuration (section 14, P8-FE-09).

**What SEO work can and cannot do:** it makes pages discoverable and indexable. It does not guarantee
rankings. We never promise a ranking.

## 1. Foundations

| Rule | How |
|---|---|
| Content is in the server HTML | Next.js server rendering. The game title, descriptions, how-to, controls, FAQ, categories, navigation and blog text are readable without running JavaScript and without loading the game. |
| Clean, stable URLs | The structure in [routing-and-rendering.md](./routing-and-rendering.md). Lower-case, kebab-case, no ids, no trailing slash. |
| Correct status codes | `200` for real pages, `404` for missing or unpublished, `301`/`308` for moved, `503` in maintenance. Never a "soft 404" (a `200` page that says "not found"). |
| Semantic HTML | One `h1`, ordered headings, `<nav>`, `<main>`, `<article>`, real links. |
| Fast pages | The targets in [performance.md](./performance.md). |
| The game is not the content | The iframe is created only on Play. Search engines index the landing page, not the game files. |

## 2. Metadata

Every page builds its metadata on the server with `generateMetadata`, using builders in
`apps/web/features/seo`. No page writes meta tags by hand.

### How it is built (P4-FE-01)

- The API gives the final values (decision [0025](../decisions/0025-phase-4-seo-and-content-rules.md) point 1):
  the `seo` block of a game, category, tag or collection (`title` is the whole `<title>`, with the template
  already applied), and `GET /v1/seo/settings` for the canonical origin, verification codes, default social
  image and the titles of the static routes. The website only maps them; it never applies the order of
  sources itself. When `seo` is `null` (an answer cached before the field existed), the page's own values
  are used.
- `loadSiteSeo()` reads the public settings and the SEO settings once per request (both cached with tags; a
  failed read falls back to the built-in defaults and logs a warning). The canonical origin is the SEO
  setting, or `WEB_ORIGIN` when it is empty.
- `buildSiteMetadata` (root layout): `metadataBase`, the title template `%s | {siteName}`, the robots rule,
  verification (`google-site-verification`, and `msvalidate.01` for Bing), icons, the web manifest and the
  Open Graph and Twitter defaults.
- `buildPageMetadata` (every page, through `pageMetadata`, `staticRouteMetadata` or `unindexedPageMetadata`
  in `route-metadata.ts`): absolute title, description, robots, canonical, Open Graph and Twitter card.
- Text helpers in `seo-text.ts`: `cutDescription` cuts at a word boundary at most 155 characters and ends
  with `…`; `withPageSuffix` adds ` — Page {n}` from page 2. The social title and description never get the
  suffix.

### Order of sources

For each field, the first value that exists wins:

1. The per-page override set by an admin (SEO fields of the game, category, page, post).
2. A value built from the page's own content (title, short description).
3. The site default from SEO settings (title template, default description, default social image).

### Rules per field

| Field | Rule |
|---|---|
| `<title>` | Unique on every page. Built with the title template from settings (for example `{title} | {siteName}`). Kept near 60 characters. |
| Meta description | Unique. The override, or the short description, cut cleanly near 155 characters. Never a list of keywords. |
| Canonical | Always present, absolute, on the canonical host. See section 3. |
| Robots | `index, follow` by default. `noindex` where section 6 says so. |
| Open Graph | `og:title`, `og:description`, `og:url`, `og:type`, `og:image` (1200×630), `og:site_name`, `og:locale`. Game pages use the game's social image, or its featured image. Blog posts use `article` type with published and modified times. |
| Twitter card | `summary_large_image` with the same title, description and image. |
| Verification | Search Console (and other) verification codes from SEO settings, as meta tags. |
| `<html lang>` | `en`, and `og:locale` `en_US` (`SITE_LOCALE`), until a language setting exists (P4-PL-01). |
| Icons | The favicon uploaded in site settings when there is one; otherwise the built-in `favicon.ico`, `icon.png` (32), `icon-192.png`, `icon-512.png` and `apple-icon.png` (180) in `apps/web/public/`. All are emitted by `buildSiteMetadata`, not by Next.js file conventions. |
| Web manifest | `/manifest.webmanifest` (`app/manifest.webmanifest/route.ts`): site name, tagline, theme colour `BRAND_COLORS.purple`, the 192 and 512 icons. |
| Default social image | The SEO setting, or the built-in `/social-default.png` (1200×630, the logo on the brand gradient). |

### Default title patterns (changeable in admin)

| Page | Pattern |
|---|---|
| Home | `{siteName}: {tagline}` (as built in Phase 3) |
| Game | `{gameTitle} | {siteName}` |
| Category | `{categoryName} Games | {siteName}` |
| Tag | `{tagName} Games | {siteName}` |
| Collection | `{collectionTitle} | {siteName}` |
| List pages | `New Games | {siteName}`, `Popular Games | {siteName}`, … |
| Blog post | `{postTitle} | {siteName} Blog` (set as an absolute title, so the site template is not added twice) |
| CMS page | `{pageTitle} | {siteName}` |

These are the defaults of the `titleTemplates` in the `seo` settings group (`{title}`, `{siteName}` and
`{tagline}`, filled by the API; `packages/validation/src/seo/seo-templates.ts` and the settings defaults in
`settings.schemas.ts`), the same patterns the website used in Phase 3 (P4-PL-01, decision
[0025](../decisions/0025-phase-4-seo-and-content-rules.md)). Admins change them in the SEO settings.

Page 2 and later add ` — Page {n}` to the title and the description, so they are not duplicates of page 1.

## 3. Canonical URLs and duplicates

| Case | Canonical |
|---|---|
| A normal page | Its own clean URL on the canonical host |
| A paginated list, page 2+ | Itself (`?page=2`). Each page is its own canonical. |
| A sorted list (`?sort=new`) | The same URL **without** `sort`. Sort variants are not separate pages for search engines. |
| Unknown or tracking parameters (`?utm_…`) | The URL without them |
| A game in several categories | The game has one URL (`/games/{slug}`), so there is no duplicate |
| An admin-set canonical on a game, page or post | The admin's value wins (the API returns it as `seo.canonicalPath`; `?page=n` is kept only when the canonical is the page's own path) |
| `/search` | No canonical needed; the page is `noindex` |

Other rules:

- Only one host serves the site. Other hosts redirect to it.
- Trailing slashes and upper-case letters redirect to the clean URL.
- A changed slug creates a permanent redirect. Internal links are updated to the new URL; we do not rely on
  redirects for our own links.
- Game build files on the game domain must not compete with landing pages. They are served with an
  `X-Robots-Tag: noindex` header and the game domain's `robots.txt` disallows crawling. (Set in the proxy;
  see [../deployment.md](../deployment.md).)

## 4. Pagination

- Lists use **real page URLs** with real `<a>` links: `/category/racing`, `/category/racing?page=2`, …
- The pagination component shows previous, next and nearby page numbers, all as links.
- If infinite scroll or a "Load more" button is ever added, it is an enhancement on top of the same page
  URLs. Every game must be reachable through plain links without JavaScript.
- A page number beyond the last page returns `404`.

See [decisions/FE-0007-real-page-urls-for-pagination.md](./decisions/FE-0007-real-page-urls-for-pagination.md).

## 5. Sitemaps and robots

### Sitemap

- `/sitemap.xml` is a **sitemap index**. It lists child sitemaps.
- Child sitemaps at `/sitemaps/{name}.xml`: `static` (home, `/games`, the new, popular and trending lists,
  `/faq`, `/blog`, `/contact-us`, `/submit-game`, blog categories), `games-1`, `games-2`, … (at most 5,000 URLs each), `categories`,
  `tags`, `collections`, `pages`, `blog`.
- In maintenance mode the sitemaps and `robots.txt` answer `503` (decision 0025).
- A URL is in a sitemap only if it is **published and indexable**. `noindex` pages are never listed.
- Each entry has `<loc>` and `<lastmod>` (the real last change time). We do not send `priority` or
  `changefreq`.
- Game entries include image entries for the thumbnail.
- Sitemaps are cached with tags (each file under the list tag of what it lists, and `seo`) and refresh after
  publish, unpublish, delete and slug change (P4-FE-04). A name the index does not list is a `404`.
- When the API cannot answer (maintenance included), the sitemaps and `robots.txt` answer `503` with
  `Retry-After` and `Cache-Control: no-store`.
- The sitemap data comes from a dedicated API resource that returns only slug and last-modified time, so
  building it is cheap.

### robots.txt

- Built from SEO settings by the route handler `app/robots.txt/route.ts` (`buildRobotsTxt`; a route handler,
  not `app/robots.ts`, so it can answer `503`).
- Default rules: allow everything, then disallow `/favorites`, `/recently-played`, `/login`, `/register`,
  `/account`, `/forgot-password`, `/reset-password`, `/verify-email`, `/internal/`, `/api/`, `/admin/`,
  `/preview/` (`ROBOTS_ALWAYS_DISALLOWED`, P4-BE-04), then the admin's own paths. `/search` is not
  disallowed: it is `noindex, follow`, and a crawler must be able to read that (P4-PL-01). The API gives the
  list at `GET /v1/seo/robots`.
- It links the sitemap index.
- On any environment that is not production, it disallows everything, and every page is `noindex`.
- The admin panel has its own host with `Disallow: /` and `noindex` on every page.

## 6. Indexing rules

| Page | Index? |
|---|---|
| Home, `/games`, `/new-games`, `/popular-games`, `/trending-games` | Yes |
| Published game | Yes by default; an admin can set `noindex` per game |
| Draft, in review, scheduled, hidden, archived game | Not reachable at all (`404`) |
| Category | Yes when it is visible, has at least one published game and is not set to `noindex` |
| Tag | Yes when it is visible, set as indexable (the default, as built in Phase 2) and has at least the minimum number of published games from the SEO settings; otherwise `noindex` |
| Collection | Yes when published |
| Blog list, post, blog category | Yes when published |
| CMS page | Yes by default; per-page `noindex` |
| Search results | No (`noindex, follow`) |
| `/contact-us`, `/submit-game` (a fixed route each: `contact-us`, `submit-game` in `STATIC_SEO_ROUTE_KEYS`, with its title and description in the API's `STATIC_SEO_ROUTES`) | Yes; `/submit-game` stays indexable while submissions are closed: it still explains the programme |
| Favorites, recently played, login, register, account, forgot and reset password, verify email | No |
| `/submit-game/verify`, `/submit-game/status` (emailed links with a token) | No (`noindex, nofollow`, no referrer) |
| Empty list pages (a category with zero games) | No (`noindex`) until they have content |
| 404 and error pages | No |

The minimum number of games for a tag or category to be indexable is a setting, not a constant. The API
applies these rules and returns the result as `seo.isIndexable`; the website adds only the rules for its own
pages (search, personal pages, everything outside production). Each item has one index switch
([decision 0025](../decisions/0025-phase-4-seo-and-content-rules.md)).

## 7. Structured data (JSON-LD)

Structured data is built by functions in `apps/web/features/seo/json-ld` and rendered on the server as
`<script type="application/ld+json">` by `JsonLd`: one `@graph` per script, every character that could end the
script escaped, and the request's CSP nonce on the script (P4-FE-03).

**The one rule that matters most:** structured data contains only things that are **true and visible on the
page**.

| Page | Types | Fields |
|---|---|---|
| Every page | `Organization` (once, from settings), `WebSite` with a `SearchAction` pointing at `/search?q=` | Name, URL, logo (the uploaded icon, else `/icon-512.png`), social profiles (from the social menu, P4-FE-11) |
| Every page with a breadcrumb | `BreadcrumbList` | The same items the visible breadcrumb shows (`breadcrumbJsonLd`, or `pageBreadcrumbJsonLd` with the page's canonical address). The site crawl (`tests/site-wide/crawl.spec.ts`, P4-FE-12) checks every indexable page below home has both, of the same length |
| Game | `VideoGame` (and `SoftwareApplication` fields where they apply) | `name`, `description`, `url`, `image`, `genre` (categories), `gamePlatform` ("Web browser"), `operatingSystem` ("Any"), `applicationCategory` ("GameApplication", the value search engines read), `author` or `publisher` (the developer), `datePublished`, `dateModified`, `offers` with price 0 (the game is free) |
| Game with real ratings | Adds `aggregateRating` | Only when the rating is shown on the page **and** comes from real visitor votes **and** the number of votes passes a minimum set in settings. The API sends no rating below the minimum (BE-0022). The shown like share maps to `ratingValue` (percent), `bestRating` 100, `worstRating` 0, `ratingCount` likes + dislikes |
| Blog post | `BlogPosting` (or `Article`) | Headline, image, author, dates, publisher |
| Page with a visible FAQ | `FAQPage` | Exactly the questions and answers shown on the page. Used on the page whose main purpose is that FAQ; controlled per page in admin. |

Never:

- invent or pad ratings, review counts or play counts;
- mark up content that is not on the page;
- add a type because "it might help" when the page does not match it.

Admins can turn structured data types on or off per game ("structured data settings" in the spec).

Every structured data builder has unit tests. Checking sample pages in the Schema.org validator and Google's
Rich Results test is still open (P4-FE-03, a person with a browser; section 14).

## 8. Internal linking

- Every published game is linked from at least: its primary category page and one list page.
- A game page links to: its categories and tags, related games, popular games, its developer (when there is
  a developer page later).
- Category pages link to their related tags and to other categories through the sidebar.
- Blog posts link to the games and categories they talk about (admins can insert internal links).
- Breadcrumbs on every page below the home page.
- The header, sidebar and footer are server-rendered links.
- Link text is descriptive ("Racing games", not "click here").
- The site crawl (`tests/site-wide/crawl.spec.ts`, P4-FE-12) fails on a broken internal link; the admin
  panel's own "broken internal links" report (`/seo/broken-links`) is built by the API from the stored
  content.

## 9. Images

- Every content image has meaningful `alt` text. For game art the default is the game title; admins can
  write a better one.
- Images are served in AVIF and WebP with fixed dimensions (see [performance.md](./performance.md)).
- The social sharing image is a real, reachable URL of at least 1200×630.

## 10. Content quality rules

- Every published game has an original short description and long description. The publish check in the
  backend requires them.
- "How to play", controls and FAQ are written per game. We do not generate them from a template (the
  prototype does; see [prototype-reference.md](./prototype-reference.md)).
- Category pages have a real description; the "About" panel is shown only when a long description exists.
- We do not create thousands of thin tag or filter pages. Low-value pages are `noindex` or not created.
- No keyword stuffing, no hidden text, no doorway pages.
- Blog posts are useful articles: guides, reviews, tips, announcements.
- Ads never push the main content below the fold on a phone.

## 11. Multilingual readiness

The site launches in one language, but nothing may block adding more later.

- No visitor-facing text is scattered through components as unreachable string fragments; wording is kept
  in the component that owns it, ready to move to translation files.
- `<html lang>` and `og:locale` are one constant each today (`lang="en"` in the root layout, `SITE_LOCALE`
  in `features/seo/lib/site-metadata.ts`), so a language setting can replace them in one place. There is no
  language setting yet.
- URL helpers (`lib/routes.ts`) are the only place that builds URLs, so a locale prefix can be added in one
  place.
- Metadata builders accept alternate-language links (`hreflang`), unused at launch.
- Dates and numbers are formatted with the `Intl` API, never by hand.

Adding a second language will need a decision record (URL scheme, content model).

## 12. What admins can configure

| Setting | Where it shows up |
|---|---|
| Default title templates and default meta description | Metadata builders |
| Default social sharing image | Open Graph and Twitter tags |
| Canonical domain | Canonical URLs, sitemap, structured data |
| Per-item SEO fields: meta title, meta description, canonical, Open Graph title, description and image, index/noindex, structured data on/off | Games, categories, tags, collections, CMS pages, blog posts |
| Sitemap sections | Not a setting: the sections are fixed in code (section 5); the SEO settings decide only which items are indexable (the games minimum for categories and tags) |
| Robots rules | `robots.txt` |
| Redirects | Redirect lookup (see [routing-and-rendering.md](./routing-and-rendering.md)) |
| Search Console and other verification codes | Meta tags |
| Analytics ids | Phase 7, not in the Phase 4 SEO settings (decision 0025); loaded only with consent ([ads-and-consent.md](./ads-and-consent.md)) |

Reports the admin panel shows (missing metadata, broken internal links) are described in
[../adminpanel/README.md](../adminpanel/README.md).

## 13. Checklist for a new public page

- [ ] Server-rendered content; one `h1`.
- [ ] `generateMetadata` through the shared builders; unique title and description.
- [ ] Canonical correct, including with `page` and `sort`.
- [ ] Index or noindex decided and listed in section 6.
- [ ] In the right sitemap, or deliberately not.
- [ ] Breadcrumb and `BreadcrumbList`.
- [ ] JSON-LD only if truthful and visible.
- [ ] Real `404` for missing content.
- [ ] Row added to [routing-and-rendering.md](./routing-and-rendering.md).

## 14. Launch check (P8-FE-09)

Run on the production configuration on the final domains before the site opens. The "Here" column is what
was checked on a local production build on 2026-12-17; the production column is filled on the day.

| Check | How | Here (2026-12-17) | Production |
|---|---|---|---|
| Indexing **on** in production: no `noindex` on indexable pages, `robots.txt` allows them | `WEB_ALLOW_INDEXING=true` in `/etc/zappyo/production.env`; every template defaults to `false` on purpose | The switch works both ways: `tests/sitemaps.spec.ts` (off: disallow all), `tests/e2e/public-site/seo-checks.spec.ts` (on, in CI) | Not run |
| Indexing **off** on staging and every other environment | `WEB_ALLOW_INDEXING=false` (deployment.md section 2) | `tests/sitemaps.spec.ts`, `seo-metadata.spec.ts` | Not run |
| The canonical host is the final domain in canonical tags, the sitemaps, Open Graph and JSON-LD | All are built from `WEB_ORIGIN`; set it to `https://zappyo.games` | `tests/seo-metadata.spec.ts`, `structured-data.spec.ts`, `sitemaps.spec.ts` (Desktop Chromium) | Not run |
| Sitemaps are valid and list only indexable pages | `tests/sitemaps.spec.ts`; Search Console reads them after launch | Passed | Not run |
| Structured data passes Google's validators on a game, a category, a blog post and the homepage | The Rich Results Test, by a person | Not run (needs a person with a browser) | Not run |
| The internal-link crawl is clean | `tests/site-wide/crawl.spec.ts` | Passed (Site-wide Chromium) | Not run |
| 404 and redirects behave | `tests/redirects.spec.ts`, `tests/system-pages.spec.ts` (the 404) | Passed | Not run |
| The game domain sends `X-Robots-Tag: noindex` for every build file | The proxy (`infrastructure/proxy/README.md`); `tests/e2e/public-site/seo-checks.spec.ts` | In CI only (not run here) | Not run |
