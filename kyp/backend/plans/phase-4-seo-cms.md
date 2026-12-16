# Phase 4 — SEO and CMS · Backend

| | |
|---|---|
| **Status** | Not started |
| **Area** | Backend |
| **Depends on** | Backend Phase 3 done; platform steps P4-PL-01 and P4-PL-02 in [../../plans/phase-4-seo-cms.md](../../plans/phase-4-seo-cms.md) (plan review, shared rich-text safety test set) |
| **Last updated** | 2026-12-06 |

## Goal

Admins can manage everything search engines and readers see without code changes: SEO defaults and per-page
overrides, redirects, sitemap and robots data, CMS pages, a full blog, FAQs, and header, sidebar and footer
menus. Content has drafts, previews, scheduling and revision history.

## Read first

- [../api-design.md](../api-design.md) (seo, pages, blogs, faqs, navigation), [../database-design.md](../database-design.md) (section 8)
- [../security.md](../security.md) (section 1, rich text), [../caching.md](../caching.md) (sections 5, 6)
- [../../frontend/seo.md](../../frontend/seo.md) — what the website needs from these endpoints
- Spec sections 13 and 15 in the original spec (kept in `kyp/reference/`)

## In scope / Out of scope

- **In:** SEO settings, per-page metadata, redirects (manual and automatic on slug change), sitemap data,
  robots rules, SEO reports, CMS pages with revisions, content preview tokens, blog (posts, categories,
  tags, authors), FAQs for every scope, navigation menus, scheduled publishing for content, policy page
  templates, cache tags for all of it.
- **Out:** rendering metadata, JSON-LD, sitemap XML and robots.txt (the website does that from our data);
  the rich-text editor (admin panel); ads (Phase 5).

## Steps

### Schema

- [ ] **P4-BE-01 — Tables for content and SEO**
  - **Do:** Migration for `seo_metadata`, `url_redirects`, `content_pages`, `content_revisions`,
    `blog_posts`, `blog_categories`, `blog_tags`, `blog_post_tags`, `blog_post_related`, `blog_authors`,
    `faq_groups`, `faqs`, `navigation_menus`, `navigation_items`. Blog `search_vector` and GIN index.
  - **Where:** `packages/database/prisma/`.
  - **Depends on:** P3-BE-01.
  - **Done when:** schema and [../database-design.md](../database-design.md) agree.
  - **Tests:** integration — `from_path` unique; FAQ group owner must match its scope; revision numbers
    unique per entity.

### SEO

- [ ] **P4-BE-02 — SEO settings and per-page metadata**
  - **Do:** The `seo` settings group (title templates, default description, default social image, canonical
    domain, verification codes, analytics id, default indexing rules). `seo_metadata` read and save per
    entity or static route. Add an `seo` block to public game, category, tag, collection, page and post
    responses: override merged over defaults, plus `isIndexable` and `canonicalPath`.
  - **Where:** `apps/api/src/modules/seo/`, public mappers of the affected modules.
  - **Depends on:** P4-BE-01, P1-BE-21.
  - **Done when:** the website gets final title, description, canonical and index flag without its own rules.
  - **Tests:** unit — merge of override over template; template variables filled; length warnings.
    Integration — override saved and returned; draft and hidden items never return SEO data publicly;
    `seo.manage` required; saving refreshes the right cache tag.
  - **Plan change (P2-BE-08):** the sanitiser gives every link to another site `nofollow` unless its host is
    on `trustedLinkHosts`, which is empty today. If the SEO settings should offer that list, add it to the
    `seo` group and pass it where `buildApp` creates the sanitiser; the stored HTML is cleaned on save, so
    say in the settings form that the change applies to content saved afterwards.

- [ ] **P4-BE-03 — Redirects**
  - **Do:** Admin CRUD with loop and chain refusal and path normalising. Automatic 301 when the slug of a
    published game, category, tag, collection, page or post changes, and when categories or tags are merged
    (same transaction). `GET /v1/seo/redirects/resolve` with hit counting done outside the request.
  - **Where:** `apps/api/src/modules/seo/redirects.*`; slug-change hooks in the affected services.
  - **Depends on:** P4-BE-01.
  - **Done when:** an old URL of a renamed game leads to the new one.
  - **Tests:** unit — loop and chain detection (A→B→A, A→B→C collapses to A→C). Integration — slug change
    creates the redirect in the same transaction; changing the slug back removes the loop; resolve returns
    target and status code; a redirect whose source is a live page is refused; misses are cached.
  - **Plan change (P2-BE-03):** the category hooks go in `merge` and `remove` of
    `apps/api/src/modules/categories/categories.service.ts`, inside their transaction. A delete with a target
    category redirects to that target too, like a merge. The tag hook goes in `merge` of
    `apps/api/src/modules/tags/tags.service.ts` (P2-BE-04).
  - **Plan change (P2-BE-09):** the game hook goes in `update` of
    `apps/api/src/modules/games/games.service.ts`, inside its transaction, when `slug` changes on a game
    that has been published (`publishedAt` set).

