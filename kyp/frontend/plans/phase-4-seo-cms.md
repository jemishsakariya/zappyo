# Phase 4 — SEO and CMS · Frontend

| | |
|---|---|
| **Status** | In progress |
| **Area** | Frontend |
| **Depends on** | Frontend Phase 3 done. Backend Phase 4: SEO fields and settings, sitemap data, redirects, CMS pages, blog, FAQs, navigation menus, and revalidation calls for each. |
| **Last updated** | 2026-12-16 |

## Goal

At the end of this plan every public page has correct, unique metadata, canonical URLs, structured data and
a place in the sitemap; changed slugs redirect; and the content pages exist: CMS pages, the blog and the
FAQ page. Navigation and footer are fully driven by the admin panel.

## Read first

- [../seo.md](../seo.md) — all of it
- [../routing-and-rendering.md](../routing-and-rendering.md)
- [../security.md](../security.md) (section 4, rich text)
- [../ui-ux-design-system.md](../ui-ux-design-system.md) (`RichText`, `FaqItem`, `Breadcrumb`)
- [../../backend/api-design.md](../../backend/api-design.md), [../../backend/caching.md](../../backend/caching.md)
- Decision [FE-0007](../decisions/FE-0007-real-page-urls-for-pagination.md)

## In scope / Out of scope

- **In:** metadata builders and `generateMetadata` on every route, canonical and robots rules, JSON-LD,
  sitemap index and child sitemaps, `robots.txt`, redirect lookup, the `RichText` renderer, CMS pages, blog
  (list, post, category), the FAQ page, fully dynamic navigation and footer, breadcrumbs everywhere, the
  maintenance page, an internal-link check.
- **Out:** `/submit-game` and `/contact-us` forms (Phase 6; their static page text can already render as
  CMS content); ads on blog pages (Phase 5); admin SEO screens and reports (admin panel plan).

## Steps

### Metadata

- [x] **P4-FE-01 — Metadata builders**
  - **Do:** Write builders in `features/seo` that produce Next.js metadata from three sources in order:
    per-item override, the item's own content, site defaults. Cover title (template from settings, page
    suffix for page 2+), description (clean cut near 155 characters), Open Graph, Twitter card, icons,
    verification codes, `lang` and locale, and optional alternate-language links. Add `generateMetadata`
    to every existing route.
  - **Where:** `apps/web/features/seo/`, every `page.tsx`.
  - **Depends on:** backend SEO settings and per-item SEO fields.
  - **Done when:** every public page has a unique title and description without hand-written tags.
  - **Tests:** unit — override beats content beats default; title template; "— Page 2" suffix;
    description cut does not split a word; OG image falls back to the default. Playwright — title,
    description and OG tags on home, game, category, tag, collection, list pages.
  - **Note from P3-FE-18 (2026-12-15):** default favicons already exist as Next.js file conventions in
    `apps/web/app/` (`favicon.ico` 16/32/48, `icon.png` 32, `apple-icon.png` 180; ui-ux-design-system.md,
    "Logo"). The icons builder must use the favicon from settings when one is uploaded and fall back to these;
    add the 192 and 512 app icons with a web manifest here.

  - **Plan change (P3-PL-05 review, 2026-12-16):** every route already has a small `generateMetadata` (title and description from the item) and the root layout sets the site-wide robots rule through `robotsFor` (`apps/web/lib/robots.ts`); the builders replace those, page by page.
  - **Plan change (P4-PL-01, 2026-12-16):** today only some routes describe themselves: personal pages, search and the 404 set a title only, category and collection descriptions are generated lines, and no list page reads `searchParams`, so there is no "— Page n" suffix yet. The builders take the final values from the API's `seo` block (decision 0025 point 1) and set `metadataBase` once from the canonical origin; the game page's hand-made canonical goes. The default title patterns stay what is built (home `{siteName}: {tagline}`, others `%s | {siteName}` from the layout template; a blog post uses `title.absolute`); seo.md is corrected to match. The file-based `app/icon.png`, `apple-icon.png` and `favicon.ico` override metadata `icons`, so move them to `public/` and emit every icon (with the 192 and 512 icons and the manifest) through the builder. `<html lang>` stays `en` until a language setting exists.
  - **Note from P4-BE-02 (2026-12-16):** the API gives the final values: `seo` on `GET /v1/games/{slug}`, `/v1/categories/{slug}`, `/v1/tags/{slug}` (now `PublicTagPageSchema`) and `data.seo` on `/v1/collections/{slug}` (`PublicSeoSchema`: `title`, `description`, `canonicalPath`, `isIndexable`, `ogTitle`, `ogDescription`, `ogImageUrl`, `disabledStructuredData`); `GET /v1/seo/settings` gives `canonicalOrigin`, the verification codes, `defaultSocialImageUrl` and `staticRoutes` (home, games, the three lists, faq, blog). `seo` is `null` in an answer cached before the field existed: fall back to today's values. The fetchers of these four pages must add the `seo` tag (an SEO settings save refreshes `seo`, not each item tag). Paths come from `publicPaths` in `@zappyo/validation`, which `lib/routes.ts` now uses.
  - **Built (2026-12-16, with P4-FE-02):** `apps/web/features/seo/lib/`: `seo-text.ts` (description cut at a word boundary within 155 characters, ` — Page n` suffix), `page-metadata.ts` (`buildPageMetadata`: absolute title, description, robots, canonical, Open Graph with `article` times, Twitter card, optional `hreflang` links; the social title and description never get the page suffix), `site-metadata.ts` (`buildSiteMetadata`: `metadataBase` from the canonical origin, title template, robots, Google and Bing verification, icons with an uploaded favicon winning, the manifest link, sharing defaults), `load-site-seo.ts` (reads the public and SEO settings, falls back to the built-in values and logs a warning when either read fails), `route-metadata.ts` (`pageMetadata`, `staticRouteMetadata`, `unindexedPageMetadata`) and `web-manifest.ts`; `services/seo.service.ts` reads `GET /v1/seo/settings` with the `seo` tag. The root layout and every route use them: home and the four lists read their title from `staticRoutes`; game, category, tag and collection map their `seo` block (falling back to their own values when it is `null`) and read `?page=`; search, the 404 and the eight personal pages are `noindex` with a description. The game, category, tag and collection fetchers add the `seo` tag; `getTag` uses `PublicTagPageSchema`. The icons moved from `app/` to `public/`, with new `icon-192.png`, `icon-512.png` and `social-default.png` (1200×630) cut from the owner's files, and `/manifest.webmanifest` is a route handler. The manifest's theme colour is the new `BRAND_COLORS` token in `@zappyo/ui`. Next.js writes the home page's canonical without its final slash (`https://…` for `/`).
  - **Tests (passed, 2026-12-16):** unit — `seo-text.test.ts`, `page-metadata.test.ts`, `site-metadata.test.ts` (with the manifest) and `load-site-seo.test.ts` (with the route helpers): 26 tests, among them override beats the page's own value, the template, the page suffix, the word-boundary cut, the default social image fallback, the uploaded favicon, Bing verification and the fallbacks when a settings read fails; the page tests of game, category, tag, collection, the fixed lists, search, favorites and recently played and the four service tests updated (web unit: 92 files, 471 tests). Playwright `tests/seo-metadata.spec.ts` (Desktop Chromium, 3 tests): title, description (1–155), canonical, `og:url`, sharing tags, absolute `og:image`, Twitter card and robots on home, `/games`, `/new-games`, a game, a category, a tag and a collection, all titles unique; `?sort=new&utm_source=` dropped from the canonical; every icon linked and served, the manifest's content type and icons. `tests/visual-review.spec.ts` now finds the 32-pixel icon by its size, since three PNG icons are linked. The whole website Chromium suite was run: the only other failures were six screenshot tests (phone gallery, dark homepage, game info panel) that fail the same way on the previous commit in this sandbox and pass in CI.

