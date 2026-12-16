# Phase 4 — SEO and CMS · Frontend

| | |
|---|---|
| **Status** | Not started |
| **Area** | Frontend |
| **Depends on** | Frontend Phase 3 done. Backend Phase 4: SEO fields and settings, sitemap data, redirects, CMS pages, blog, FAQs, navigation menus, and revalidation calls for each. |
| **Last updated** | 2026-12-04 |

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

- [ ] **P4-FE-01 — Metadata builders**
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
- [ ] **P4-FE-02 — Canonical and robots rules**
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

### Crawling

- [ ] **P4-FE-04 — Sitemaps**
  - **Do:** Build `/sitemap.xml` (index) and `/sitemaps/{name}.xml` children for games (split every 5,000
    URLs), categories, tags, collections, pages and blog, from the sitemap resource. Only published and
    indexable URLs, real `lastmod`, image entries for games. Cache with tags.
  - **Where:** `apps/web/app/sitemap.xml/`, `apps/web/app/sitemaps/[name]/`, `apps/web/features/seo/`.
  - **Depends on:** P4-FE-02; backend sitemap resource.
  - **Done when:** the sitemap validates and changes after publish, unpublish, delete and slug change.
  - **Tests:** unit — splitting at the limit; `noindex` and unpublished items excluded; XML escaping.
    Playwright — index lists the children; a newly published game appears after revalidation; an
    unpublished one disappears; a changed slug shows the new URL only.

- [ ] **P4-FE-05 — robots.txt**
  - **Do:** Build `app/robots.ts` from SEO settings with the default disallow list and the sitemap link.
    Disallow everything outside production.
  - **Where:** `apps/web/app/robots.ts`.
  - **Depends on:** backend SEO settings.
  - **Done when:** `/robots.txt` reflects the admin's rules.
  - **Tests:** unit — default rules; custom rules; non-production disallows all. Playwright — the file is
    served as text and links the sitemap index.

- [ ] **P4-FE-06 — Redirects for changed slugs**
  - **Do:** On "not found" for a content route, ask the API for a redirect for that path and answer with
    a permanent redirect when one exists. Also redirect upper-case paths and trailing slashes to the clean
    URL. Cache lookups with the `seo` tag.
  - **Where:** `apps/web/features/seo/redirects.ts`, `apps/web/proxy.ts` (Next.js 16 name for middleware) or the not-found path.
  - **Depends on:** backend redirects resource.
  - **Done when:** an old game, category or page URL lands on the new one in a single hop.
  - **Tests:** Playwright — change a slug in the API, the old URL answers with a permanent redirect to the
    new URL; an admin-made redirect works; no redirect chain; an unknown path is still a 404.

### Content pages

- [ ] **P4-FE-07 — Rich text renderer**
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
- [ ] **P4-FE-08 — CMS pages**
  - **Do:** Build the catch-all `/{slug}` route for published CMS pages (About, Privacy Policy, Terms,
    Cookie Policy, and so on) with breadcrumb, title, last-updated date and `RichText`. Reserved slugs
    never reach it. Unpublished or scheduled pages are 404.
  - **Where:** `apps/web/app/(content)/[slug]/`, `apps/web/features/cms/`.
  - **Depends on:** P4-FE-07; backend CMS pages resource.
  - **Done when:** a page published in the admin panel appears at its URL and updates after an edit.
  - **Tests:** Playwright — a published page renders; a draft is 404; an edit plus revalidation shows the
    new text; a reserved slug is never served by this route; metadata comes from the page's SEO fields.

- [ ] **P4-FE-09 — Blog**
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

- [ ] **P4-FE-10 — FAQ page and FAQ blocks**
  - **Do:** Build `/faq` with grouped global FAQs using `FaqItem`. Make sure game and category FAQ blocks
    read their questions from the API in the configured order and visibility. Add `FAQPage` JSON-LD where
    the per-page switch allows it.
  - **Where:** `apps/web/app/(content)/faq/`, `apps/web/features/faq/`.
  - **Depends on:** backend FAQ resources; P4-FE-03.
  - **Done when:** FAQ groups, order and visibility follow the admin panel.
  - **Tests:** component — groups and order; hidden questions absent. Playwright — open and close with the
    keyboard; JSON-LD matches the visible questions exactly.
  - **Plan change (P3-PL-05 review, 2026-12-16):** the game page's info panel and the category page's "About + FAQ" panel (P3-FE) show no FAQ yet; this step adds their FAQ halves from the API.

### Navigation

- [ ] **P4-FE-11 — Fully dynamic navigation and footer**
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

### System

- [ ] **P4-FE-13 — Maintenance page**
  - **Do:** When maintenance mode is on in settings, answer visitor pages with `503`, `Retry-After` and a
    simple branded page that needs no data. Keep `/internal/health` working.
  - **Where:** `apps/web/proxy.ts`, `apps/web/app/`.
  - **Depends on:** backend settings.
  - **Done when:** turning the setting on and off switches the whole public site in one step.
  - **Tests:** Playwright — with the setting on, pages answer `503` with the header; health still `200`;
    off restores the site.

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
| — | — | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | `middleware.ts` renamed to `proxy.ts` in the steps (the Next.js 16 name; the file exists since P1-FE-10). |
| 2026-12-16 | Notes from the Phase 3 review (P3-PL-05) on P4-FE-01, 02, 07, 10, 11, 12 and 14: what Phase 3 already built (metadata, robots helper, rich-text renderer, breadcrumbs, sidebar categories, cache tags) and where. |
