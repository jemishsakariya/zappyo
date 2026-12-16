# Phase 4 — SEO and CMS · Backend

| | |
|---|---|
| **Status** | In progress |
| **Area** | Backend |
| **Depends on** | Backend Phase 3 done; platform steps P4-PL-01 and P4-PL-02 in [../../plans/phase-4-seo-cms.md](../../plans/phase-4-seo-cms.md) (plan review, shared rich-text safety test set) |
| **Last updated** | 2026-12-16 |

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

- [x] **P4-BE-01 — Tables for content and SEO**
  - **Do:** Migration for `seo_metadata`, `url_redirects`, `content_pages`, `content_revisions`,
    `blog_posts`, `blog_categories`, `blog_tags`, `blog_post_tags`, `blog_post_related`, `blog_authors`,
    `faq_groups`, `faqs`, `navigation_menus`, `navigation_items`. Blog `search_vector` and GIN index.
  - **Where:** `packages/database/prisma/`.
  - **Depends on:** P3-BE-01.
  - **Done when:** schema and [../database-design.md](../database-design.md) agree.
  - **Tests:** integration — `from_path` unique; FAQ group owner must match its scope; revision numbers
    unique per entity.
  - **Plan change (P4-PL-01, 2026-12-16):** follow the built conventions: `uuid(7)` ids, `Timestamptz(3)`, slug uniqueness as a partial index where `deleted_at IS NULL` plus the slug-format check, the SCHEDULED/PUBLISHED checks of `games`, and a generated `search_vector` like `games` (migration `20261206034057_add_games_and_catalogue`). Reuse the existing `content_status` enum. Per [decision 0025](../../decisions/0025-phase-4-seo-and-content-rules.md): add `is_indexable` to `games`, `content_pages` and `blog_posts`, and leave it out of `seo_metadata`; `seo_metadata` stores `canonical_path` (a path on our site, not a full URL). Rows that point at an item without a foreign key (`seo_metadata`, `content_revisions`, `navigation_items.target`) are deleted with their item: add that to game delete-forever (P2-BE-29), category and tag merge and delete, and collection, page and post delete. `faq_groups.game_id` and `category_id` cascade. Add a table for the stored SEO report rows (P4-BE-05). Integration test added: deleting a game forever removes its SEO row and FAQ groups.
  - **Built (2026-12-16):** migration `20261216033331_add_content_and_seo`: the fourteen tables plus `seo_report_items` (the stored report rows) and `games.is_indexable`. Six new enums (`seo_entity_type`, `seo_report_type`, `content_revision_entity_type`, `faq_scope`, `navigation_location`, `navigation_link_type`), equal to the lists in `packages/validation/src/content/content-enums.ts` (checked by `enums.test.ts`). Hand-written SQL: slug-format, published and scheduled checks on pages and posts; the generated blog `search_vector` with its GIN index; the FAQ owner-matches-scope check; menu targets that fit their link type (path, `https://` URL or item UUID); SEO rows that name an item or a route key, with a path-only `canonical_path`; redirects between two different site paths with 301 or 302. **Changed from the note:** the rows without a foreign key are deleted by database triggers (`delete_rows_pointing_at`), not by code in each service, so every delete path is covered, as the search-keyword triggers of P3-BE-01 do ([database-design.md](../database-design.md) section 8). They fire on a game's hard delete (a trashed game keeps its rows), and on the delete or soft delete of a category, tag, collection, page or post. A game deleted forever takes its FAQ groups by cascade; a soft-deleted category's FAQ groups stay for P4-BE-10 to move or delete. Game duplicate does not copy `is_indexable` yet: it becomes editable in P4-BE-02, which copies it.
  - **Tests (passed):** `packages/database/src/content-schema.integration.test.ts` (13): `from_path` unique; self-redirect, full-URL target and status 307 refused; revision numbers unique per item and type; FAQ owner must match scope (four refusals, four valid scopes); menu targets per link type; SEO row owner rule, uniqueness per item and per route, canonical path only; a game in the trash keeps its SEO row, deleted forever loses its SEO row, report rows, FAQ groups and FAQs; a soft-deleted category loses its SEO row and menu links, another category keeps them; a deleted page loses its SEO row, menu link and revisions; duplicate live page slug, published page without a time and bad post slug refused; blog search finds title, excerpt and text words but not tag names; a blog category with posts cannot be deleted. `enums.test.ts` (6 new pairs). Whole database suite: 25 unit, 59 integration passed; lint and typecheck clean; API typechecks.

### SEO