- [ ] **P4-BE-04 — Sitemap and robots data**
  - **Do:** `GET /v1/seo/sitemap` (types and counts for a sitemap index) and `GET /v1/seo/sitemap/{type}`
    (paginated entries with `path` and `lastModified`) for games, categories, tags, collections, pages and
    blog. Include only published **and** indexable items. `GET /v1/seo/robots` from settings; admin and game
    asset paths always disallowed.
  - **Where:** `apps/api/src/modules/seo/sitemap.*`, `robots.*`.
  - **Depends on:** P4-BE-02.
  - **Done when:** the entries change correctly after publish, unpublish, delete and slug change.
  - **Tests:** integration — each of those four changes is reflected; `noindex` items absent; empty and thin
    category and tag pages absent when their index flag is off; page size limit respected; query uses the
    index (checked with a few thousand rows).

  - **Plan change (P3-PL-05 review, 2026-12-16):** list published games with the public rule the public endpoints use (`PUBLIC_GAME_SQL` / `PUBLIC_GAME_WHERE` in `apps/api/src/modules/games/games.public-repository.ts`), so the sitemap never lists a game the site would not show.
- [ ] **P4-BE-05 — SEO reports**
  - **Do:** Missing-metadata report (published items with no title or description override and no usable
    default) and broken-internal-links report (links in content HTML that point to a path with no published
    item and no redirect), built by a background job and stored for reading.
  - **Where:** `apps/api/src/modules/seo/reports.*`, `apps/worker/src/maintenance/`.
  - **Depends on:** P4-BE-02, P4-BE-06, P4-BE-08.
  - **Done when:** an SEO manager can see what to fix.
  - **Tests:** integration — a page with a link to an unpublished game appears; fixing it clears it; the
    report job is idempotent.

### Content

- [ ] **P4-BE-06 — CMS pages and revisions**
  - **Do:** Admin CRUD, slug rules (reserved paths refused), editor JSON plus sanitised HTML, a revision on
    every save, restore a revision, publish, unpublish, header and footer visibility flags, stale-edit
    check. Public `GET /v1/pages/{slug}`.
  - **Where:** `apps/api/src/modules/pages/`; reuse `common/html/sanitize.ts`.
  - **Depends on:** P4-BE-01, P2-BE-08.
  - **Done when:** an admin can create a page, change it, and restore an earlier version.
  - **Tests:** integration — the shared hostile rich-text set (P4-PL-02) is stored harmless; revisions
    increase and restore works; reserved slugs (`games`, `category`, `api`, `blog`, …) refused; draft `404`
    publicly; stale edit `409`.

- [ ] **P4-BE-07 — Content preview tokens**
  - **Do:** Short-lived signed tokens for a draft page or post; `GET /v1/preview/pages/{pageId}` and
    `GET /v1/preview/blog/posts/{postId}` that accept only a valid token for that exact item.
  - **Where:** `apps/api/src/modules/pages/preview.*`, `modules/blogs/preview.*`.
  - **Depends on:** P4-BE-06, P1-BE-10.
  - **Done when:** the website can render a draft for the admin who asked, and for nobody else.
  - **Tests:** integration — valid token works; expired, wrong item and tampered tokens fail; responses are
    `no-store`.

- [ ] **P4-BE-08 — Blog**
  - **Do:** Posts (same draft, revision, publish and unpublish model as pages), blog categories, tags,
    authors, related posts (manual list, else same category), reading time and table of contents calculated
    on save, internal links to games and categories kept as normal links. Public list, detail and
    categories.
  - **Where:** `apps/api/src/modules/blogs/`.
  - **Depends on:** P4-BE-06.
  - **Done when:** all blog routes in [../api-design.md](../api-design.md) work.
  - **Tests:** unit — reading time; table of contents from headings (with stable anchors). Integration —
    list filters by category and tag; drafts hidden; related posts fall back correctly; deleting a category
    that has posts is refused; hostile rich-text set harmless.

- [ ] **P4-BE-09 — Scheduled publishing for content**
  - **Do:** `POST …/schedule` for pages and posts; extend `publish-scheduled-content` to publish them with
    the same service functions as the manual action.
  - **Where:** `apps/worker/src/maintenance/publish-scheduled-content.job.ts`, the two services.
  - **Depends on:** P4-BE-06, P4-BE-08, P2-BE-21.
  - **Done when:** a scheduled post goes live within a minute of its time and refreshes the website.
  - **Tests:** integration (fake clock) — fires once at the right time; a post edited back to draft is not
    published; running the job twice publishes once.