- [x] **P4-FE-02 — Canonical and robots rules**
  - **Do:** Implement the canonical table and the indexing table from [../seo.md](../seo.md): self
    canonical with `page`, `sort` and unknown parameters removed, admin canonical override, `noindex` for
    search, personal pages, empty lists, non-indexable tags, items set to `noindex`, and everything outside
    production.
  - **Where:** `apps/web/features/seo/`.
  - **Depends on:** P4-FE-01.
  - **Done when:** every row of both tables is true on the running site.
  - **Tests:** unit — one test per row of the canonical table and per row of the indexing table.
    Playwright — `?sort=new` canonical points to the default; `?page=2` is its own canonical; `?utm_x=1`
    is dropped; `/search` and a non-indexable tag are `noindex`.

  - **Plan change (P3-PL-05 review, 2026-12-16):** `apps/web/lib/robots.ts` (`robotsFor`) already makes every non-production page `noindex, nofollow`; the personal pages and search set their own rule with it. Extend it rather than adding a second helper.
  - **Plan change (P4-PL-01, 2026-12-16):** the website's tests run with `WEB_ALLOW_INDEXING=false` (`playwright.config.ts`, `.env.example`), so every page is `noindex` there. Check the canonical and indexing tables in unit tests; the end-to-end checks of indexable output run in the SEO crawl (P4-PL-03) against a website started with indexing on. The "empty list" and "tag with too few games" rules come from the API (`seo.isIndexable`, decision 0025 point 1); the website adds only the rules for its own pages (search, personal and account pages, `noindex` outside production). Search stays `noindex, follow` and is not disallowed in `robots.txt`, so crawlers can read the `noindex`; seo.md is corrected.
  - **Built (2026-12-16, with P4-FE-01):** `canonicalUrl` in `page-metadata.ts` builds the absolute canonical from the canonical origin and the API's `canonicalPath` (the admin override when set) and keeps `?page=n` only on the page's own path, so `sort`, tracking and unknown parameters never reach it; `robots` combines the page's wish with `seo.isIndexable` and goes through `robotsFor`, so everything outside production stays `noindex, nofollow`. Search and favorites/recently played are `noindex, follow`; the other personal pages and the 404 `noindex, nofollow`; search and the 404 have no canonical.
  - **Tests (passed, 2026-12-16):** unit — canonical table: own path, page 2 kept, page 1 dropped, admin canonical without `?page=`, sort and tracking never included (the builder takes no query); indexing table: `isIndexable: false` gives `noindex`, the page's own `noindex` wish, follow kept, non-production `noindex` (`robotsFor`), the unindexed helper with and without a path; the category page test checks its canonical. Playwright: the `?sort=new&utm_source=test` canonical (above). The indexable output is checked in the SEO crawl (P4-PL-03), as the plan change says.

