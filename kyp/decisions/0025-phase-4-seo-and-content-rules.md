# 0025 — Phase 4 rules for SEO data, content permissions and shared paths

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P4-PL-01, the review of the Phase 4 plans against the code of Phases 1–3) |
| **Affects** | The four Phase 4 plans; [backend/database-design.md](../backend/database-design.md) section 8, [backend/api-design.md](../backend/api-design.md) (seo, pages, blog, faqs, navigation, preview), [frontend/seo.md](../frontend/seo.md), [adminpanel/roles-and-permissions.md](../adminpanel/roles-and-permissions.md) |

## Context

The Phase 4 plans were written before Phases 1–3 were built. Reviewing them against the code showed
choices the plans leave open or make in two places at once:

- `is_indexable` already exists on categories, tags and collections (and is public), while the planned
  `seo_metadata` table has its own `is_indexable`. Games have neither.
- The roles say SEO fields on games, pages and posts are saved with `seo.manage` **or** the item's own edit
  permission, but the editors of collections, pages and posts open only with their own permission, so an SEO
  Manager could not reach them. The same holds for game and category FAQs and `faqs.manage`.
- Public paths (`/games/{slug}`, `/category/{slug}`, …) and the reserved first-level slugs exist only in the
  website, while the sitemap, redirects, navigation and the CMS slug rule in the API need the same list.
- Maintenance mode closes every visitor API route except `/v1/settings`, which would also close the new
  sitemap, robots, redirect, navigation and preview routes.
- The rich-text rules strip heading `id`s, so a table of contents built by the API has no anchors to point to.
- The plans place an analytics identifier in the Phase 4 SEO settings while Phase 7 owns analytics.

## Decision

1. **One home for "may search engines index this".** Every item that can be indexed has its own
   `is_indexable` column: categories, tags and collections keep theirs, and games, CMS pages and blog posts
   get one (default `true`). `seo_metadata` holds only the text and image overrides (meta title and
   description, canonical path, Open Graph title, description and image, structured-data switches) and has
   no `is_indexable`. Indexing rules for whole page types (search, empty or thin lists, tags with fewer than
   a minimum of published games) live in the `seo` settings group. The API returns `seo.isIndexable` as the
   result of both, so the website applies no rules of its own.
2. **SEO fields save through their own route**, `PUT /v1/admin/seo/metadata/{entityType}/{entityId}`, allowed
   for `seo.manage` or the item's own edit permission (`games.edit`, `categories.manage`, `tags.manage`,
   `collections.manage`, `pages.manage`, `blog.manage`). The check is in the service (the route is
   `authenticated`), as for the tag and media lists. The item's `is_indexable` and a game's social image
   save through the same route, so an SEO Manager never needs the item's own save.
3. **Editors open read-only for those who may change only part of them.** The editors of collections,
   pages and posts open for `seo.manage` with everything read-only except the SEO card; the game editor gets
   per-tab edit rights (the SEO tab with `seo.manage`). The same applies to FAQs: game and category FAQ
   groups save with `faqs.manage` or the host's edit permission, and `/faqs` lists the groups of every
   scope, so a Content Manager edits a game's or a category's FAQs there without opening its editor.
4. **Shared paths and reserved slugs live in `@zappyo/validation`**: `publicPaths` (one function per public
   route) and `RESERVED_SLUGS` (the website's 23 plus `admin` and `preview`; blog post slugs may not be
   `category` or `page`). The website's `routes` and the API's sitemap, redirects and navigation use them,
   with a test that every first-level folder of `apps/web/app` is reserved.
5. **Maintenance mode keeps the new visitor routes closed.** While it is on, the website answers every
   visitor page with its maintenance page (`503`, `Retry-After`) before it would read them, and its
   `robots.txt` and sitemaps answer `503` too, which search engines treat as "come back later". The proxy
   reads the maintenance setting with a cache of at most 30 seconds, so a switch takes effect within that.
6. **Heading anchors come from one function.** `headingAnchor(text)` in `@zappyo/validation` turns a heading
   into its anchor (unique within the document). The API uses it for a post's table of contents; the
   website's renderer adds the same `id`s after sanitising. The rich-text allow-list does not change.
7. **No analytics identifier in Phase 4.** The `seo` settings group holds title templates, the default
   description and social image, the canonical origin, the Search Console verification value, trusted link
   hosts and the indexing rules. Analytics settings come with Phase 7.

## Why

- One column per item means one switch in the panel and one value in the API: two places would disagree.
- Saving SEO through its own route is what lets the SEO Manager role in roles-and-permissions.md work as
  written, without giving it the edit rights of games, pages or posts.
- The sitemap, redirects and navigation must produce exactly the URLs the website serves; one function per
  path is the only way to keep them equal.
- Opening the sitemap and robots routes during maintenance would let search engines index a site that is
  down; a `503` on both is the standard signal.
- Anchors computed in two places drift; one function used by both cannot.
- Phase 7 designs analytics; storing its identifier earlier would give it two homes.

## Other options

| Option | Why not |
|---|---|
| Keep `is_indexable` in `seo_metadata` and drop the item columns | The item columns are built, public and shown in three forms; moving them breaks Phase 2 and 3 code for no gain. |
| Give SEO Manager the edit permissions of every item | Lets it change titles, builds and content, which the role is meant not to do. |
| An "Edit SEO" dialog only in the SEO reports | Two ways to edit the same fields; the plans and screens.md already put the SEO card in each editor. |
| Allow heading `id`s in the rich-text rules | Admin-written ids can clash with the page's own ids and are an extra attack surface; computed anchors need neither. |

## Consequences

- P4-BE-01 adds `is_indexable` to `games`, `content_pages` and `blog_posts` and leaves it out of
  `seo_metadata`; database-design.md section 8 is updated in that step.
- P4-BE-02 builds the SEO metadata route with its permission rule; P4-AD-02 uses it.
- P4-BE-06 and P4-FE-08 use the shared `RESERVED_SLUGS`; the website's copy goes.
- P4-FE-13 reads the maintenance setting in the proxy with the shorter cache.
- The media library list allows `seo.manage`, `pages.manage`, `blog.manage` and `faqs.manage` too, so every
  form with a media picker can open it.