- [x] **P4-BE-02 — SEO settings and per-page metadata**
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
  - **Plan change (P4-PL-01, 2026-12-16):** no `seo` settings group exists yet (groups: general, branding, maintenance, uploads, games, registration, player). Add it to the settings engine, but serve it at `/v1/admin/seo/settings` with `seo.manage` (the generic `/v1/admin/settings/{group}` needs `settings.manage`); saving it refreshes the `seo` and `settings` tags. Its fields are those of decision 0025 point 7: no analytics identifier (Phase 7). The default social image is a media key (`MediaKeySchema`). Per-item SEO saves through `PUT /v1/admin/seo/metadata/{entityType}/{entityId}` with `seo.manage` or the item's edit permission, checked in the service (decision 0025 point 2); it also saves the item's `isIndexable` and a game's `SOCIAL` media role. The sanitiser is built once in `buildApp` with fixed options, so `trustedLinkHosts` needs a reader of the current settings instead of a fixed list. Add the `seo` block in `games.public-mapper.ts`, `categories.public-mapper.ts`, `toPublicTag` (`tags.public-service.ts`) and `collections.mapper.ts`. Every write records an audit entry (new actions in `AUDIT_ACTIONS`). Add `seo.manage` to `MEDIA_LIST_PERMISSIONS` (with `pages.manage`, `blog.manage` and `faqs.manage` in their steps).
  - **Built (2026-12-16):** the `seo` settings group (`SeoSettingsSchema` in `packages/validation/src/settings/settings.schemas.ts`: eight title templates with `{title}`, `{siteName}` and `{tagline}`, default description, default social image key, canonical origin, Google and Bing verification codes, trusted link hosts, category and tag minimum games to index, extra robots paths), served at `/v1/admin/seo/settings` with `seo.manage`; a save refreshes `settings` and `seo`. The module `apps/api/src/modules/seo/`: `seo.rules.ts` (override, then the item's own text, then the site default; descriptions cut near 155 characters at a word; length warnings; the category and tag index rule), `seo.subjects.ts` (what each item brings), `seo.items.ts` (finding an item, its edit permission, its index switch, a game's `SOCIAL` image), `seo.resolver.ts` (the public `seo` block, with the `seo` group cached in Redis) and `seo.service.ts` (`GET`/`PUT /v1/admin/seo/metadata/{entityType}/{entityId}` with `seo.manage` or the item's edit permission, the stale check on the overrides' `updatedAt`, audit `seo.metadata_saved`, and the cache tags of `seo.cache-tags.ts`). `GET /v1/seo/settings` gives the canonical origin, verification codes, default social image and the final values of the seven fixed pages. The public game, category, tag (`PublicTagPageSchema`) and collection pages carry `seo`; a game's sharing image is its `SOCIAL`, else `FEATURED`, else thumbnail image. Pages and posts get theirs in P4-BE-06 and P4-BE-07 (`pageSubject`, `blogPostSubject` are ready). The sanitiser reads the trusted link hosts through a reader, refreshed from the cached settings before each signed-in admin write. Also: `publicPaths` and `RESERVED_SLUGS` moved to `@zappyo/validation` (decision 0025 point 4, used by the website's `routes.ts`); game duplicate copies `is_indexable` (not the SEO overrides); `MEDIA_LIST_PERMISSIONS` gained `seo.manage`. The final canonical domain is still open (blocked items): `canonicalOrigin` is empty until it is set. **Changed from the note:** the settings group is also reachable at `/v1/admin/settings/seo` for a settings manager, like every group.
  - **Tests (passed):** unit — `seo.rules.test.ts` (13: templates filled, the admin's templates, every override over its default, blank overrides ignored, the description and image fallbacks, the cut at a word, warnings for long titles and short or long descriptions, the category and tag index rules), `seo.cache-tags.test.ts` (4), `sanitize.test.ts` (the trusted hosts reader), `cache-tag-rules.test.ts` (`seo` settings tags), `games.public-mapper.test.ts` (sharing image order), `seo.schemas.test.ts`, `seo-templates` and `public-paths.test.ts` in validation, `apps/web/lib/routes.test.ts` (every first-level website folder is reserved). Integration — `seo.integration.test.ts` (10): settings need `seo.manage`, refresh `settings` and `seo` and show in `/v1/seo/settings`; a game's override, index switch and social image reach the public page with `game:{slug}` and `seo` refreshed and an audit entry; a stale save is `409`; a category save refreshes its tag, plus `categories` and `seo` when the index changes; a tag below the minimum is `noindex`; a draft collection or hidden category gives no public SEO and refreshes nothing; a fixed page's override shows in the public settings; `seo.manage` or the item's own permission is needed, and nothing else; bad fields, unknown pages, missing images and full-URL canonicals are refused; links to a trusted host lose `nofollow` in content saved after the settings change. The media list and game duplicate tests were extended. API: 43 unit files (423 tests) and the 19 integration files of the touched modules (245 tests) pass; validation 491, website 441 unit tests pass; lint and typecheck clean for api, web, admin, validation and worker.

- [x] **P4-BE-03 — Redirects**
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
  - **Plan change (P4-PL-01, 2026-12-16):** slug changes also happen in `update` of categories (`categories.service.ts`), tags (`tags.service.ts`) and collections (`collections.service.ts`, built in Phase 3). "Published" means: a game with `publishedAt`, a visible category or tag, a published collection, page or post. Also: when a path is taken again (create, restore, rename), delete the automatic redirect from it, so a live page is never redirected. The slug-change cache tags of categories, tags and collections gain `seo`, like games. Hits are counted after the answer is sent (not awaited, errors logged); because the website caches each answer, the count is the number of website lookups, which the admin table says. `tests/e2e/public-site/cache-refresh.spec.ts` expects the old game slug to answer `404`: change it to the `301` in this step or P4-FE-06.
  - **Built (2026-12-16):** `apps/api/src/modules/seo/redirects.rules.ts` (pure: `finalTargetOf`, `planRedirect` — a chain collapses to its final target, redirects to the changed path move to it, a way back is a loop), `redirects.store.ts` (one transaction advisory lock for every redirect write; `recordMovedPath` — a 301 from the old path, redirects to it move to the new one, any redirect from the new path goes; `releasePath` — the automatic redirect from a path an item takes again goes, a manual one stays; `changePublicPath` for slug changes; `isLivePath` through `matchPublicPath`), `redirects.service.ts` and `redirects.routes.ts`. Paths are normalised by `RedirectPathSchema` in `packages/validation/src/seo/redirects.schemas.ts` (lower case, no trailing slash, no doubled `/`, no `?` or `#`). Hooks, each inside the item's own transaction: games `create`, `update` (slug, when `publishedAt` is set), `restore`, `duplicate`; categories `create`, `update` (slug, when visible), `merge`, `remove` with a target; tags `create`, `update`, `merge`; collections `create`, `update` (slug, when published). The slug-change cache tags of categories, tags and collections gain `seo`. Audit `redirects.created`, `redirects.updated`, `redirects.deleted`; error codes `REDIRECT_LOOP` (422) and `REDIRECT_FROM_LIVE_PAGE` (409). The lookup is the cached read `seo:redirect` (group `seo`), misses too; hits are counted in a route `onResponse` hook. **Changed from the note:** `releasePath` keeps a manual redirect (an admin chose it, and the website asks only when it has no page); pages and posts get their hooks with their modules (P4-BE-06, P4-BE-08); the e2e spec moves to the website's `301` in P4-FE-06, because the website does not ask for redirects yet.
  - **Tests (passed):** unit — `redirects.rules.test.ts` (A→B→A and A→A loops, A→B→C collapses to A→C, repointing, a guard on bad data), `redirects.schemas.test.ts` and `public-paths.test.ts` (normalising, `matchPublicPath`), cache tags in `cache-tag-rules.test.ts`. Integration — `redirects.integration.test.ts` (19): a published game's slug change creates the redirect in the same save and a refused save leaves none; a draft leaves none; a slug changed back removes the loop and older redirects follow; category update, merge and delete-into, tag update and merge, collection update (published only); a new item at the address removes the automatic redirect; manual create normalises, collapses chains and moves pointers, refuses loops, live pages (a public game, `/games`, `/blog`) and duplicates; edit with the stale check makes an automatic redirect manual; delete; list search and filter; `redirects.manage` required; resolve returns target and status code; misses are cached until a redirect change; hits are counted after the answer. The games, categories, tags, collections, homepage, SEO and cross-module integration suites (17 files, 238 tests), API unit (44 files, 431 tests) and validation (524 tests) pass.

- [x] **P4-BE-04 — Sitemap and robots data**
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
  - **Plan change (P4-PL-01, 2026-12-16):** the public rule lives in `apps/api/src/common/catalogue/public-games.ts` (`PUBLIC_GAME_SQL`, `PUBLIC_GAME_WHERE`, `VISIBLE_CATALOGUE_WHERE`), not in `games.public-repository.ts` as the Phase 3 note said. Sitemap pages are not the list paging (`PAGE_SIZE_MAX` is 100): use a page size of 5,000 to match the website's file split. Add a `static` type for the indexable fixed routes (home, `/games`, the new, popular and trending lists, `/faq`, `/blog`, blog categories). Paths come from `publicPaths` in `@zappyo/validation` (decision 0025 point 4). These routes stay closed in maintenance mode (decision 0025 point 5).
  - **Built (2026-12-16):** contracts in `packages/validation/src/seo/sitemap.schemas.ts` (`SITEMAP_TYPES`, `SITEMAP_PAGE_SIZE` 5,000, `ROBOTS_ALWAYS_DISALLOWED`, the index, page and robots schemas) and `publicPaths.sitemapIndex()`. `apps/api/src/modules/seo/sitemap.repository.ts` (the games page is SQL on `PUBLIC_GAME_SQL` and `is_indexable`, newest first, with the thumbnail's variants; the other types are Prisma reads; categories and tags need the `seo` settings' minimum games), `sitemap.service.ts` (the index, one file, robots) and `sitemap.routes.ts`. Routes stay closed in maintenance mode through the existing hook. **Changed from the note:** robots rules have no Redis key of their own (they are the cached `seo` settings plus a fixed list); `/admin/` and `/preview/` are always disallowed with the personal pages, `/internal/` and `/api/` (game files live on the game domain, which has its own `robots.txt`); the `static` type lists only blog categories with a published post; a page past the last file is `404`.
  - **Tests (passed):** unit — `sitemap.schemas.test.ts` (page query, types, file size, robots list without `/search`). Integration — `sitemap.integration.test.ts` (13): publish, unpublish, delete and slug change reflected; a `noindex` game absent; the thumbnail image; empty, hidden and `noindex` categories absent, thin tags absent, the settings' tag minimum followed both ways; drafts, `noindex` and binned collections, pages and posts absent; the `static` list; index counts match each file; unknown type `400`, page past the end `404`; robots with the admin's paths and no duplicates; just over 5,000 public games split into two files of the right size with no repeat, and `EXPLAIN` of the games query over 11,000 rows uses `games_status_published_at_idx` with no sequential scan on `games`; maintenance mode answers `503`.

- [ ] **P4-BE-05 — SEO reports**
  - **Do:** Missing-metadata report (published items with no title or description override and no usable
    default) and broken-internal-links report (links in content HTML that point to a path with no published
    item and no redirect), built by a background job and stored for reading.
  - **Where:** `apps/api/src/modules/seo/reports.*`, `apps/worker/src/maintenance/`.
  - **Depends on:** P4-BE-02, P4-BE-06, P4-BE-08.
  - **Done when:** an SEO manager can see what to fix.
  - **Tests:** integration — a page with a link to an unpublished game appears; fixing it clears it; the
    report job is idempotent.
  - **Plan change (P4-PL-01, 2026-12-16):** also depends on P4-BE-03 (a link with a redirect is not broken) and P4-BE-10 (FAQ answers are scanned). Scan every stored HTML field: game content fields, category and collection descriptions, pages, posts and FAQ answers; read links in relative and absolute own-site form. The job needs a spec in `packages/validation/src/jobs/maintenance.jobs.ts`, registration in `apps/worker/src/jobs.ts` and the scheduler, and an `/internal/*` route the worker calls (BE-0010).

### Content

- [x] **P4-BE-06 — CMS pages and revisions**
  - **Do:** Admin CRUD, slug rules (reserved paths refused), editor JSON plus sanitised HTML, a revision on
    every save, restore a revision, publish, unpublish, header and footer visibility flags, stale-edit
    check. Public `GET /v1/pages/{slug}`.
  - **Where:** `apps/api/src/modules/pages/`; reuse `common/html/sanitize.ts`.
  - **Depends on:** P4-BE-01, P2-BE-08.
  - **Done when:** an admin can create a page, change it, and restore an earlier version.
  - **Tests:** integration — the shared hostile rich-text set (P4-PL-02) is stored harmless; revisions
    increase and restore works; reserved slugs (`games`, `category`, `api`, `blog`, …) refused; draft `404`
    publicly; stale edit `409`.
  - **Plan change (P4-PL-01, 2026-12-16):** `RESERVED_SLUGS` moves from `apps/web/lib/routes.ts` to `@zappyo/validation` with `admin` and `preview` added (decision 0025 point 4). Inject the sanitiser as the categories module does (`modules/categories/index.ts`). Stale edits use `LoadedUpdatedAtSchema` and `STALE_UPDATE`. A page is indexable unless its `is_indexable` is off (decision 0025 point 1). Add `pages.manage` to `MEDIA_LIST_PERMISSIONS`. The seeded policy page slugs must match the footer: `about-us`, `privacy-policy`, `terms-and-conditions`, `copyright-and-takedown` (P4-BE-12).
  - **Plan change (P4-BE-03, 2026-12-16):** redirect hooks, inside the page's own transaction: `releasePath(transaction, publicPaths.cmsPage(slug))` on create and restore, and `changePublicPath` on a slug change (`wasPublic`: the page is published) from `modules/seo/index.ts`; the slug-change cache tags gain `seo`.
  - **Built (2026-12-16):** contracts in `packages/validation/src/pages/` (`pages.schemas.ts`: the admin summary and detail, list query, create and edit bodies with `PageSlugSchema` refusing `RESERVED_SLUGS`, publish body with `confirmLegalReviewPending`, revisions; `public-page.schemas.ts`), error code `LEGAL_REVIEW_PENDING`, and `phase-4-json-schema.test.ts` for every Phase 4 contract. `apps/api/src/modules/pages/`: `pages.repository.ts` (the latest revision's number and author in one `DISTINCT ON` query; the editor document written through the new `jsonColumnValue` of `@zappyo/database`, which checks the value is JSON and writes `DbNull` for none), `pages.service.ts`, `pages.public-service.ts` (the `seo` block from `pageSubject`), `pages.admin-routes.ts`, `pages.routes.ts`, `pages.cache-tags.ts`, wired in `app.ts` with the injected sanitiser; audit actions `pages.created`, `updated`, `published`, `unpublished`, `revision_restored`, `deleted`; `pages.manage` added to `MEDIA_LIST_PERMISSIONS`. The `LEGAL_REVIEW_PENDING` check of P4-BE-12 is built here. **Changed from the plan:** a revision is saved on create, every edit and every restore, but not on publish or unpublish (they change no content); the status changes only through publish and unpublish; `needsLegalReview` can only be cleared by an edit (the seed sets it); a new route `GET …/revisions/{revisionId}` returns one revision's content for P4-AD-10; restore copies the title and content and sanitises the HTML again; there is no restore of a deleted page, so `releasePath` runs on create and on a draft's slug change only. The list's "updated by" is the author of the latest revision.
  - **Tests (passed):** unit — `pages.schemas.test.ts` (defaults, reserved slugs in any case, the legal mark only cleared, the document size limit), `phase-4-json-schema.test.ts`, `pages.cache-tags.test.ts` (5), `json.test.ts` in `@zappyo/database` (3). Integration — `pages.integration.test.ts` (22): create with revision 1, audit and no refresh; six reserved slugs and a reserved title refused, and on edit; `SLUG_TAKEN`; stale edit `409`; the editor document kept and emptied; list filters and "updated by"; the shared hostile rich-text set (`@zappyo/test-fixtures`, P4-PL-02) stored harmless in the page, all its revisions and the public answer; revisions newest first, view one, restore as revision 4 with audit; stale restore and another page's revision refused; draft `404` publicly, published page with its `seo` block and cache header, refreshes `pages`, `page:{slug}`, `navigation` and `seo`; publish twice and unpublish a draft refused; unpublish keeps `publishedAt` and hides the page; `LEGAL_REVIEW_PENDING` then confirmed; a published page's new slug leaves a `301` that a new page at the old path removes; delete frees the slug and removes the revisions; `pages.manage` required, and it may list media.

- [x] **P4-BE-07 — Content preview tokens**
  - **Do:** Short-lived signed tokens for a draft page or post; `GET /v1/preview/pages/{pageId}` and
    `GET /v1/preview/blog/posts/{postId}` that accept only a valid token for that exact item.
  - **Where:** `apps/api/src/modules/pages/preview.*`, `modules/blogs/preview.*`.
  - **Depends on:** P4-BE-06, P1-BE-10.
  - **Done when:** the website can render a draft for the admin who asked, and for nobody else.
  - **Tests:** integration — valid token works; expired, wrong item and tampered tokens fail; responses are
    `no-store`.
  - **Plan change (P4-PL-01, 2026-12-16):** copy `modules/game-builds/preview-token.ts` (`createTokenSigner` with `deriveSecret` and a purpose of its own); audit each token issued, like `game_builds.preview_issued`. The token is sent as a `token` query parameter on the preview route (api-design.md is updated). `/v1/preview/*` is a visitor route: it sets `Cache-Control: no-store` itself and is closed in maintenance mode.
  - **Built (2026-12-16):** `apps/api/src/common/content/content-preview-tokens.ts` (`createContentPreviewTokens`: `createTokenSigner` with the purpose `content-preview`, a secret derived from `ENCRYPTION_KEY`, the subject `{kind}:{itemId}:{adminUserId}` for `page` and `blog-post`, 15 minutes, on the app's clock) and `preview-access.ts` (`adminMayStillPreview`). Pages: `POST /v1/admin/pages/{pageId}/preview-token` (`issuePreviewToken` in `pages.service.ts`, audit `pages.preview_issued`), `modules/pages/preview.service.ts` and `preview.routes.ts` (`GET /v1/preview/pages/{pageId}?token=`). Contracts: `ContentPreviewTokenSchema` and `ContentPreviewQuerySchema` (`content/content-preview.schemas.ts`), `PreviewPageSchema` (`pages/public-page.schemas.ts`). **Changed from the plan:** the shared token code lives in `common/content/`, since posts use it too (P4-BE-08 adds `GET /v1/preview/blog/posts/{postId}` with the same pieces); a refused token answers `403 FORBIDDEN` (a missing one `400`), a deleted page `404`; a token also stops working when its admin is turned off or loses `pages.manage`; the answer carries `status` and a nullable `publishedAt` beside the public page fields.
  - **Tests (passed):** unit — `content-preview-tokens.test.ts` (read back until expiry; a changed token and another key refused). Integration — `preview.integration.test.ts` (8): the token lasts 15 minutes and the audit entry never holds it; `pages.manage` and an existing page needed; the draft read with its `seo` block, `no-store`, while the public route stays `404`, and an edit shows at once; another page's, a changed, a malformed and a forged token refused (`403`, `no-store`), no token `400`; expiry after 15 minutes on a manual clock; an admin turned off loses the preview; a deleted page `404`; maintenance mode answers `503`.

- [x] **P4-BE-08 — Blog**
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
  - **Plan change (P4-PL-01, 2026-12-16):** the table of contents uses `headingAnchor` from `@zappyo/validation` (decision 0025 point 6); the sanitiser keeps stripping `id`s. Add `GET /v1/blog/categories/{slug}` for `/blog/category/{slug}`. Blog search is not planned for the website yet, so the `search_vector` column and index are built but no route reads them until a blog search step. Post slugs may not be `category` or `page`. Add `blog.manage` to `MEDIA_LIST_PERMISSIONS`.
  - **Plan change (P4-BE-07, 2026-12-16):** the post half of P4-BE-07 is built here: `POST /v1/admin/blog/posts/{postId}/preview-token` and `GET /v1/preview/blog/posts/{postId}`, with `createContentPreviewTokens` (kind `blog-post`) and `adminMayStillPreview(…, 'blog.manage')` from `common/content/`, as the page preview does.
  - **Plan change (P4-BE-03, 2026-12-16):** the same redirect hooks for posts (`publicPaths.blogPost`) as P4-BE-06 for pages; a blog category slug change also moves its address (`publicPaths.blogCategory`; blog categories are always public).
  - **Built (2026-12-16):** contracts in `packages/validation/src/blog/` (`blog.schemas.ts`: the admin post summary and detail, list query, create and edit bodies with `BlogPostSlugSchema`, at most 20 tags and 6 related posts, each once; `blog-taxonomy.schemas.ts`: categories, tags and authors; `public-blog.schemas.ts`: the card, the post page, the list query, the categories and the preview), `content/content-revisions.schemas.ts` (the revision, document and action-body schemas pages and posts share; the page schemas are now aliases of them), `rich-text/headings.ts` (`plainTextOfHtml`, `headingAnchor` with `-2` for a repeat, `headingsOf` for `h2`–`h4`), `cacheTags.blogCategory`, error codes `BLOG_CATEGORY_HAS_POSTS` and `BLOG_AUTHOR_HAS_POSTS`. `apps/api/src/common/content/revisions.ts` (`createRevisionStore`: the latest revision's number and author, add, list and find, now used by pages too). `apps/api/src/modules/blogs/`: `blogs.repository.ts`, `blogs.service.ts`, `blogs.mapper.ts`, `blogs.rules.ts` (reading time at 200 words a minute, at least 1; the table of contents), `blogs.cache-tags.ts`, `blogs.admin-routes.ts`, `blogs.public-service.ts` (`createPublicPostBuilder`, shared with the preview), `blogs.routes.ts`, `blog-taxonomy.repository.ts`, `.service.ts`, `.mapper.ts`, `.admin-routes.ts`, `preview.service.ts` and `preview.routes.ts` (the post half of P4-BE-07), wired in `app.ts`; audit actions `blog_posts.*`, `blog_categories.*`, `blog_tags.*`, `blog_authors.*`; `blog.manage` added to `MEDIA_LIST_PERMISSIONS`. **Changed from the plan:** as for pages, a revision is saved on create, edit and restore, the status changes only through publish and unpublish, and `GET …/revisions/{revisionId}` is added; related posts are the manual list's published posts in order, and only when none is published the newest published posts of the same category (at most three either way); `GET /v1/blog/categories` lists only categories with a published post (the sitemap does the same), while `GET /v1/blog/categories/{slug}` answers any category; deleting a category or author detaches it from deleted posts first (the foreign key is `RESTRICT`); deleting a post removes it from every manual related list; the cache tag `blog-category:{slug}` of P4-BE-13 is built here, with `blog` on every post change the public sees (the website tags each post page with `blog` too, so tag and author edits refresh `blog` only).
  - **Tests (passed):** unit — `blogs.rules.test.ts` (reading time rounding and the one-minute floor; the table of contents with repeated headings), `blogs.cache-tags.test.ts`, `headings.test.ts` (10), `cache-tags.test.ts`, `phase-4-json-schema.test.ts` (every blog contract). Integration — `blogs.integration.test.ts` (21): category create with audit and refresh, a new slug leaves a `301` that a new category at the old address removes, `SLUG_TAKEN` and stale edits; deleting a category a post uses is `422`, and allowed once only a deleted post had it; tag edit and delete with its links; author avatar and admin checked, deleting an author with posts `422`; a draft with revision 1, the reading time and the table of contents (repeated heading `-2`); reserved slugs `category` and `page`; unknown references and a post related to itself refused; revisions on edit and restore as revision 3; the shared hostile rich-text set harmless in the post, its revisions and the public answer; admin list filters; publish refreshes `blog`, `blog-post:{slug}`, `blog-category:{slug}` and `seo`, publish twice refused, unpublish keeps `publishedAt` and hides the post; a published post's new slug leaves a `301`; delete frees the slug and empties related lists; the public list newest first, filtered by category and tag, drafts hidden; the post page with author, featured image, table of contents, `seo` block and cache header; related posts from the manual list, else the newest three of the category, else none; the public categories; the draft preview (`no-store`, a page token refused, an admin turned off refused); `blog.manage` required and it may list media. The pages integration suites pass again on the shared revision store.

- [x] **P4-BE-09 — Scheduled publishing for content**
  - **Do:** `POST …/schedule` for pages and posts; extend `publish-scheduled-content` to publish them with
    the same service functions as the manual action.
  - **Where:** `apps/worker/src/maintenance/publish-scheduled-content.job.ts`, the two services.
  - **Depends on:** P4-BE-06, P4-BE-08, P2-BE-21.
  - **Done when:** a scheduled post goes live within a minute of its time and refreshes the website.
  - **Tests:** integration (fake clock) — fires once at the right time; a post edited back to draft is not
    published; running the job twice publishes once.
  - **Plan change (P4-PL-01, 2026-12-16):** the job only calls `POST /internal/publish-scheduled`, which publishes games (`games.internal-routes.ts`, `games.service.ts`). Extend that internal route (or add one per content type, called by the same job through `apps/worker/src/common/internal-api.ts`) and update the job spec's description in `maintenance.jobs.ts`.
  - **Built (2026-12-16):** contracts in `packages/validation/src/content/content-schedule.schemas.ts` (`ScheduleContentBodySchema`, the two internal paths, `ScheduledContentPublishResultSchema`) and `SchedulePageBodySchema` (with `confirmLegalReviewPending`). `schedule` and `publishScheduled` in `pages.service.ts` and `blogs.service.ts`, with `findDueScheduled` in both repositories; `POST …/schedule` in both admin route files; `pages.internal-routes.ts` and `blogs.internal-routes.ts` (`POST /internal/pages/publish-scheduled`, `POST /internal/blog/posts/publish-scheduled`); audit actions `pages.scheduled` and `blog_posts.scheduled`. The worker's `internal-api.ts` gains `publishScheduledPages` and `publishScheduledPosts`; `publish-scheduled-content.job.ts` asks for games, pages and posts each minute and the job spec's description says so. **Changed from the plan:** one internal route per content type, so each module keeps its own route; the scheduled run publishes through the same change as the button (status, the first `publishedAt`, no revision, audit with no admin and `scheduled: true`, the website refresh) and checks the item is still `SCHEDULED` and due with the stale-row check instead of a row lock, so a second run or a concurrent change publishes nothing twice; "edited back to draft" is the unpublish action, since an edit never changes the status; scheduling a page marked for legal review needs the same confirmation as publishing it.
  - **Tests (passed):** unit — `publish-scheduled-content.test.ts` (games, pages and posts asked once each; the logs; the other two still asked when one fails, then the job fails), `internal-api.test.ts` (both new paths with the secret), `phase-4-json-schema.test.ts`. Integration — `test/integration/scheduled-content.integration.test.ts` (6, manual clock): a scheduled post is not published a minute early, is published at its time with one audit entry without an admin, the refresh and the public page, and a second run publishes nothing; a post unpublished before its time stays unpublished; a past time `400` and a published post `409`; a scheduled post published by hand keeps its time; a page marked for legal review needs the confirmation and is then published once; the internal routes refuse a wrong secret.

- [x] **P4-BE-10 — FAQs**
  - **Do:** Groups with scope `GLOBAL`, `GAME`, `CATEGORY`, `DEVELOPER`; questions with order and visibility;
    sanitised answers. Public `GET /v1/faqs`; add `faqs` to public game and category responses.
  - **Where:** `apps/api/src/modules/faqs/`.
  - **Depends on:** P4-BE-01.
  - **Done when:** every FAQ on the site comes from the database.
  - **Tests:** integration — scope rules; order kept; hidden items absent; a game FAQ change refreshes that
    game's tag only.
  - **Plan change (P4-PL-01, 2026-12-16):** add `faqs` to the public game and category responses (`public-game.schemas.ts` with `games.public-mapper.ts`, `public-category.schemas.ts` with `categories.public-mapper.ts`). A game FAQ change refreshes the game's tag only while the game is public (`loadGameCacheFacts`). Category merge and delete move or delete that category's FAQ groups. Game and category groups save with `faqs.manage` or the host's edit permission (decision 0025 point 3), and the admin list returns groups of every scope with a scope filter. Add `faqs.manage` to `MEDIA_LIST_PERMISSIONS`.
  - **Built (2026-12-16):** contracts in `packages/validation/src/faqs/faqs.schemas.ts` (the admin group with its questions and `ownerName`, the list query, create and edit bodies with the owner-matches-scope rule, the order body, the public group and `GET /v1/faqs` query), `faqs` on `PublicGameSchema` and `PublicCategorySchema` (`[]` by default), error code `FAQ_GROUP_FULL`. `apps/api/src/modules/faqs/`: `faqs.repository.ts`, `faqs.service.ts`, `faqs.mapper.ts`, `faqs.public-service.ts` (`PublicFaqs`, handed to the games and categories modules for their pages), `faqs.admin-routes.ts`, `faqs.routes.ts`, `faqs.owner-changes.ts` (used by category merge and delete), wired in `app.ts` before the categories and games modules; audit actions `faq_groups.created`, `updated`, `deleted` and `faqs.created`, `updated`, `deleted`, `reordered`; `faqs.manage` added to `MEDIA_LIST_PERMISSIONS`. **Changed from the plan:** the routes are `authenticated` and the service checks `faqs.manage` or the owner's permission (`games.edit` for game groups, `categories.manage` for category groups); without `faqs.manage` the list must name one game or category the admin may edit. A category merge moves the source's groups after the target's; a category delete removes them, even when its games move to a target. A game group may belong to a game in the bin (it keeps its groups until deleted forever). Answers that are empty once sanitised are refused; at most 100 questions a group (`422 FAQ_GROUP_FULL`). The question routes answer with the whole group; every question change marks its group changed. A group with no visible question is left out of the public answers. Game duplicate does not copy FAQ groups.
  - **Tests (passed, 2026-12-16):** `faqs.schemas.test.ts` (owner per scope, defaults, order body, public scopes) and `phase-4-json-schema.test.ts`; integration `faqs.integration.test.ts` (8): scope and owner rules (missing and deleted owners), groups and questions kept in order, reorder, hidden groups, questions and groups with no visible question absent from `GET /v1/faqs`, the shared hostile rich-text set stored safe, an empty answer refused, stale edits `409`, audit rows; a public game's FAQ on its page and refreshing only `game:{slug}`, a draft game's refreshing nothing; a visible category's FAQ on its page and refreshing only `category:{slug}`, a hidden one nothing; category merge moving groups after the target's and delete removing them; game editors and category managers limited to their groups and lists, `faqs.manage` for everything and the media list. Full API integration suite (56 files, 660 tests), API unit (480), validation (674) and website unit tests (441, fixtures given `faqs: []`) pass.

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
  - **Plan change (P4-PL-01, 2026-12-16):** the response maps onto the website's `SiteNavigation`: header links, main (sidebar) links with an icon, footer sections and social links. The sidebar's Categories group stays the catalogue's visible top-level categories (P3-FE-06), so menus hold no category list. Icons are checked against a copy of `NAV_ICONS` (`@zappyo/ui`) in `@zappyo/validation` with a test that the two lists match, like `common/slug-rule.test.ts`. Paths come from `publicPaths`. The seed goes in `packages/database/src/seed/` (pattern: `homepage.ts`) called from `prisma/seed/seed.ts`, matches `default-navigation.ts`, and leaves out Contact us and Submit a game until Phase 6 builds them. Collection changes add the `navigation` tag (`collections.cache-tags.ts`), as categories already do. The route stays closed in maintenance mode.

- [x] **P4-BE-12 — Policy page templates**
  - **Do:** Seed draft pages for the policy list in spec section 13 with starter text, each marked
    `needs_legal_review`. Publishing one that is still marked asks for explicit confirmation.
  - **Where:** `packages/database/prisma/seed/`.
  - **Depends on:** P4-BE-06.
  - **Done when:** a fresh install has the drafts and none is public.
  - **Tests:** integration — seed is idempotent; the pages are `DRAFT` and flagged.
  - **Plan change (P4-PL-01, 2026-12-16):** the seed lives in `packages/database/src/seed/` (with `prisma/seed/seed.ts`). Publishing a page still marked `needs_legal_review` answers `409` with the code `LEGAL_REVIEW_PENDING` unless the body has `confirmLegalReviewPending: true` (api-design.md is updated).
  - **Built (2026-12-16):** `packages/database/src/seed/policy-pages.ts` (`POLICY_PAGES`, `seedPolicyPages`, exported from `@zappyo/database/seed`), called from `prisma/seed/seed.ts` after the homepage. Eleven drafts with short starter text that says it must be replaced, each with revision 1 (no author), as a page made in the admin panel gets. Contact us and the FAQ are left out: they have their own routes (both slugs are reserved). The confirmation rule was built in P4-BE-06. Built before P4-BE-11, whose footer menu links to these pages. **Changed from the plan:** only the six pages with legal weight in [security.md](../../security.md) (privacy, terms, cookies, developer terms, submission guidelines, copyright and takedown) are marked `needs_legal_review`; the other five are published after the team's own review, as security.md says. A page is skipped when any page, deleted or not, has its slug, so a later seed never undoes an admin's edit or delete.
  - **Tests (passed, 2026-12-16):** database integration `seed.integration.test.ts` (`seedPolicyPages`: every page created once as a `DRAFT` with no publish date, the six flagged, one revision each; after an admin edits one and deletes another, a second run creates nothing and changes neither); API unit `pages/policy-pages.test.ts` (each slug is a valid, unreserved page slug, and the sanitiser keeps the starter text as it is).

- [ ] **P4-BE-13 — Cache tags for content and SEO**
  - **Do:** Tag-mapping functions for pages, blog, FAQs, navigation, SEO settings, redirects and metadata,
    wired into every write path of this phase.
  - **Where:** each module's service, [../caching.md](../caching.md).
  - **Depends on:** P3-BE-07 and every step above.
  - **Done when:** every row of the mapping table for these modules is covered by a test.
  - **Tests:** unit — each mapping function. Integration — publishing a post queues `blog-post:{slug}` and
    `blog`.
  - **Plan change (P3-PL-05 review, 2026-12-16):** the mechanism exists since P3-BE-07 (BE-0018): services call the cache invalidator, which bumps the API's Redis group versions and queues `revalidate-web-cache` with the website tags. Add the new groups and tags there and to `cacheTags` in `@zappyo/validation`.
  - **Plan change (P4-PL-01, 2026-12-16):** `cacheTags` already has `navigation`, `pages`, `page:{slug}`, `blog`, `blog-post:{slug}`, `faqs` and `seo`. Add `blog-category:{slug}`. The work is in the API: Redis groups for navigation, the SEO settings and redirect lookups in `CACHED_READS` and `GROUPS_BY_TAG` (`common/cache/cached-reads.ts`; every value is in a group, BE-0019, so caching.md's ungrouped `cache:navigation` changes), one `*.cache-tags.ts` per new module, and the `seo` tag on slug changes and on saves of the `seo` group.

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
| 2026-12-16 | **Reviewed at phase start (P4-PL-01).** Notes on every step: built conventions for the new tables, one `is_indexable` per item and the SEO metadata route (decision 0025), slug hooks in categories, tags and collections, the internal publishing route, the report job wiring, maintenance mode, and the shared paths and reserved slugs. |
| 2026-12-16 | P4-BE-01 done: the content and SEO tables; rows without a foreign key are deleted with their item by database triggers instead of service code. |
| 2026-12-16 | P4-BE-02 done: the `seo` settings group and its admin route, per-page overrides with the item's index switch and a game's social image, the public `seo` blocks and `GET /v1/seo/settings`, trusted link hosts read by the sanitiser. Shared `publicPaths` and reserved slugs in validation. |
| 2026-12-16 | P4-BE-03 done: redirects with chain collapse and loop refusal, automatic 301s on public slug changes and merges in the same transaction, admin CRUD with `redirects.manage`, and the cached public lookup with hit counting. |
| 2026-12-16 | P4-BE-04 done: sitemap index and files (published and indexable only, 5,000 URLs per file, the games query on its index) and robots data from the settings. |
| 2026-12-16 | P4-BE-06 done: CMS pages with a revision on every save and restore, publish with the legal-review confirmation, unpublish, reserved slugs refused, redirects on a published page's slug change, and the public page with its `seo` block. |
| 2026-12-16 | P4-BE-07 done for pages: content preview tokens (15 minutes, one item, audit-logged) and `GET /v1/preview/pages/{pageId}`; posts reuse the shared token code in P4-BE-08. |
| 2026-12-16 | P4-BE-08 done: blog posts on the page model (revisions, publish, unpublish, preview), categories, tags and authors, reading time and table of contents on save, related posts with the category fallback, the public list, post and categories, and the `blog-category:{slug}` cache tag. |
| 2026-12-16 | P4-BE-09 done: `POST …/schedule` for pages and posts, and the worker's minute job publishes them through internal routes with the publish button's rules, once. |
| 2026-12-16 | P4-BE-10 done: FAQ groups and questions for every scope with ordered, sanitised answers, `GET /v1/faqs`, `faqs` on the game and category pages, refreshes of that page only, category merge and delete hooks, and the owner-permission rule of decision 0025. |
| 2026-12-16 | P4-BE-12 done (before P4-BE-11, whose footer links to these pages): eleven draft policy pages seeded with starter text and a first revision; the six with legal weight are marked for legal review. |