- [ ] **P4-FE-03 — Structured data**
  - **Do:** Write JSON-LD builders and a safe serializer: `Organization` and `WebSite` with `SearchAction`
    (site-wide), `BreadcrumbList`, `VideoGame` for games (with `aggregateRating` only when the rating is
    shown, real, and above the vote minimum), `BlogPosting`, `FAQPage`. Respect the per-item structured
    data switches.
  - **Where:** `apps/web/features/seo/json-ld/`.
  - **Depends on:** P4-FE-01.
  - **Done when:** sample pages pass the Schema.org validator and Google's Rich Results test with no
    errors.
  - **Tests:** unit — required fields per type; no `aggregateRating` below the minimum or when hidden;
    breadcrumb items equal the visible breadcrumb; `</script>` in a title is escaped; a disabled type is
    omitted. Manual — validate one game, one category, one blog post and the home page in both validators
    and save the results in the plan change log.
  - **Plan change (P4-PL-01, 2026-12-16):** no JSON-LD exists yet. The API already returns the rating as `null` below `ratingMinimumVotes` (BE-0022), so the website needs no minimum of its own. A game's `aggregateRating` maps the shown like share: `ratingValue` = like percent, `bestRating` 100, `worstRating` 0, `ratingCount` = likes + dislikes. Breadcrumb item names are the visible labels without decoration (a tag is `{name}`, not `# {name}`). `Organization.sameAs` comes from the social menu (P4-FE-11).
  - **Built (2026-12-16; the step stays open until the manual validation in Blocked items is done):** `apps/web/features/seo/json-ld/`: `serializeJsonLd` (one `@graph` per script; `<`, `>`, `&`, U+2028 and U+2029 written as JSON escapes), `JsonLd` (one `<script type="application/ld+json">` carrying the request's CSP nonce, nothing when every node is left out), `organizationJsonLd` and `webSiteJsonLd` (logo: the uploaded icon, else `/icon-512.png`; `SearchAction` to `/search?q=`), `breadcrumbJsonLd` (the visible items; the last one is the page's canonical address), `videoGameJsonLd` (`applicationCategory` `GameApplication`, free `Offer`, `aggregateRating` from the shown like share only), `blogPostingJsonLd`, `faqPageJsonLd` (answers keep only the markup search engines read) and `isStructuredDataOn` (the item's `seo.disabledStructuredData`). `structuredDataContext()` gives a page the canonical origin and the nonce (`lib/request-nonce.ts`, now also used by the root layout). Placed: `Organization` and `WebSite` on every page (root layout), `VideoGame` and `BreadcrumbList` on the game page, `BreadcrumbList` on the category page. `BlogPosting` and `FAQPage` are placed by P4-FE-09 and P4-FE-10, the other pages' `BreadcrumbList` by P4-FE-12, `sameAs` by P4-FE-11 (`siteFacts.sameAs` in `loadSiteSeo`).
  - **Tests (passed, 2026-12-16):** unit — `site-json-ld.test.ts` (round trip, `</script>` in a title escaped, organization, website search action, the switches), `page-json-ld.test.ts` (breadcrumb items, names and order equal the visible ones; `VideoGame` fields, rating mapping, no `aggregateRating` without a shown rating or when switched off, a disabled type left out; `BlogPosting`; `FAQPage` with exactly the shown questions), `json-ld.test.tsx` (the script and its nonce) and two category page tests (the breadcrumb's JSON-LD, and none when switched off): web unit 95 files, 490 tests. Playwright `tests/structured-data.spec.ts` (Desktop Chromium, 3 tests): every script parses and carries the page's nonce; home has `Organization` and `WebSite`; a game with 45 likes and 5 dislikes has `VideoGame` with `ratingValue` 90 and `ratingCount` 50 while the page shows "90% liked"; game and category breadcrumbs equal the visible ones. `security-headers.spec.ts` (inline scripts carry the nonce) passes. Offline check (2026-12-16): the JSON-LD of the seeded home, `/games/turbo-kart` and `/category/racing` pages and the blog post and FAQ builders' output was checked against the schema.org vocabulary file (release 29.3, from the schemaorg GitHub repository): every type exists and every property is allowed on its type, 0 problems. The online validators could not be used from the build environment (see Blocked items).

### Crawling

- [x] **P4-FE-04 — Sitemaps**
  - **Do:** Build `/sitemap.xml` (index) and `/sitemaps/{name}.xml` children for games (split every 5,000
    URLs), categories, tags, collections, pages and blog, from the sitemap resource. Only published and
    indexable URLs, real `lastmod`, image entries for games. Cache with tags.
  - **Where:** `apps/web/app/sitemap.xml/`, `apps/web/app/sitemaps/[name]/`, `apps/web/features/seo/`.
  - **Depends on:** P4-FE-02; backend sitemap resource.
  - **Done when:** the sitemap validates and changes after publish, unpublish, delete and slug change.
  - **Tests:** unit — splitting at the limit; `noindex` and unpublished items excluded; XML escaping.
    Playwright — index lists the children; a newly published game appears after revalidation; an
    unpublished one disappears; a changed slug shows the new URL only.
  - **Plan change (P4-PL-01, 2026-12-16):** route handlers do not go through the root layout's `connection()` (FE-0012), so the sitemap and robots handlers must call `connection()` (or be marked dynamic) and read through the tagged cache, or they would be built once at `next build`. There is no `sitemap` tag: a sitemap file is tagged with the item and list tags it lists (`games`, `categories`, …, `seo`). A `static` sitemap lists the indexable fixed routes (P4-BE-04 note). In maintenance mode they answer `503` (decision 0025 point 5).
  - **Note (P4-BE-04, 2026-12-16):** the API side is built. `GET /v1/seo/sitemap` gives `{ type, count, pages, lastModified }` per type (`SITEMAP_TYPES` in `@zappyo/validation`); name the files `{type}` when `pages` is 1 and `{type}-{n}` above (seo.md shows `games-1`, `games-2`), and skip a type with `pages` 0. `GET /v1/seo/sitemap/{type}?page=` gives `{ path, lastModified, imageUrl }` entries (`imageUrl` for games only; `lastModified` is `null` for the fixed pages). `GET /v1/seo/robots` gives `{ disallow, sitemapPath }` for P4-FE-05.
  - **Built (2026-12-16):** `services/sitemap.service.ts` reads the index (tags of every listed type and `seo`), one file's page (its list tag and `seo`: `static` → `seo`, `games` → `games`, …) and the robots rules (`seo`), each with the list lifetime. `features/seo/lib/sitemap-xml.ts`: `sitemapFiles` (`{type}` or `{type}-{n}`, none for a type with no URL), `findSitemapFile` (only the names the index lists; anything else is a 404), `buildSitemapIndexXml` and `buildUrlSetXml` (absolute escaped `<loc>`, `<lastmod>` only when known, `image:image` for games, no `priority` or `changefreq`). Route handlers `app/sitemap.xml/route.ts` and `app/sitemaps/[name]/route.ts` (`force-dynamic`, `application/xml`, `Cache-Control: public, max-age=600`); when the API cannot answer (maintenance included) they answer `503` with the API's `Retry-After` (else 600 seconds) and `no-store` (`crawler-responses.ts`).
  - **Tests (passed, 2026-12-16):** unit — `sitemap-xml.test.ts` (split over numbered files and a type with no URL skipped; only listed names found; XML escaping; index and URL set output with no `priority`), `sitemap.service.test.ts` (the tags of the index, a page and the robots rules), `app/sitemaps/[name]/route.test.ts` (XML and text answers, 404 for an unlisted file, 503 with `Retry-After` and `no-store`). The API already leaves out `noindex` and unpublished items (`sitemap.integration.test.ts`, P4-BE-04). Playwright `tests/sitemaps.spec.ts` (Desktop Chromium): the index lists `static.xml` and the game files and every listed file is XML; an unknown file is 404; a game published, then hidden, then given a new slug appears, leaves, and is listed under its new address only, each after a cache refresh.

- [x] **P4-FE-05 — robots.txt**
  - **Do:** Build `app/robots.ts` from SEO settings with the default disallow list and the sitemap link.
    Disallow everything outside production.
  - **Where:** `apps/web/app/robots.ts`.
  - **Depends on:** backend SEO settings.
  - **Done when:** `/robots.txt` reflects the admin's rules.
  - **Tests:** unit — default rules; custom rules; non-production disallows all. Playwright — the file is
    served as text and links the sitemap index.
  - **Plan change (P4-PL-01, 2026-12-16):** the same dynamic-route note as P4-FE-04. The default disallow list adds `/forgot-password`, `/reset-password`, `/verify-email` and `/account`, and does not list `/search` (P4-FE-02 note). The end-to-end check of custom rules runs with indexing on (P4-PL-03); with indexing off the file disallows everything.
  - **Plan change (2026-12-16):** built as a route handler, `app/robots.txt/route.ts`, instead of `app/robots.ts`: the metadata file cannot answer `503`, which maintenance mode needs (decision 0025 point 5).
  - **Built (2026-12-16):** `buildRobotsTxt` (`features/seo/lib/robots-txt.ts`): in production `User-agent: *`, `Allow: /`, one `Disallow` per path from `GET /v1/seo/robots` (the fixed list, then the admin's), and `Sitemap: {origin}/sitemap.xml`; anywhere else `Disallow: /` only. Served as `text/plain`, `503` like the sitemaps when the API cannot answer.
  - **Tests (passed, 2026-12-16):** unit — production rules with custom paths and the sitemap line; non-production disallows all; the route's text answer and its `503`. Playwright — `/robots.txt` is `text/plain` and, with indexing off, is exactly `User-agent: *` / `Disallow: /`.

- [x] **P4-FE-06 — Redirects for changed slugs**
  - **Do:** On "not found" for a content route, ask the API for a redirect for that path and answer with
    a permanent redirect when one exists. Also redirect upper-case paths and trailing slashes to the clean
    URL. Cache lookups with the `seo` tag.
  - **Where:** `apps/web/features/seo/redirects.ts`, `apps/web/proxy.ts` (Next.js 16 name for middleware) or the not-found path.
  - **Depends on:** backend redirects resource.
  - **Done when:** an old game, category or page URL lands on the new one in a single hop.
  - **Tests:** Playwright — change a slug in the API, the old URL answers with a permanent redirect to the
    new URL; an admin-made redirect works; no redirect chain; an unknown path is still a 404.
  - **Plan change (P4-PL-01, 2026-12-16):** trailing slashes already get Next.js's permanent `308` to the clean URL; only upper-case paths need adding (they fail `SLUG_PATTERN` and give `404` today, `services/catalog-request.ts`). The proxy has no tagged data cache, so the lookup goes in the render path: the not-found branch of the item reads (`readItemBySlug`) and the CMS `[slug]` route, which becomes the fallback for unknown first-level paths. Update `tests/e2e/public-site/cache-refresh.spec.ts`, which expects an old game slug to answer `404`.
  - **Note (P4-BE-03, 2026-12-16):** the API side is built: `GET /v1/seo/redirects/resolve?path=` answers `{ data: { toPath, statusCode } }` or `{ data: null }`; send the path as the browser asked for it (the API lower-cases it and drops a trailing slash; `?` and `#` are refused). `statusCode` is `301` or `302`. Each lookup the API answers with a redirect counts a hit, so cache answers with the `seo` tag as planned. The `cache-refresh.spec.ts` change is this step's.
  - **Built (2026-12-16):** `services/redirects.service.ts` (`resolveRedirect`: the lookup cached under `seo` with the list lifetime; a path the API refuses as a path is `null`). `features/seo/lib/redirects.ts`: `stepForMissingPath` decides — the redirect's target when there is one (never the path itself), else the lower-case path when the path has upper case, else 404 — and `redirectOrNotFound` answers it with `permanentRedirect` (`308`) for a stored `301`, `redirect` (`307`) for a `302`, or `notFound()`. The game, category, tag and collection pages call it where their item read finds nothing (the query is not carried over). The CMS `[slug]` route joins in P4-FE-08. `tests/e2e/public-site/cache-refresh.spec.ts` now expects the old game address to answer `308` to the new one.
  - **Tests (passed, 2026-12-16):** unit — `redirects.test.ts` (9: permanent and temporary targets, an upper-case path straight to the target, an upper-case path to its lower-case form, 404 when nothing matches, no redirect to the path itself, and the `308`, `307` and 404 answers), `redirects.service.test.ts` (4: the query and the `seo` tag, `null`, a refused path, other failures passed on), and the tag page test (an old tag address redirects); the category, tag and collection page tests mock the lookup. Playwright `tests/redirects.spec.ts` (Desktop Chromium): an old game address answers `308` to the new one, which answers `200` (one hop), and the browser lands on the game; an admin-made temporary redirect answers `307`; an upper-case game address answers `308` to its lower-case form; unknown game and category addresses are 404. End to end `cache-refresh.spec.ts` (Desktop Chromium): a slug changed in the admin panel makes the old address answer `308` to the new one.

### Content pages

- [x] **P4-FE-07 — Rich text renderer**
  - **Do:** Build `RichText`: sanitise with an allow-list, style headings, paragraphs, lists, links,
    images (assets host only, with dimensions), tables and quotes with the design tokens, add safe `rel`
    values to external links, and give headings ids for a table of contents. Replace the interim renderer
    used on the game page.
  - **Where:** `apps/web/features/cms/components/rich-text.tsx`.
  - **Depends on:** none.
  - **Done when:** admin-written content renders well in both themes and unsafe markup never survives.
  - **Tests:** unit — `<script>`, `on*` attributes, `javascript:` links, `<iframe>`, inline styles and
    off-host images are removed; allowed markup stays; heading ids are unique. Component — tables scroll
    inside their box on a phone width.

  - **Plan change (P3-PL-05 review, 2026-12-16):** a renderer already exists: `apps/web/components/rich-text.tsx` with `lib/sanitize-rich-text.ts` (Phase 2 and 3, the shared allow-list), used by the game info panel, category and collection pages and the homepage intro. Move it to `features/cms/` and add what is missing here (heading ids, table scrolling, image dimensions) instead of writing a second one.
  - **Plan change (P4-PL-01, 2026-12-16):** most of this exists: `components/rich-text.tsx` with `lib/sanitize-rich-text.ts` and the shared rules (`@zappyo/validation` `rich-text-rules.ts`) already drop scripts, iframes, `on*` attributes, styles and `javascript:` links, add `rel="noopener nofollow"` to external links, keep only images from the media host, and have those tests. It is the shared renderer (game info panel, category and collection pages, homepage intro), not an interim one, so it stays in `components/` (the Phase 3 note to move it to `features/cms/` is withdrawn: the catalogue and home would import the CMS feature). What this step adds: heading ids from `headingAnchor` after sanitising (decision 0025 point 6), tables that scroll inside their box, and a size for images without one.
  - **Built (2026-12-16):** `lib/rich-text-layout.ts` runs three passes over the cleaned HTML, in `RichText` (`components/rich-text.tsx`) after `sanitizeRichText`: `addHeadingAnchors` (each `h2`–`h4` with text gets the `id` `headingAnchor` gives it, unique within the text, with the same pattern as `headingsOf`, so the ids match the API's table of contents), `wrapTables` (each table in a `div` that scrolls sideways, `tabindex="0"`) and `lazyImages` (`loading="lazy" decoding="async"`). Styles: an image without a `height` keeps a 16:9 box (`object-contain`); headings get `scroll-mt-24` for the sticky header; tables are full width with collapsed borders. The allow-list is unchanged. New gallery page `/internal/gallery/content` with a rich-text sample (two headings with the same text, a wide table, an internal and an external link, an unsafe `onclick` and `<script>`); it is not screenshot-tested.
  - **Tests (passed, 2026-12-16):** unit — `rich-text-layout.test.ts` (5: unique ids equal to `headingsOf`'s anchors; no id for an empty heading, `h1`, `h5`; the table box; lazy images; all passes), `rich-text.test.tsx` (5, 2 new: scripts, `on*` attributes, inline styles, `javascript:` links, `<iframe>` and off-host images removed while lists, quotes, an on-host sized image and the external link's `rel` stay; unique heading ids and the table box), `sanitize-rich-text.test.ts` (4, unchanged). Playwright `tests/rich-text.spec.ts` (Desktop and Phone Chromium, 8): on a phone the table is wider than its box, which scrolls, while the page does not scroll sideways, and the box takes the focus; heading ids `how-to-play`, `controls`, `how-to-play-2`; no script or `onclick`; `rel` on the external link only; axe in both themes. The game page, category and home tests still pass (their screenshot failures are the known local-only ones, the same pixels on the base commit).

- [x] **P4-FE-08 — CMS pages**
  - **Do:** Build the catch-all `/{slug}` route for published CMS pages (About, Privacy Policy, Terms,
    Cookie Policy, and so on) with breadcrumb, title, last-updated date and `RichText`. Reserved slugs
    never reach it. Unpublished or scheduled pages are 404.
  - **Where:** `apps/web/app/(content)/[slug]/`, `apps/web/features/cms/`.
  - **Depends on:** P4-FE-07; backend CMS pages resource.
  - **Done when:** a page published in the admin panel appears at its URL and updates after an edit.
  - **Tests:** Playwright — a published page renders; a draft is 404; an edit plus revalidation shows the
    new text; a reserved slug is never served by this route; metadata comes from the page's SEO fields.
  - **Plan change (P4-PL-01, 2026-12-16):** `RESERVED_SLUGS` moves to `@zappyo/validation` (decision 0025 point 4) with a test that every first-level folder of `apps/web/app` is reserved (today only the count is tested). `contact-us` and `submit-game` are reserved, so they cannot be CMS pages; they stay `404` until Phase 6, and no seeded menu links to them (P4-BE-11 note). The seeded policy page slugs match the footer links.
  - **Note from P4-AD-09 (2026-12-16):** the admin panel's Preview opens `{website}/preview/pages/{pageId}?token=` (`publicPaths.previewPage` in `@zappyo/validation`; the blog post editor will open `publicPaths.previewBlogPost`). Build those two routes here and in P4-FE-09: read `GET /v1/preview/pages/{pageId}?token=` (or the post route) with `no-store`, render the page as the public route does with a visible "Preview" banner and `noindex`, and show a plain expired-link page on `403` or `400`. See kyp/frontend/routing-and-rendering.md section 3 (Content).
  - **Built (2026-12-16):** `services/pages.service.ts`: `getPage` (`GET /v1/pages/{slug}` through `readItemBySlug`, tags `page:{slug}` and `seo`, the item lifetime) and `getPagePreview` (`GET /v1/preview/pages/{pageId}?token=`, `no-store`; a `403` or `400`, or no token, is `expired`; a `404` or an id that is not a v7 id is `not-found`). `features/cms/`: `CmsPage` (breadcrumb, `h1`, "Last updated" with a `<time>`, `RichText`), `PreviewBanner`, `ExpiredPreview`, `pageTextDescription` (the start of the text, for a missing description) and `previewNotice`. Routes: `app/(content)/[slug]/page.tsx` (a reserved slug is a 404 without an API call; a page the public cannot see goes through `redirectOrNotFound`, so P4-FE-06 now covers first-level paths; metadata from the page's `seo` block; `BreadcrumbList` JSON-LD with the nonce) and `app/preview/pages/[pageId]/page.tsx` (the same view under the Preview banner naming the status, `noindex, nofollow`, no canonical). The reserved-slug test in `lib/routes.test.ts` now allows exactly one dynamic first-level folder, `[slug]`. `tests/support/cache-refresh.ts` gains `revalidateWebsiteTags` for tags the API does not cache in Redis.
  - **Tests (passed, 2026-12-16):** unit — `pages.service.test.ts` (5: the slug read with its tags; `null` for a 404 and for a non-slug without an API call; the preview read with the token and `no-store`; expired for `403`, `400` and no token; not found for `404` and a non-id), `features/cms/lib/page-text.test.ts` (2), `app/(content)/[slug]/page.test.tsx` (5: breadcrumb, title, `<time>`, heading anchor and `BreadcrumbList` with the nonce; metadata from the SEO values; a reserved slug is 404 with no API call; a hidden page asks for a redirect then is 404; an old address redirects), `app/preview/pages/[pageId]/page.test.tsx` (4: the banner with the status and the page; the expired page; 404 for a deleted page; `noindex, nofollow` with no canonical), `lib/routes.test.ts` (39). Playwright `tests/cms-pages.spec.ts` (Desktop Chromium, 5): a published page renders with breadcrumb, title, date, heading anchor, title, description, canonical and `BreadcrumbList`; a draft is 404; an edit shows only after `page:{slug}` is refreshed; `/admin`, `/api`, `/preview` and `/internal` are 404 while `/new-games` is 200; a refused preview token shows the expired page with `noindex` and hides the draft, and a non-id is 404. Not run here: a preview opened with a real token from the admin panel (it needs a signed-in admin; it is part of the P4-AD-17 end-to-end suite).

- [x] **P4-FE-09 — Blog**
  - **Do:** Build `/blog` (paginated cards with image, title, excerpt, date, reading time),
    `/blog/{slug}` (featured image, author, dates, reading time, table of contents from headings,
    `RichText`, related posts, links to games and categories), and `/blog/category/{slug}`.
  - **Where:** `apps/web/app/(content)/blog/`, `apps/web/features/blog/`.
  - **Depends on:** P4-FE-07; backend blog resources.
  - **Done when:** a post published in the admin panel is readable, linked from the list, and in the
    sitemap.
  - **Tests:** unit — table of contents from headings; reading time comes from the API, not recomputed.
    Playwright — list pagination; post renders; scheduled or draft post is 404; category page lists its
    posts; `BlogPosting` JSON-LD present; axe passes.
  - **Plan change (P4-PL-01, 2026-12-16):** `routes.blog`, `routes.blogPost` and `routes.blogCategory` exist. Add the `blog-category:{slug}` tag (P4-BE-13 note). Post anchors come from `headingAnchor`, as the API's table of contents does.
  - **Note from P4-BE-08 (2026-12-16):** the API is built: `GET /v1/blog/posts?category=&tag=&page=` (cards, newest first), `GET /v1/blog/posts/{slug}` (`PublicBlogPostSchema`: `tableOfContents`, author `bio` and `avatarUrl`, up to three `relatedPosts`, the `seo` block), `GET /v1/blog/categories` (only categories with a published post) and `GET /v1/blog/categories/{slug}` (any category, `postsCount` may be 0), and `GET /v1/preview/blog/posts/{postId}?token=`. The API refreshes `blog-category:{slug}` and `blog`; tag the post page with `blog-post:{slug}` and `blog`, the category page with `blog-category:{slug}` and `blog`.
  - **Built (2026-12-16):** `services/blog.service.ts`: `listBlogPosts` (twelve a page, tag `blog`, plus `blog-category:{slug}` for a category's list), `listBlogCategories`, `getBlogPost` (a reserved second-level word such as `category` is `null` with no API call; tags `blog-post:{slug}`, `blog`, `seo`; the item lifetime), `getBlogCategory` and `getBlogPostPreview`. The page and post previews now share `services/content-preview.ts` (`readContentPreview`: item, expired or not found). `features/blog/`: `PostCard` and `PostGrid` (image, category, title, excerpt, date, reading time), `BlogListPage` (breadcrumb, banner, category chips with the current one marked, the cards or the empty state, page links; a page past the last is a 404), `BlogPostView` (category link, title, excerpt, "By" author, published and, when changed on a later day, updated dates, the API's reading time, featured image, "On this page" from the API's `tableOfContents` beside the text on wide screens, `RichText`, tags, the author box and related posts) and `PostImage` (`next/image` with the media loader). Routes: `app/(content)/blog/page.tsx` (the `blog` fixed page's SEO values), `blog/[slug]/page.tsx` (the post's `seo` block, shared as an article with its times and image; `BlogPosting` and `BreadcrumbList` JSON-LD with the nonce, each behind its switch; a hidden post goes through `redirectOrNotFound`), `blog/category/[slug]/page.tsx` (the category's name and description; not indexed while it has no post; `BreadcrumbList`) and `app/preview/blog/posts/[postId]/page.tsx` (the same view under the Preview banner, `noindex, nofollow`). `previewNotice` now names a page or a post. Tags on a post are plain labels: there is no blog tag page.
  - **Tests (passed, 2026-12-16):** unit — `features/blog/lib/post-text.test.ts` (3: the reading time label, the breadcrumbs, when the update date shows), `blog-post-view.test.tsx` (5: every "On this page" link lands on the heading `RichText` draws, with the anchor `headingAnchor` gives; no list under two headings; the reading time is the API's even for a long text; author, dates, tags, author box, related posts and category link; what a post lacks is left out), `blog-list-page.test.tsx` (3), `services/blog.service.test.ts` (8: paths, queries and tags of each read; `null` for a hidden post, a non-slug and `category` with one API call; the preview's token, `no-store`, expired and not found), route tests for `/blog` (3: the page asked for, previous and next links, 404 past the last, page 2's canonical), `/blog/{slug}` (5: the view and both JSON-LD types with the nonce; a switched-off type left out; article metadata; 404 after the redirect check; an old address redirects), `/blog/category/{slug}` (3, with `noindex` for an empty category) and the preview (3). Web unit: 113 files, 573 tests. Playwright `tests/blog.spec.ts` (Desktop Chromium, 5): thirteen posts in a category page as twelve then one, newest first, with the reading time, and page 3 is 404; `/blog` links the newest post and the category; a published post shows the author, reading time, author box and three "On this page" links that land on their headings, with `BlogPosting` naming the title and author, `og:type` `article` and its canonical; it is listed in the blog sitemap; a draft and a scheduled post are 404, as is an unknown category; axe passes on `/blog`, a category and a post. `cms-pages.spec.ts`, `redirects.spec.ts` and `sitemaps.spec.ts` pass again. Not run here: a post previewed with a real token from the admin panel (P4-AD-17).

- [x] **P4-FE-10 — FAQ page and FAQ blocks**
  - **Do:** Build `/faq` with grouped global FAQs using `FaqItem`. Make sure game and category FAQ blocks
    read their questions from the API in the configured order and visibility. Add `FAQPage` JSON-LD where
    the per-page switch allows it.
  - **Where:** `apps/web/app/(content)/faq/`, `apps/web/features/faq/`.
  - **Depends on:** backend FAQ resources; P4-FE-03.
  - **Done when:** FAQ groups, order and visibility follow the admin panel.
  - **Tests:** component — groups and order; hidden questions absent. Playwright — open and close with the
    keyboard; JSON-LD matches the visible questions exactly.
  - **Plan change (P3-PL-05 review, 2026-12-16):** the game page's info panel and the category page's "About + FAQ" panel (P3-FE) show no FAQ yet; this step adds their FAQ halves from the API.
  - **Plan change (P4-PL-01, 2026-12-16):** `FaqItem` exists in `@zappyo/ui` (native `<details>`, used only in the gallery); answers render through `RichText`. The game's FAQ goes in `game-info-panel.tsx`, the category's in its `ContentPanel` (`category/[slug]/page.tsx`). Game and category FAQ changes refresh the `game:`/`category:` tags; `faqs` is the global FAQ page only.
  - **Note from P4-BE-10 (2026-12-16):** `GET /v1/faqs?scope=GLOBAL` (and `DEVELOPER` for `/submit-game`) answers `{ data: [{ title, faqs: [{ question, answerHtml }] }] }` (`PublicFaqGroupSchema`): only visible groups with a visible question, in order. The game and category answers carry the same list as `faqs` (`[]` in an answer cached before the field existed). The `faqs` tag is refreshed by global and developer groups only.
  - **Built (2026-12-16):** `services/faqs.service.ts` (`listFaqGroups(scope)`, tag `faqs`, the list lifetime). `features/faq/`: `FaqGroups` (each group's title, then its questions as `FaqItem`s with the answers through `RichText`; the order and what shows are the API's, nothing is sorted or hidden on the website; a page block with one group leaves its title out) and `faqCount`. `app/(content)/faq/page.tsx`: breadcrumb, a neutral `ListBanner`, the `GLOBAL` groups in a 720px column or the empty state; metadata from the `faq` fixed page's SEO values; `FAQPage` (from the same groups, so it lists exactly the shown questions) and `BreadcrumbList` JSON-LD, each behind the fixed page's switch. The game page's `GameInfoPanel` shows an "FAQ" block after the pills, and the game page adds `FAQPage` behind the game's switch. The category page's panel is now "About + FAQ": the description and the FAQ in the `ContentPanel`'s two columns, either alone when the other is empty, with `FAQPage` behind the category's switch.
  - **Tests (passed, 2026-12-16):** component — `features/faq/components/faq-groups.test.tsx` (3: groups and questions in the API's order; answers through `RichText`, closed until opened; a question the API left out never appears, and titles can be left out), `game-info-panel.test.tsx` (2 new: the FAQ block with titles only for several groups; none without questions), the category page (2 new: the FAQ beside the About text with `FAQPage` naming the same question; the FAQ alone without a description). Unit — `services/faqs.service.test.ts` (path, scope and tag), `app/(content)/faq/page.test.tsx` (3: groups, `FAQPage` with exactly the shown questions and answers, `BreadcrumbList`; the empty state with no `FAQPage`; the fixed page's switch turns `FAQPage` off, metadata from its values). Web unit: 116 files, 584 tests. Playwright `tests/faq.spec.ts` (Desktop Chromium, 2): `/faq` shows two visible groups in their order, three visible questions in order, no hidden question and no hidden group; the `FAQPage` questions equal the shown ones exactly; a question opens with Enter and closes with Space from the keyboard. A category's FAQ shows beside its About text without its hidden question, and its `FAQPage` lists the one shown question. `category.spec.ts` (including its screenshots and axe) and `structured-data.spec.ts` pass again; in `game-page-content.spec.ts` only the known sandbox-only screenshot differs (the same 8,767 pixels as on the base commit).

### Navigation

- [x] **P4-FE-11 — Fully dynamic navigation and footer**
  - **Do:** Make header menu, sidebar menu, sidebar categories and footer sections come entirely from the
    navigation resource: internal and external links, order, visibility, icons from the allowed list,
    social links. External links get safe `rel` values. Remove any seed fallback left from Phase 1.
  - **Where:** `apps/web/features/navigation/`.
  - **Depends on:** backend navigation resources.
  - **Done when:** an admin can add, reorder, hide and remove links with no code change.
  - **Tests:** component — internal vs external link rendering; hidden items absent; unknown icon falls
    back safely. Playwright — change a menu in the API, call revalidation, see the change in header,
    sidebar and footer.

  - **Plan change (P3-PL-05 review, 2026-12-16):** the sidebar's "Categories" group already comes from the API (P3-FE-06). The main links and the footer columns are `DEFAULT_NAVIGATION` (`features/navigation/lib/default-navigation.ts`), drawn through the `SiteNavigation` shape in `lib/navigation.ts`; map the navigation resource into that shape and delete the default.
  - **Plan change (P4-PL-01, 2026-12-16):** `SiteNavigation` today has `main`, `footer` and `categories`; add header links and social links, and an external flag that gives `target`/`rel` (the footer draws every link with `next/link`). The sidebar's Categories group stays from the catalogue (P4-BE-11 note), so "entirely from the navigation resource" means every link except that group. Read navigation under the `navigation` tag; if the API fails, the shell draws no menus rather than a coded default (and logs it), and the test covers it.
  - **Note (P4-BE-11 built, 2026-12-16):** `GET /v1/navigation` answers `PublicNavigation` from `@zappyo/validation`: `{ header, main, footer: [{ title, links }], social }`, each link `{ label, href, icon, opensNewTab }`. `href` is a site path or an `https` address (an external link is one that does not start with `/`); `icon` is one of `NAVIGATION_ICON_NAMES`, the same list as `NAV_ICONS` (`features/navigation/lib/nav-icon-names.test.ts`), or `null`. Hidden items and links to hidden pages, categories and collections are already left out, and footer sections with no link are dropped. The seeded menus equal `DEFAULT_NAVIGATION` except that About us and the legal links appear only once those pages are published.
  - **Built (2026-12-16):** `services/navigation.service.ts` (`getNavigation`: `GET /v1/navigation` under the `navigation` tag with the list lifetime; its schema is `PublicNavigationSchema` with `icon` read as any text, so an icon the API knows before the website does shows no icon instead of failing the whole answer). `features/navigation/lib/load-navigation.ts`: `navigationLinkFrom` (an icon outside `NAV_ICONS` is left out; `isExternal` for an `href` that is not a site path), `siteMenusFrom`, `loadMenus` (when the API cannot answer: `NO_MENUS` and a `logServerWarning`) and `loadSiteNavigation` (the menus and the sidebar categories together, read by the root layout). `SiteNavigation` gains `header` and `social`, and each link `isExternal` and `opensNewTab`; `menuLinkAttributes` gives a link to another site `rel="noopener noreferrer"` (admin links, so no `nofollow`, frontend conventions section 6) and `target="_blank"` only when the admin chose it. `MenuLink` draws a site path with `next/link` and another site's address as a plain `<a>`; the sidebar, the new `HeaderNav` (in the header from 640px, at most a third of the row; in the phone drawer under the main links) and the footer (columns, and the social links under the tagline) all use it. `DEFAULT_NAVIGATION` is deleted. `Organization.sameAs` lists the social menu's https addresses (`socialProfilesFrom` in `loadSiteSeo`). The browser tests that change every page now run in a project of their own, "Site-wide Chromium" (`tests/site-wide/`, one worker, after "Accounts Chromium"; added to CI). `tests/shell.spec.ts` checks the footer columns against the API's menus instead of fixed ones.
  - **Tests (passed, 2026-12-16):** unit — `load-navigation.test.ts` (5: site path or other site, known and unknown icons, every menu mapped in order, no menus and a warning when the API fails, menus joined with the categories), `navigation.test.ts` (3 new, `menuLinkAttributes`: no attributes for a site link, `rel` for another site and `target` only when asked), `navigation.service.test.ts` (3: the `navigation` tag and one-hour lifetime, an unknown icon kept, an API failure passed on), `load-site-seo.test.ts` (2 new: `sameAs` from the social menu's https addresses; none when the API fails). Component — `menus.test.tsx` (6: the footer draws exactly the given columns in order, a safe `rel` and a new tab only when asked, the social links, the brand column alone without menus; `HeaderNav` marks the current page and draws nothing without links) and `sidebar.test.tsx` (an outside link with `rel`, `target` and never `aria-current`; an empty icon square; the drawer lists the header links). Hidden items never reach the website (the API leaves them out, P4-BE-11); the browser test checks it. Playwright `tests/site-wide/navigation.spec.ts` (Site-wide Chromium, 2 tests): menus added in each place appear after a `navigation` refresh (header, sidebar in order with the hidden item left out and an unknown icon drawn as an empty square, a footer column, the social link, `rel` and `target`, `sameAs`); a reorder and an item shown again follow; a hidden footer menu and removed menus leave every place. `tests/shell.spec.ts` and `tests/gallery.spec.ts` (Desktop Chromium): all pass except the six gallery screenshots, whose footer changed on purpose (see Blocked items).

- [ ] **P4-FE-12 — Breadcrumbs and internal links**
  - **Do:** Put `Breadcrumb` with matching `BreadcrumbList` on every page below home. Write a script that
    crawls the running site from the home page and reports broken internal links, pages that are
    unreachable by links, and pages with a missing title or description.
  - **Where:** all routes, `apps/web/tests/seo/`, `scripts/`.
  - **Depends on:** P4-FE-03.
  - **Done when:** the crawl of the seeded site reports zero broken links and every published game is
    reachable.
  - **Tests:** Playwright/crawl — zero broken internal links; every seeded published game reachable by
    plain links; every crawled page has one `h1`, a title and a description.
  - **Plan change (P3-PL-05 review, 2026-12-16):** `Breadcrumb` already appears on the game, category, tag, collection, list and personal pages (Phase 3); this step adds the matching `BreadcrumbList` and the crawl script.
  - **Plan change (P4-PL-01, 2026-12-16):** `Breadcrumb` is missing on login, register, account, forgot-password, reset-password and verify-email; add it (with `BreadcrumbList`) or leave them out of the crawl's rule as personal pages. Personal pages, search and the 404 get a description in P4-FE-01. The crawl script goes in `apps/web/tests/seo/`; until Phase 6, links to `/contact-us` and `/submit-game` are not in seeded menus, and the homepage developer block (`homepage-sections.tsx`, `DEVELOPER_CTA`) links to `/submit-game`, so the crawl lists that one path as a known Phase 6 gap instead of failing.

### System

- [x] **P4-FE-13 — Maintenance page**
  - **Do:** When maintenance mode is on in settings, answer visitor pages with `503`, `Retry-After` and a
    simple branded page that needs no data. Keep `/internal/health` working.
  - **Where:** `apps/web/proxy.ts`, `apps/web/app/`.
  - **Depends on:** backend settings.
  - **Done when:** turning the setting on and off switches the whole public site in one step.
  - **Tests:** Playwright — with the setting on, pages answer `503` with the header; health still `200`;
    off restores the site.
  - **Plan change (P4-PL-01, 2026-12-16):** the API part exists (P1-BE-21): `maintenance { isEnabled, message, retryAfterSeconds }` in `/v1/settings`, and visitor routes answer `503`. The website handles none of it today (a `503` from the API reaches `error.tsx`). The proxy already reads `/v1/settings` through an in-memory cache for the trusted domains; reuse it with a lifetime of at most 30 seconds for the maintenance check (decision 0025 point 5), exclude `/internal/*` from the check, answer with `Cache-Control: no-store`, and test that a `503` page is never cached.
  - **Built (2026-12-16):** `proxy.ts` reads the switch (`services/maintenance.service.ts`: `GET /v1/settings` with a two-second limit, never cached) through `createMaintenanceSource` (`lib/maintenance.ts`), an in-memory cache of 30 seconds built on `createSettingsSource` (`lib/settings-source.ts`), which the trusted-domains cache now uses too, each with its own lifetime. Until the API has answered the site is open; after that the last answer is kept while the API cannot be read. When the switch is on, every path the proxy sees except `/internal/*` and the page's logo answers `maintenanceAnswer`: `503`, `Retry-After` from the setting, `Cache-Control: no-store`, `text/html`, the request's CSP, and `maintenancePageHtml` (`lib/maintenance-page.ts`: the built-in logo, the site name, the admin's message or a default, all escaped; the dark theme's colours from `lib/tokens/maintenance-colors.ts`; system fonts; one `<style>` with the nonce; no script). The page is written by the proxy because every Next.js page renders in the root layout, which reads the closed API, and cannot choose its status ([FE-0028](../decisions/FE-0028-maintenance-page-written-by-the-proxy.md)). The browser test runs in "Site-wide Chromium" (P4-FE-11), with `readMaintenanceSettings` and `storeMaintenanceSettings` in `tests/support/backend-state.ts`.
  - **Tests (passed, 2026-12-16):** unit — `lib/maintenance.test.ts` (8: the switch read at most every 30 seconds; open while the API has never answered and the last answer kept after; only `/internal/*` and the logo stay open; the `503` headers; the page's logo, title, message and nonce, no script or outside address; the default message; escaping; the colours equal the dark tokens in `tokens.css`), `services/maintenance.service.test.ts` (2), `proxy.test.ts` (4: pages pass with their policy while off; `/`, a game page and `robots.txt` get the `503` page with `Retry-After`, `no-store` and the policy's nonce on its style; `/internal/health`, `/internal/revalidate` and the logo pass; an unreadable switch keeps the site open), and the existing trusted-domains cache tests on the shared source. Playwright `tests/site-wide/maintenance.spec.ts` (Site-wide Chromium): with the setting stored on, `/`, `/games`, `/new-games`, `/robots.txt` and an unknown path answer `503` with `Retry-After: 120`, `Cache-Control: no-store` and the message within 30 seconds, `/internal/health` stays `200`, the browser shows the page with its logo and style; stored off, the site answers `200` again; the stored setting is put back in `afterAll` whatever happens. Desktop Chromium `security-headers`, `health`, `system-pages`, `sitemaps` and `shell` specs pass with the new proxy.

- [ ] **P4-FE-14 — Revalidation coverage check**
  - **Do:** For each content type (game, category, tag, collection, CMS page, blog post, FAQ, navigation,
    settings, SEO settings, homepage sections), confirm that an admin change refreshes exactly the pages
    that show it. Fix missing tags. Record the final mapping.
  - **Where:** `apps/web/lib/cache-tags.ts`, services.
  - **Depends on:** all steps above.
  - **Done when:** no admin change needs a manual cache clear or a rebuild to appear.
  - **Tests:** Playwright — one test per content type: change through the API, wait for revalidation,
    assert the page changed and an unrelated page did not re-render.
  - **Plan change (P3-PL-05 review, 2026-12-16):** cache tags are defined once in `@zappyo/validation` (`cacheTags`, re-exported by `apps/web/lib/cache-tags.ts`); the API refreshes them through its cache invalidator and the worker's `revalidate-web-cache` job (BE-0018), proved end to end by `tests/e2e/public-site/cache-refresh.spec.ts` (P3-PL-02). Extend that test to the new content types.
  - **Plan change (P4-PL-01, 2026-12-16):** `apps/web/tests/support/cache-refresh.ts` maps only home, categories and games: extend it. Navigation is read under the `navigation` tag from P4-FE-11. The proxy's settings cache is not tag-driven (P4-FE-13 note), so the maintenance switch is checked by time, not by tag.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Metadata builders, canonical and indexing rules, JSON-LD, sitemap building, robots rules, rich text sanitising, table of contents | Vitest |
| Component | `RichText`, FAQ groups, navigation rendering | Vitest + Testing Library |
| End-to-end | Tags in the HTML, sitemap and robots, redirects, CMS pages, blog, FAQ, dynamic navigation, maintenance mode, revalidation per content type, internal link crawl | Playwright |
| Manual checks | Schema.org validator and Rich Results test on sample pages; view-source check that content is in the HTML | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] The checklist in section 13 of [../seo.md](../seo.md) is true for every public route.
- [ ] kyp docs updated (see below).

## Docs to update when this plan is finished

- [../seo.md](../seo.md) — final title patterns, structured data fields, sitemap names.
- [../routing-and-rendering.md](../routing-and-rendering.md) — content routes, tags, redirect handling.
- [../security.md](../security.md) — the final rich text allow-list.
- [../ui-ux-design-system.md](../ui-ux-design-system.md) — `RichText` and blog components.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P4-FE-11 screenshots: the gallery images (`tests/gallery.spec.ts`, Desktop and Phone Chromium) | A CI run. The footer now draws the seeded menus (Games; Company with Blog only while About us is a draft; no Legal column while the policy pages are drafts) instead of the coded default, so the full-page gallery images change on purpose (the page is 31 pixels shorter). Approved images come from CI's Chromium (testing.md section 6): take them from the "Print the drawn screenshots" step and commit them. The shell images (404 page, no footer in view) did not change on Desktop Chromium. | 2026-12-16 |
| P4-FE-03 manual validation: one game, one category, one blog post and the home page in the Schema.org validator and Google's Rich Results test | The owner (or a person with a browser): both tools are run by Google and answer automated requests from the build environment with a bot check. Paste the page's address (once deployed) or its JSON-LD into each tool and note the result in the change log. The blog post waits for P4-FE-09. Known in advance: a game below the vote minimum has no `aggregateRating`, so Google's "Software app" rich result reports it as not eligible; that is correct (no invented ratings). | 2026-12-16 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | `middleware.ts` renamed to `proxy.ts` in the steps (the Next.js 16 name; the file exists since P1-FE-10). |
| 2026-12-16 | Notes from the Phase 3 review (P3-PL-05) on P4-FE-01, 02, 07, 10, 11, 12 and 14: what Phase 3 already built (metadata, robots helper, rich-text renderer, breadcrumbs, sidebar categories, cache tags) and where. |
| 2026-12-16 | **Reviewed at phase start (P4-PL-01).** Notes on every step: what exists (metadata, robots helper, rich-text renderer, breadcrumbs, `FaqItem`, routes), dynamic sitemap and robots handlers, indexing in tests, icons through the builder, upper-case redirects only, the maintenance check in the proxy, and decision 0025. The Phase 3 note to move the renderer to `features/cms/` is withdrawn. |
| 2026-12-16 | Note from P4-BE-02 on P4-FE-01: where the API's final `seo` values come from, the `seo` tag the four page fetchers must add, and the shared `publicPaths`. |
| 2026-12-16 | Note on P4-FE-06: the redirect lookup's shape from P4-BE-03. |
| 2026-12-16 | Note on P4-FE-04: the sitemap and robots data shapes from P4-BE-04. |
| 2026-12-16 | P4-FE-01 and P4-FE-02 done: metadata builders in `features/seo`, the canonical and indexing rules, icons in `public/` with the 192 and 512 icons, the default social image and the web manifest. |
| 2026-12-16 | P4-FE-03 built and tested (JSON-LD builders, serializer, site-wide, game and category structured data); its manual validation in the two online tools is blocked and waits for the owner. |
| 2026-12-16 | P4-FE-04 and P4-FE-05 done: the sitemap index and child files, and `robots.txt` as a route handler (so it can answer `503`). |
| 2026-12-16 | P4-AD-09 note on P4-FE-08: build the preview routes `/preview/pages/{pageId}` and `/preview/blog/posts/{postId}` that the admin panel opens. |
| 2026-12-16 | P4-FE-06 done: one-hop redirects for moved game, category, tag and collection addresses and for upper-case addresses, read from the API's redirect lookup under the `seo` tag. |
| 2026-12-16 | P4-FE-07 done: heading anchors, scrolling tables and lazy images added to the shared `RichText` after sanitising, with the gallery's content page. |
| 2026-12-16 | P4-FE-08 done: CMS pages at `/{slug}` and the page preview route, with the redirect step for first-level paths. |
| 2026-12-16 | P4-FE-09 done: the blog list, category and post pages and the post preview, with `BlogPosting` JSON-LD; the page and post previews share one reader. |
| 2026-12-16 | P4-FE-10 done: the `/faq` page and the game and category FAQ blocks from the API, with `FAQPage` JSON-LD built from the same groups. |
| 2026-12-16 | P4-FE-11 done: the header, sidebar, footer and social menus come from `GET /v1/navigation` under the `navigation` tag, links to other sites get `rel="noopener noreferrer"`, `DEFAULT_NAVIGATION` is deleted, `Organization.sameAs` lists the social links, and the tests that change every page run in the new "Site-wide Chromium" project. The gallery screenshots wait for CI-drawn images (Blocked items). |
| 2026-12-16 | P4-FE-13 done: the proxy reads the maintenance switch at most every 30 seconds and answers visitor pages with its own branded `503` page (`Retry-After`, `no-store`); `/internal/*` stays open (FE-0028). |
