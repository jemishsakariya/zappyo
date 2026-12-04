# SEO

How the public website is made easy for search engines to find, read and index. SEO is part of the
architecture, not a late add-on. This file turns the SEO section of the original spec into concrete rules.

> **Status:** target design. Built mainly in Phase 4
> ([plans/phase-4-seo-cms.md](./plans/phase-4-seo-cms.md)); the basics (server rendering, clean URLs,
> semantic HTML) start in Phase 1.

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

### Order of sources

For each field, the first value that exists wins:

1. The per-page override set by an admin (SEO fields of the game, category, page, post).
2. A value built from the page's own content (title, short description).
3. The site default from SEO settings (title template, default description, default social image).

### Rules per field

| Field | Rule |
|---|---|
| `<title>` | Unique on every page. Built with the title template from settings (for example `{title} — Play Free Online | {siteName}`). Kept near 60 characters. |
| Meta description | Unique. The override, or the short description, cut cleanly near 155 characters. Never a list of keywords. |
| Canonical | Always present, absolute, on the canonical host. See section 3. |
| Robots | `index, follow` by default. `noindex` where section 6 says so. |
| Open Graph | `og:title`, `og:description`, `og:url`, `og:type`, `og:image` (1200×630), `og:site_name`, `og:locale`. Game pages use the game's social image, or its featured image. Blog posts use `article` type with published and modified times. |
| Twitter card | `summary_large_image` with the same title, description and image. |
| Verification | Search Console (and other) verification codes from SEO settings, as meta tags. |
| `<html lang>` | The site language from settings. |
| Icons | Favicon and app icons from site settings. |

### Default title patterns (changeable in admin)

| Page | Pattern |
|---|---|
| Home | `{siteName} — Free Online Games` |
| Game | `{gameTitle} — Play Free Online | {siteName}` |
| Category | `{categoryName} Games — Play Free Online | {siteName}` |
| Tag | `{tagName} Games | {siteName}` |
| Collection | `{collectionTitle} | {siteName}` |
| List pages | `New Games | {siteName}`, `Popular Games | {siteName}`, … |
| Blog post | `{postTitle} | {siteName} Blog` |
| CMS page | `{pageTitle} | {siteName}` |

Page 2 and later add ` — Page {n}` to the title and the description, so they are not duplicates of page 1.

## 3. Canonical URLs and duplicates

| Case | Canonical |
|---|---|
| A normal page | Its own clean URL on the canonical host |
| A paginated list, page 2+ | Itself (`?page=2`). Each page is its own canonical. |
| A sorted list (`?sort=new`) | The same URL **without** `sort`. Sort variants are not separate pages for search engines. |
| Unknown or tracking parameters (`?utm_…`) | The URL without them |
| A game in several categories | The game has one URL (`/games/{slug}`), so there is no duplicate |
| An admin-set canonical on a game, page or post | The admin's value wins |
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
- Child sitemaps at `/sitemaps/{name}.xml`: `games-1`, `games-2`, … (at most 5,000 URLs each), `categories`,
  `tags`, `collections`, `pages`, `blog`.
- A URL is in a sitemap only if it is **published and indexable**. `noindex` pages are never listed.
- Each entry has `<loc>` and `<lastmod>` (the real last change time). We do not send `priority` or
  `changefreq`.
- Game entries include image entries for the thumbnail.
- Sitemaps are cached with tags and refresh after publish, unpublish, delete and slug change.
- The sitemap data comes from a dedicated API resource that returns only slug and last-modified time, so
  building it is cheap.

### robots.txt

- Built from SEO settings by `app/robots.ts`.
- Default rules: allow everything, then disallow `/search`, `/favorites`, `/recently-played`, `/login`,
  `/register`, `/account`, `/internal/`, `/api/`.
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
| Tag | **No by default.** Yes only when an admin marks the tag as indexable (it should have a description and enough games) |
| Collection | Yes when published |
| Blog list, post, blog category | Yes when published |
| CMS page | Yes by default; per-page `noindex` |
| Search results | No (`noindex, follow`) |
| Favorites, recently played, login, register, account | No |
| Empty list pages (a category with zero games) | No (`noindex`) until they have content |
| 404 and error pages | No |

The minimum number of games for a tag or category to be indexable is a setting, not a constant.

## 7. Structured data (JSON-LD)

Structured data is built by functions in `apps/web/features/seo` and rendered on the server as
`<script type="application/ld+json">`.

**The one rule that matters most:** structured data contains only things that are **true and visible on the
page**.

| Page | Types | Fields |
|---|---|---|
| Every page | `Organization` (once, from settings), `WebSite` with a `SearchAction` pointing at `/search?q=` | Name, URL, logo, social profiles |
| Every page with a breadcrumb | `BreadcrumbList` | The same items the visible breadcrumb shows |
| Game | `VideoGame` (and `SoftwareApplication` fields where they apply) | `name`, `description`, `url`, `image`, `genre` (categories), `gamePlatform` ("Web browser"), `operatingSystem` ("Any"), `applicationCategory` ("Game"), `author` or `publisher` (the developer), `datePublished`, `dateModified`, `offers` with price 0 (the game is free) |
| Game with real ratings | Adds `aggregateRating` | Only when the rating is shown on the page **and** comes from real visitor votes **and** the number of votes passes a minimum set in settings |
| Blog post | `BlogPosting` (or `Article`) | Headline, image, author, dates, publisher |
| Page with a visible FAQ | `FAQPage` | Exactly the questions and answers shown on the page. Used on the page whose main purpose is that FAQ; controlled per page in admin. |

Never:

- invent or pad ratings, review counts or play counts;
- mark up content that is not on the page;
- add a type because "it might help" when the page does not match it.

Admins can turn structured data types on or off per game ("structured data settings" in the spec).

Every structured data builder has unit tests, and Phase 4 validates sample pages with the Schema.org
validator and Google's Rich Results test.

## 8. Internal linking

- Every published game is linked from at least: its primary category page and one list page.
- A game page links to: its categories and tags, related games, popular games, its developer (when there is
  a developer page later).
- Category pages link to their related tags and to other categories through the sidebar.
- Blog posts link to the games and categories they talk about (admins can insert internal links).
- Breadcrumbs on every page below the home page.
- The header, sidebar and footer are server-rendered links.
- Link text is descriptive ("Racing games", not "click here").
- Phase 4 includes a check for broken internal links (the admin "broken internal links" report uses the
  same data).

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
- `<html lang>` and `og:locale` come from a setting.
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
| Sitemap options | Which sections are included |
| Robots rules | `robots.txt` |
| Redirects | Redirect lookup (see [routing-and-rendering.md](./routing-and-rendering.md)) |
| Search Console and other verification codes | Meta tags |
| Analytics ids | Loaded only with consent ([ads-and-consent.md](./ads-and-consent.md)) |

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