- [ ] **P4-BE-10 — FAQs**
  - **Do:** Groups with scope `GLOBAL`, `GAME`, `CATEGORY`, `DEVELOPER`; questions with order and visibility;
    sanitised answers. Public `GET /v1/faqs`; add `faqs` to public game and category responses.
  - **Where:** `apps/api/src/modules/faqs/`.
  - **Depends on:** P4-BE-01.
  - **Done when:** every FAQ on the site comes from the database.
  - **Tests:** integration — scope rules; order kept; hidden items absent; a game FAQ change refreshes that
    game's tag only.

- [ ] **P4-BE-11 — Navigation menus**
  - **Do:** Menus by location (header, sidebar, footer sections, social) and ordered items of each link
    type. `GET /v1/navigation` returns everything visible in one response and resolves internal targets to
    current paths. Items that point at something unpublished are left out. Seed menus that match the
    prototype.
  - **Where:** `apps/api/src/modules/navigation/`, seed.
  - **Depends on:** P4-BE-01, P4-BE-06.
  - **Done when:** no header, sidebar or footer link is hardcoded in the website.
  - **Tests:** integration — replace-items keeps order; link to an unpublished page is hidden; external
    links must be `https`; a renamed category's link follows the new slug.

  - **Plan change (P3-PL-05 review, 2026-12-16):** the website already draws its menus from one shape (`SiteNavigation` in `apps/web/features/navigation/lib/navigation.ts`: main links with an allowed icon, footer sections, sidebar categories); design the public response so it maps onto it.
- [ ] **P4-BE-12 — Policy page templates**
  - **Do:** Seed draft pages for the policy list in spec section 13 with starter text, each marked
    `needs_legal_review`. Publishing one that is still marked asks for explicit confirmation.
  - **Where:** `packages/database/prisma/seed/`.
  - **Depends on:** P4-BE-06.
  - **Done when:** a fresh install has the drafts and none is public.
  - **Tests:** integration — seed is idempotent; the pages are `DRAFT` and flagged.

- [ ] **P4-BE-13 — Cache tags for content and SEO**
  - **Do:** Tag-mapping functions for pages, blog, FAQs, navigation, SEO settings, redirects and metadata,
    wired into every write path of this phase.
  - **Where:** each module's service, [../caching.md](../caching.md).
  - **Depends on:** P3-BE-07 and every step above.
  - **Done when:** every row of the mapping table for these modules is covered by a test.
  - **Tests:** unit — each mapping function. Integration — publishing a post queues `blog-post:{slug}` and
    `blog`.
  - **Plan change (P3-PL-05 review, 2026-12-16):** the mechanism exists since P3-BE-07 (BE-0018): services call the cache invalidator, which bumps the API's Redis group versions and queues `revalidate-web-cache` with the website tags. Add the new groups and tags there and to `cacheTags` in `@zappyo/validation`.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Metadata merge, redirect loop and chain detection, reading time, table of contents, tag mapping, path normalising | Vitest |
| Integration | SEO settings and overrides, automatic redirects on slug change, sitemap correctness after publish/unpublish/delete/slug change, robots data, pages and blog with revisions, sanitiser against the shared hostile set, preview tokens, scheduling, FAQs, navigation | Vitest + real Postgres/Redis |
| End-to-end | Scenarios 18 and 20 are owned by P4-PL-04 | Playwright |
| Manual checks | Read the sitemap data for a seeded catalogue; check a renamed game's old URL redirects once, not twice | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] No draft, hidden or `noindex` item appears in sitemap data.
- [ ] kyp docs updated (list below).

## Docs to update when this plan is finished

- [../api-design.md](../api-design.md), [../database-design.md](../database-design.md), [../caching.md](../caching.md).
- [../security.md](../security.md) — the final sanitiser allowlist.
- [../jobs-and-worker.md](../jobs-and-worker.md) — the report job and the extended scheduling job.
- [../README.md](../README.md) — current state line.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P4-BE-12 (publishing the pages, not building them) | Nothing blocks building or writing them. The owner delegated the policy text to the team: we write these pages from standard practice for a games site with ads. Pages with legal weight are published only after a professional legal review, decided on 2026-12-05 and done before launch (scope in `kyp/security.md` section 6) | 2026-12-04 |
| P4-BE-02 (final canonical domain value) | Final domain names | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | Recorded the owner's answer of 2026-12-05: the policy pages get a professional legal review before launch. |
| 2026-12-06 | P2-BE-03 built the categories module: P4-BE-03 adds its redirects in the service's `merge` and `remove`, and a delete with a target redirects too. |
| 2026-12-06 | P2-BE-08 built the sanitiser (`apps/api/src/common/html/sanitize.ts`): note added to P4-BE-02 about its trusted link hosts. |
| 2026-12-06 | P2-BE-09 built the games module: P4-BE-03 adds the game slug redirect in its `update`. |
| 2026-12-16 | Notes from the Phase 3 review (P3-PL-05) on P4-BE-04, 11 and 13: the public game rule to reuse, the website's navigation shape, and the cache invalidator built in Phase 3. |
