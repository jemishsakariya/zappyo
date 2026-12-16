# Phase 3 — Public Gaming Experience · Backend

| | |
|---|---|
| **Status** | Done (2026-12-16) |
| **Area** | Backend |
| **Depends on** | Backend Phase 2 done; platform step P3-PL-01 in [../../plans/phase-3-public-experience.md](../../plans/phase-3-public-experience.md) (plan review) |
| **Last updated** | 2026-12-16 |

## Goal

The public website can show everything a visitor needs: game lists, game pages, categories, tags,
collections, a configurable homepage and search. Published changes reach the website within seconds through
cache tags. Visitors can optionally register to keep favorites, recently played games, ratings and progress.

## Read first

- [../api-design.md](../api-design.md) (public groups), [../../api-design.md](../../api-design.md) (sections 2, 6, 13)
- [../caching.md](../caching.md) — the whole file
- [../database-design.md](../database-design.md) (sections 3, 5, 6, 12), [../auth-and-permissions.md](../auth-and-permissions.md) (section 11)
- [../analytics.md](../analytics.md) (section 8, the temporary ranking rule)
- [../../frontend/README.md](../../frontend/README.md)

## In scope / Out of scope

- **In:** public read endpoints for games, categories, tags, collections, homepage; search and suggestions;
  collections and homepage section management endpoints; cache invalidation and the website refresh job;
  Redis caching of hot reads; player registration, login and account; favorites, recently played, ratings,
  saved progress.
- **Out:** SEO metadata, sitemap, redirects, CMS pages, blog, FAQs, navigation management (Phase 4 — game and
  category responses leave room for `seo` and `faqs` fields); ads (Phase 5); real popularity and trending
  from analytics (Phase 7 — this phase uses the temporary rule below); game reports (Phase 6).

**Temporary ranking rule for this phase:** New = `published_at` descending. Popular and Trending = manual
`sort_order`, then `published_at`. This is replaced by real scores in P7-BE-06. The public responses already
carry the fields the website needs, so nothing changes for the frontend later.

## Steps

### Schema

- [x] **P3-BE-01 — Tables for this phase**
  - **Do:** Migration for `collections`, `collection_games`, `homepage_sections`, `homepage_section_games`,
    `player_users`, `player_sessions`, `player_auth_tokens`, `game_favorites`, `game_play_history`,
    `game_ratings`, `game_progress`. Add `games.search_vector`, the keyword column it needs, the GIN index
    and the trigram index on `title`.
  - **Where:** `packages/database/prisma/` (hand-written SQL for generated columns and GIN indexes).
  - **Depends on:** P2-BE-01.
  - **Done when:** the schema matches [../database-design.md](../database-design.md); the search-keyword
    refresh method is chosen and written in its section 12.
  - **Tests:** integration — one vote per voter per game enforced; a rating needs exactly one voter column;
    `search_vector` updates when the title, tags or categories change.
  - **Plan change (P2-PL-07 review, 2026-12-14):** `games.likes_count`, `dislikes_count` and
    `favorites_count` exist already (Phase 2 migration, `BigInt`, default 0); only `search_vector` and its
    indexes are new on `games` (the schema comment on the `Game` model says so). Add the tables only.
  - **Built (2026-12-15):** migration `20261215100450_add_collections_homepage_and_players`: the eleven
    tables, the `content_status`, `homepage_section_type` (with `CATEGORY`) and
    `player_auth_token_purpose` enums, `games.search_keywords` and the stored generated
    `games.search_vector` with its GIN index, and the trigram index on `games.title`. Search keywords are
    kept by database triggers (decided here, [../database-design.md](../database-design.md) section 12).
    Checks by hand: collection slug format and publication time, lowercase player emails, section key
    format, vote value and exactly one voter, play count, progress size, list order. Deleting a player
    deletes their sessions, tokens, favorites, history, progress and votes (`CASCADE`, so the email can
    register again, P3-BE-14 adjusts the counters first); deleting a game forever removes it from
    collections and sections. In Prisma, `searchVector` is `Unsupported("tsvector")` with
    `@default(dbgenerated())`, so `migrate diff` sees no change. `HOMEPAGE_SECTION_TYPES` is in
    `@zappyo/validation` (`homepage/`), and the enum drift test checks it and `CONTENT_STATUSES`.
  - **Tests (passed):** `packages/database/src/public-experience-schema.integration.test.ts` (15): one vote
    per player and per visitor per game; exactly one voter; vote values; player emails lowercase and
    unique; a deleted player's rows go with them; play count; collection slugs and publication time; a game
    deleted forever leaves collections and sections; a collection cover keeps its media asset; the search
    vector follows the title and both descriptions (markup is not searchable), the tags (added, renamed,
    soft-deleted, restored, removed) and the categories, with many links changed in one statement; the GIN
    and trigram indexes exist. Checked against a real fault: without the tag-rename trigger the tag test
    fails.

### Public catalogue

- [x] **P3-BE-02 — Public game endpoints**
  - **Do:** `GET /v1/games` (filters `category`, `tag`, `list`, `device`), `GET /v1/games/{slug}`,
    `…/related`, `…/play`. Public mappers that include only public fields and ready-to-use media URLs.
    Related = same primary category and shared tags, excluding the game itself. Only `PUBLISHED`, not
    deleted, not disabled games.
  - **Where:** `apps/api/src/modules/games/games.routes.ts`, `games.mapper.ts`, `packages/validation/src/games/`.
  - **Depends on:** P3-BE-01.
  - **Done when:** the website can render lists and a full game page from these responses.
  - **Tests:** unit — the public mapper never outputs internal fields (checked against a field denylist:
    storage keys, scan results, admin ids, notes). Integration — draft, hidden, scheduled, archived, deleted
    and disabled games all give `404` and never appear in lists; each filter; pagination meta; unknown sort
    `400`; `/play` returns the active build URL and changes after an activation; cache headers as documented;
    list query count does not grow with page size (no N+1).
  - **Plan change (P2-BE-24):** the manual order is `games.sort_order`, set by `PUT /v1/admin/games/order`:
    the games an admin placed hold 0, 1, 2…, and every other game holds the same next number. So the
    temporary Popular and Trending rule is `sort_order` ascending, then `published_at` descending, and the
    games nobody placed fall back to newest first. A game created later keeps the default `0` until the next
    save of the order; `GamesService.create` (and `duplicate`) should give it the current "after" number, or
    this step accepts that a new game ranks with the placed ones until then. Decide here, with a test.
  - **Plan change (P2-BE-27):** `GET /v1/games/{slug}` exists already, with the minimal page's fields and
    `play` ([BE-0011](../decisions/BE-0011-minimal-public-game-resource-in-phase-2.md)): grow
    `PublicGameSchema`, `games.public-repository.ts` and `games.public-mapper.ts` rather than starting
    again, keep the mapper's denylist test (`games.public-mapper.test.ts`) and its rule of what is public
    (published, not in the bin, not disabled, something to play). `…/play` gives the same `play` object.
  - **Built (2026-12-15):** decision [BE-0013](../decisions/BE-0013-public-game-orders-badge-and-new-game-position.md).
    `GET /v1/games` (filters `category` — any of a game's categories —, `tag`, `device`; `sort` =
    `popular` (default), `new`, `trending`, `rated`, which is the `list` filter named above; `listOf`
    meta), the grown `GET /v1/games/{slug}` (content blocks, controls, screenshots, visible categories with
    their hue and tags, developer, dates, badge, play count), `…/related?limit=` (same primary category and
    shared visible tags, best first; 12 by default, at most 24) and `…/play` (`public, max-age=30`). Contracts
    in `packages/validation/src/games/public-game.schemas.ts` (`ListPublicGamesQuerySchema`,
    `PublicGameSummarySchema`, `RelatedGamesQuerySchema`, `GAME_BADGES`). The public rule is one Prisma
    filter in `games.public-repository.ts` (the related query repeats it in SQL; both moved to
    `common/catalogue/public-games.ts` at P3-BE-03); hidden or deleted
    categories and tags are left out everywhere. Orders until Phase 7: `new` by publication; `popular` and
    `trending` by `sort_order`, then newest first; `rated` by likes, then Popular. Badge: `NEW` for 14 days
    after publication; `HOT` and `TOP` wait for Phase 7. **`sort_order` decision:** a new or copied game takes
    the largest `sort_order` (the unplaced games' position), read under the order lock, so it ranks with the
    unplaced games, newest first. Game FAQs come with the FAQ module (P4). `playsCount` is public now and
    left the mapper's denylist. `@zappyo/database/testing` gains `createQueryCountingClient` (Prisma query
    events) for query-count tests.
  - **Tests (2026-12-15):** unit — `games.public-mapper.test.ts` 26 (page and tile output, the denylist over
    both, invalid controls dropped, hidden or deleted categories, desktop-only devices, the badge boundary);
    `public-game.schemas.test.ts` 12 (query defaults and refusals, the related limit, an unknown badge).
    Integration — `games.public.integration.test.ts` 47: the full page; the list shows only public games
    (draft, in review, scheduled, hidden, archived, in the bin, disabled, build files deleted all absent);
    each filter, a hidden category or tag matching nothing; the four orders; pagination meta and a page
    beyond the last; `400` for an unknown sort, device, non-slug category, page size 101 and page 0;
    related ranking, limit and `404` for every non-public game; `…/play` follows an activation and is
    `404` for every non-public game; cache headers; the statement count of a list and of related games
    does not change from 1 to 6 games. `games-bulk.routes.integration.test.ts`: a created and a copied game
    take the unplaced position after an order save. A fault check (the related query without the build
    files test) failed as expected. API integration 412/412, API unit 358, validation 342.

- [x] **P3-BE-03 — Public categories and tags**
  - **Do:** `GET /v1/categories` (tree with published-game counts), `GET /v1/categories/{slug}`,
    `GET /v1/tags`, `GET /v1/tags/{slug}`. Only visible items. Include `isIndexable`.
  - **Where:** `apps/api/src/modules/categories/`, `modules/tags/`.
  - **Depends on:** P3-BE-01.
  - **Done when:** counts are right after every publish, unpublish and re-categorise.
  - **Tests:** integration — hidden category absent and `404`; counts change with game status; empty
    category returns an empty list, not an error.
  - **Built (2026-12-15):** decision [BE-0014](../decisions/BE-0014-public-catalogue-counts-and-category-tree.md).
    `GET /v1/categories` (visible categories, flat in tree order with `parentSlug` and `depth`, hue, icon,
    featured and indexable flags, `gamesCount`; a category under a hidden parent is hidden too;
    `public, max-age=300`), `GET /v1/categories/{slug}` (plus description, banner and `ancestors`; FAQs and
    SEO data come with Phase 4), `GET /v1/tags` (paginated; `sort` by `gamesCount` (default `-gamesCount`)
    or `name`; `?category=<slug>` lists the tags of that category's public games with live counts there)
    and `GET /v1/tags/{slug}` (`public, max-age=60`). Contracts in
    `packages/validation/src/categories/public-category.schemas.ts` and `tags/public-tag.schemas.ts`.
    **Count decision:** the stored `games_count` now counts only the games the public sees (a disabled game
    is not counted), disabling and enabling a published game recounts it, and the migration
    `20261215140000_recount_catalogue_without_disabled_games` recounts existing rows. The public rule moved
    to `apps/api/src/common/catalogue/public-games.ts` (a Prisma filter and an SQL fragment), and
    `@zappyo/database` exports Prisma's `sql` tag. Tests get a `createReadyGame` factory (a draft that meets
    the publish requirements).
  - **Tests (2026-12-15):** unit — `categories.public-mapper.test.ts` 3 (tree order and depth, a hidden
    parent hides its branch, ancestors and images only when ready); `public-tag.schemas.test.ts` 4 (sort
    default and refusals, category slug). Integration — `categories.public.integration.test.ts` 7: tree
    order; hidden, deleted and under-hidden categories absent from the tree and `404`; the page with
    ancestors and banner; `400` for a non-slug; the count follows publish, re-categorise, disable, enable,
    bin, restore and unpublish, and always equals the category's public game list total; an empty
    category gives an empty list. `tags.public.integration.test.ts` 8: most used first with a disabled game
    not counted; `sort=name`; counts within a category (a draft not counted); a hidden or unknown category
    gives an empty list; `400`s; the tag page and its `404`s. A fault check (no recount on disable) failed
    both count tests as expected. API integration 427/427, API unit 361, validation 346.

- [x] **P3-BE-04 — Search**
  - **Do:** `GET /v1/search` with `websearch_to_tsquery`, rank by text match then popularity, paginated.
    `GET /v1/search/suggestions` with trigram matching, maximum 8 results. Rate limited. Query length capped.
  - **Where:** `apps/api/src/modules/search/`.
  - **Depends on:** P3-BE-01, P3-BE-02.
  - **Done when:** searching a title, a tag or a category word finds the game; a small typo still suggests it.
  - **Tests:** integration — title match ranks above description match; tag and category words match;
    suggestion with one typo; unpublished games never returned; empty and too-long queries handled; special
    characters do not error; rate limit triggers.
  - **Built (2026-12-15):** decision [BE-0015](../decisions/BE-0015-search-query-rules.md). `GET /v1/search`
    (`websearch_to_tsquery('english', q)` on `search_vector`, ranked by `ts_rank_cd`, then
    `popularity_score`, then the Popular order; paginated tiles) and `GET /v1/search/suggestions` (`q <% title`
    with the word-similarity threshold set to 0.4 for the transaction, closest first, at most 8, none under 2
    characters). `q` is trimmed, at most 100 characters (`SEARCH_QUERY_MAX_LENGTH`), control characters
    `400`, blank gives an empty page. Both use the `search` bucket and `public, max-age=60`. Contracts in
    `packages/validation/src/search/search.schemas.ts`. The search module ranks ids in SQL with the shared
    public rule; the games module's new `summariesByIds` (repository `findSummariesByIds`, also used by
    related games) loads the tiles in that order and checks the rule again. `gamesModule` now returns
    `{ publicGames }` for it. `createReadyGame` takes a title and descriptions.
  - **Tests (2026-12-15):** unit — `search.schemas.test.ts` 6 (blank, trimming, special characters kept, the
    length limit after trimming, control characters); `phase-3-json-schema.test.ts` (every Phase 3 contract
    converts to JSON Schema both ways). Integration — `search.integration.test.ts` 14: a title match above a
    short-description match above a long-description match, even when newer; tag and category names
    match; equal matches by popularity, then newest; stemming, phrases and exclusions; draft, disabled, in
    the bin, unpublished and build-files-deleted games never returned and not counted; pages; missing, blank
    and stop-word queries give an empty page; twelve special-character queries answer `200`; too long and
    control characters `400` (`no-store`); a prefix and a one-letter typo suggest the game; at most eight,
    only public suggestions; none under two characters; the bucket counts both routes per address and leaves
    other routes alone (`429 RATE_LIMITED`). Fault checks (the default 0.6 threshold; the search query
    without the public rule) each failed one test as expected. API integration 441/441, API unit 361,
    validation 364.

- [x] **P3-BE-05 — Collections**
  - **Do:** Admin CRUD and ordered game list; public list and detail (paginated games). Content status
    `DRAFT` / `PUBLISHED`.
  - **Where:** `apps/api/src/modules/collections/`.
  - **Depends on:** P3-BE-01.
  - **Done when:** all collection routes in [../api-design.md](../api-design.md) work.
  - **Tests:** integration — order kept; unpublished games inside a collection are left out publicly; draft
    collection `404` publicly; permission refusals.
  - **Plan change (P3-PL-01 review, 2026-12-15):** a collection has a cover image (`cover_media_id`). The media
    library refuses to delete an asset in use (`MEDIA_IN_USE`, `usageOf` in
    `apps/api/src/modules/media/media.repository.ts`, games and categories today): add collection covers to
    it, with a test.
  - **Built (2026-12-15):** decision [BE-0016](../decisions/BE-0016-collection-rules.md). The eight routes of
    [../api-design.md](../api-design.md) (collections) in `apps/api/src/modules/collections/` (repository,
    mapper, admin service and routes, public service and routes). Admin: list with `q`, `status` and sorts;
    create (`DRAFT` by default, slug from the title, sanitised description, the cover must be an image); edit
    with the `updatedAt` check (`409 STALE_UPDATE`, `409 SLUG_TAKEN`); the first publication sets
    `publishedAt`, which is kept; `PUT …/games` replaces the ordered list (at most 200, games must exist and
    not be in the bin); soft delete; four audit actions. A game in the bin keeps its link, moved after the
    saved list. Public: the list (newest first, live public game count, cover URL) and the page (the
    collection plus one page of game tiles in the admins' order through `summariesByIds`), both `public,
    max-age=60`. Contracts in `packages/validation/src/collections/`. Media: collection covers are in
    `usageOf` (`COLLECTION` / `COVER`), the media list is open to `collections.manage`, and the admin media
    details name the usage type. `readyImageUrlOf` moved to `apps/api/src/common/media/media-urls.ts` for
    categories and collections.
  - **Tests (2026-12-15):** unit — `collections.schemas.test.ts` 7 (create defaults and refusals, the update
    needs `updatedAt` and a change, the game list limit and repeats, list defaults and sorts);
    `phase-3-json-schema.test.ts` now covers the collection contracts. Integration —
    `collections.integration.test.ts` 10: create with slug, sanitised description, cover and audit row; slug
    taken, missing cover and stale edit; the game list keeps the order sent, marks a draft game
    `isVisibleToPlayers: false` and refuses a stale list; unknown and binned games refused, a binned game
    drops out and returns at the end when restored; admin list search and status filter; delete (`404` for
    admins and the public, the slug free again, audit row); `403` for each of the six admin routes without
    `collections.manage`, `401` without a session; the public page leaves out draft and disabled games,
    keeps the order, pages the games, counts only public games, sends `public, max-age=60` and no ids; a
    draft, a collection moved back to draft (with `publishedAt` kept) and an unknown slug are `404`; the
    public list leaves out drafts, puts the newest first and counts public games. `media.routes.integration.test.ts`:
    a `collections.manage` admin may list media, and deleting a collection cover is `422 MEDIA_IN_USE` with
    the usage. Fault checks: with the public game rule removed from the public game ids, or the `PUBLISHED`
    rule removed from public collections, a test fails. API integration 451/451, API unit 361, validation 386,
    admin media component tests 15; typecheck and lint pass in every package.

- [x] **P3-BE-06 — Homepage sections**
  - **Do:** Section types from [../database-design.md](../database-design.md); per-type `settings` schema
    (game count, category, collection, text); admin CRUD, order, visibility, manual game list;
    `GET /v1/homepage` that resolves each visible section to its content in as few queries as possible.
    Seed default sections that match the prototype. Types that depend on the visitor (`RECENTLY_PLAYED`,
    `FAVORITES`) return only their config; the website fills them.
  - **Where:** `apps/api/src/modules/homepage/`, seed.
  - **Depends on:** P3-BE-02, P3-BE-05.
  - **Done when:** an admin can reorder, rename, hide and add sections without code changes.
  - **Tests:** unit — settings schema per type. Integration — order and visibility respected; a section
    pointing at a deleted collection is skipped, not an error; query count is bounded.
  - **Plan change (P3-PL-01 review, 2026-12-15):** the prototype's home blocks map to these types: hero and
    side tiles `FEATURED` (the hero is a featured game, `games.is_featured`), Continue playing
    `RECENTLY_PLAYED`, Trending now `TRENDING`, the leaderboard ad `AD_SLOT` (seeded; the website shows only
    the reserved space until Phase 5), New this week `NEW`, Popular categories `CATEGORIES` (featured
    categories), Most played `MOST_PLAYED`, the intro panel `SEO_TEXT` with `DEVELOPER_CTA` beside it. The
    admin plan's "category row" is the new `CATEGORY` type (one category's games; database-design.md
    section 5). `MOST_PLAYED` orders by `plays_count`, which stays 0 until Phase 7 counts plays, so until
    then it falls back to the temporary Popular rule.
  - **Built (2026-12-15):** decision [BE-0017](../decisions/BE-0017-homepage-section-rules.md). Contracts in
    `packages/validation/src/homepage/`: `HOMEPAGE_SECTION_SETTINGS` (one strict schema with defaults per type),
    `parseHomepageSectionSettings`, `usesManualGames`, the admin shapes and the public union
    `PublicHomepageSectionSchema`. `apps/api/src/modules/homepage/`: admin routes (the seven of
    [../api-design.md](../api-design.md) plus `GET …/section-types`) with the settings check (defaults filled,
    a category or collection that exists, the intro text sanitised), the stale check, whole-order saves,
    hand-picked lists for `MANUAL` and `source: MANUAL` types (the collection rules for binned games), at most
    40 sections and five audit actions; `GET /v1/homepage` resolves each visible section with batched reads and
    leaves out a section with nothing to show. The games module gained `summariesById` and exports
    `PUBLIC_GAME_ORDERS`; the categories module returns `{ publicCategories }` with `listTreeWithIds`.
    `seedHomepageSections` (in `pnpm db:seed`) creates the prototype's nine blocks only on an empty homepage.
  - **Tests (2026-12-15):** unit — `homepage.schemas.test.ts` (every type has a schema and accepts its
    required fields; the prototype defaults; a category or collection section needs its id; unknown fields
    and limits out of range refused; banner links only a site path or `https`; a large tile once;
    `usesManualGames`; edit and list bodies; the public union by type); `phase-3-json-schema.test.ts` covers
    the homepage contracts. Integration — `homepage.integration.test.ts` 13: section types with defaults;
    create at the end with defaults, keys from the title and an audit row; settings that do not fit (`400`
    with `settings.limit`), a missing category or collection; edit with the stale check, a new type from its
    defaults; the intro text sanitised; the order saved only when complete; hand-picked lists in order,
    refused for an unknown game and for `CATEGORIES`, delete with an audit row; `403` for all seven admin
    routes without `homepage.manage`, `401` without a session; the public page keeps the order, leaves out
    hidden and empty sections and shows only `limit` for Continue playing, no ids, `public, max-age=60`; the
    featured section puts featured games first then trending ones; a hand-picked list drops a draft game;
    category, collection and category-card sections resolve while a hidden category and a deleted collection
    are skipped; the same number of statements (18) with ten and twenty sections and more games.
    `seed.integration.test.ts`: the default layout in order, once, never again after an admin deletes a
    section. Fault checks: showing hidden sections, or reading hero images per section, fails a test.

### Cache refresh

- [x] **P3-BE-07 — Cache invalidator and website refresh job**
  - **Do:** `cacheInvalidator.invalidate(tags)`; `revalidate-web-cache` job that calls the website's
    `/internal/revalidate` with the shared secret; one `tagsFor…Change()` function per module; wire every
    Phase 2 and Phase 3 write path (publish, unpublish, edit, activate, category and tag changes,
    collections, homepage, scheduled publishing).
  - **Where:** `apps/api/src/common/cache/cache-invalidator.ts`, `apps/worker/src/maintenance/revalidate-web-cache.job.ts`.
  - **Depends on:** P1-BE-19, P3-BE-02.
  - **Done when:** the mapping in [../caching.md](../caching.md) section 6 is implemented for everything
    built so far. End-to-end proof is P3-PL-02.
  - **Tests:** unit — each tag-mapping function. Integration — publishing a game queues one job with the
    expected tags; bulk action queues one combined job; the job retries when the website is down and logs an
    error when retries run out; invalidation is not sent when the transaction rolls back.
  - **Plan change (P2-BE-27):** the website already caches `GET /v1/games/{slug}` under `game:{slug}` (P2-FE-13).
    Publish, unpublish, hide, archive, disable, delete, activate and rollback must refresh `game:{slug}`
    (and `games`); a slug change refreshes the old and the new slug. Then the website's lifetime for that
    call can go back to `CACHE_LIFETIME_SECONDS.item` (see the P2-FE-13 note).
  - **Plan change (P2-BE-24):** the bulk runner (`games-bulk.service.ts`) calls the one-game service methods
    one game at a time, each in its own transaction. For "one combined job", give it a way to collect each
    game's tags and queue once after the loop (only for the games that succeeded). `PUT /v1/admin/games/order`
    changes Popular and Trending, so it needs its own tags too.
  - **Plan change (P2-PL-07 review, 2026-12-14):** Phase 2 has more write paths that change what the website
    shows than the list above: trash and restore, delete forever (P2-BE-29), the external address
    (P2-BE-22), the game's images (Media tab), category delete and merge, tag rename and delete, bulk "Set
    category" (P2-AD-25), the emergency disable and the game-origin switch-off. Scheduled publishing runs
    through the API's own service (`publish-scheduled-content` calls `internalApi.publishScheduled`), so
    wiring the service covers it. The website's endpoint and secret exist (P3-PL-02 note); the worker needs
    the website's address and `REVALIDATE_SECRET` in its config.
  - **Built (2026-12-15):** decision [BE-0018](../decisions/BE-0018-cache-refresh-rules.md). The tag names
    moved to `packages/validation/src/web-cache/cache-tags.ts` (the website re-exports them) and the job
    contract `REVALIDATE_WEB_CACHE` (1–5,000 tags, 6 attempts) to `maintenance.jobs.ts`.
    `common/cache/cache-invalidator.ts`: `invalidate` (known tags only, de-duplicated, never throws, a
    `clearCachedReads` hook for P3-BE-08) and `combine` (one job for everything inside it).
    `common/catalogue/game-cache-tags.ts`: `runGameChange` loads the game's public facts before and after the
    change in its transaction and `tagsForGameChange` compares them. One `*.cache-tags.ts` per module
    (games, categories, tags, collections, homepage, settings). Wired: game edit (listing or page fields),
    status actions, trash and restore, primary category, media, disable, runtime config, external address,
    build activation and rollback, manual order, the bulk runner and the scheduled-publish run (each one job
    through `combine`), category and tag create, edit, order, merge and delete, collections, homepage
    sections and settings. Delete forever refreshes nothing: the game is already in the bin. The worker:
    `common/website.ts` (`WEB_INTERNAL_URL` and `REVALIDATE_SECRET`, required in production) and
    `maintenance/revalidate-web-cache.job.ts` (100 tags per call; `5xx` or down is retried, `4xx` is not).
    The browser tests' worker gets `WEB_INTERNAL_URL`. The website's 60-second lifetime for game pages stays
    until P3-PL-02 has proved the refresh end to end.
  - **Tests (2026-12-15):** unit — `cache-invalidator.test.ts` 10 (unknown tags dropped, duplicates removed,
    5,000 per job, never throws, `combine` sends one job, also when the work fails, nested calls join);
    `cache-tag-rules.test.ts` (every module rule; games: not public → nothing, publish, hide, page vs listing,
    slug change, collections); `phase-3-jobs.test.ts` (the job contract); the worker's
    `revalidate-web-cache.test.ts` (100 tags per call; no website → a warning) and `config.test.ts` (the
    website settings). Integration — `cache-refresh.integration.test.ts` 14 (publish queues one job with the
    expected tags; hide, disable, bin; a refused change and a stale edit roll back and queue nothing; a draft
    edit queues nothing; a page edit; a slug change; a bulk action and the scheduled run queue one combined
    job; order; category rename; tag delete; collection draft then publish; homepage; settings; a queue that
    refuses the job still answers `200` and logs an error); the worker's
    `revalidate-web-cache.integration.test.ts` 3 on a real queue (retries `503` and `502` then succeeds; down
    → failed after its attempts with an `error` log; `400` → failed at once). Fault check: removing `combine`
    from the bulk runner fails the bulk test.

- [x] **P3-BE-08 — Redis caching of hot reads**
  - **Do:** Cache homepage, category tree, first pages of list endpoints and suggestions as listed in
    [../caching.md](../caching.md) section 4, with version counters for groups. Only after measuring.
  - **Where:** the services of `homepage`, `categories`, `games`, `search`.
  - **Depends on:** P3-BE-07.
  - **Done when:** each cached read has a TTL and an invalidation path, both tested.
  - **Tests:** integration — second read does not hit the database; a relevant change clears it; Redis
    stopped, reads still answer.
  - **Plan change (P2-PL-07 review, 2026-12-14):** the API has a Redis read cache since Phase 1:
    `createCache` in `apps/api/src/common/cache/cache.ts` (`getOrLoad(key, { ttlSeconds, schema }, load)`,
    validated on the way out, answers from the source when Redis is down, tested). Add the version counters
    to it rather than a second helper.
  - **Built (2026-12-15):** decision [BE-0019](../decisions/BE-0019-cached-public-reads.md). Measured first
    (300 public games, local database): homepage 14 statements, suggestions 8, a list page 6, the category
    tree 2. `createCache` gained groups (`group` option, keys `cache:{name}:v{n}`, `invalidateGroups`) and
    `NO_CACHE` for tests of the services. `common/cache/cached-reads.ts` lists the four reads (homepage
    5 minutes, category tree 10, the first page of each unfiltered list 5, suggestions by a hash of the text
    2) and `cachedReadGroupsFor(tags)`; `app.ts` gives it to the cache invalidator as `clearCachedReads`, so
    the website's tags (`home`, `categories`, `games`) clear the Redis reads too. The public homepage,
    categories, games and search services take `cache`. Suggestions are cleared on `games` changes too, not
    only by expiry (caching.md updated). Test helper `forgetCachedReads` for tests that change data straight
    in the database.
  - **Tests (2026-12-15):** unit — `cached-reads.test.ts` (tags to groups, each group once, the time limits);
    `cache.test.ts` (a grouped read and `invalidateGroups` with Redis down). Integration —
    `cache.integration.test.ts` (versioned keys, a cleared group loads again, a read that started before a
    change cannot put the old value back, other groups untouched); `cached-reads.integration.test.ts` 8 (the
    second read of the homepage, the tree, three list orders and the suggestions runs no statement; page 2, a
    category, a device and full search still read the database; each key's time limit and no search text in
    a key; a new game shows at once in the tree count, the newest list, the homepage and the suggestions; an
    unpublished game leaves them at once; a category rename and a homepage section title show at once; a
    description edit keeps every cached read; Redis down: every read still answers from the database). Fault
    check: unhooking `clearCachedReads` fails the three "at once" tests.

### Players

- [x] **P3-BE-09 — Player authentication**
  - **Do:** Register (only when the `registration` setting is on), verify email, login, logout, session,
    forgot and reset password, change password. `__Host-zappyo_session` cookie, `playerSession` plugin,
    CSRF, rate limits. Email templates: verification, password reset. Add the `registration` settings group.
  - **Where:** `apps/api/src/modules/player-auth/`, `apps/worker/src/email/templates/`.
  - **Depends on:** P3-BE-01, P1-BE-12 (shared session helpers), P1-BE-20.
  - **Done when:** a visitor can create an account, verify it and log in.
  - **Tests:** integration — registration off gives a clear refusal; duplicate email answered without
    revealing it exists; verification token single-use and expiring; login, logout, expiry; reset ends
    sessions; a player cookie on an admin route is `401`; an admin cookie on a player route is ignored; rate
    limits.
  - **Built (2026-12-15):** decision [BE-0020](../decisions/BE-0020-player-account-rules.md). Contracts in
    `packages/validation/src/player-auth/` (and `PlayerNewPasswordSchema`, 8–128 characters, not common;
    error code `REGISTRATION_CLOSED`; the `registration` settings group with `isOpen`, off by default, and
    `registrationOpen` in the public settings; three email templates). `common/auth/player-session.ts`: the
    player guard with `config.player` (`'required'` or `'optional'`), `no-store` on those routes, startup
    checks (`/v1/me/` must be `'required'`; no admin route reads it); `playerSessionCookie`; the CSRF hook
    checks the player session's token. `modules/player-auth/`: sessions (30 days idle, 90 absolute, Redis
    copy), register (one answer for every email; a used email gets an "account exists" email), confirm,
    resend, login (one answer; per address and per email), session, logout, log out everywhere, forgot,
    reset (confirms the email, ends every session), change (renews the token). Routes added beyond the plan:
    `POST /v1/auth/verify-email/resend` and `POST /v1/auth/logout-everywhere` (section 11 promises "log out
    everywhere"). The worker renders `player-verify-email`, `player-password-reset` and
    `player-account-exists`. Real delivery still waits for the Gmail app password (Blocked items).
  - **Tests (2026-12-15):** integration — `player-auth.routes.integration.test.ts` 27: registration off is
    `403 REGISTRATION_CLOSED` with no row and no email; a new email gets an unconfirmed account and a 24-hour
    link to the website, no cookie; a used email gets the same answer, no second account and the "account
    exists" email; weak passwords, bad email and blank name refused; another origin refused; the link
    confirms once, then `400 INVALID_TOKEN`; an expired link refused; resend replaces the old link and
    updates an open session at once; login sets the `__Host-` cookie (HttpOnly, Secure, Lax, 90 days) and the
    session read matches; one answer for unknown, wrong and disabled; unconfirmed may log in; nulls for a
    visitor; logout needs the CSRF token, ends the session and clears the cookie; a new login replaces the
    old session; 30-day idle and 90-day absolute expiry; log out everywhere; forgot answers the same and
    emails only an active account; reset once, confirms the email and ends sessions; expired reset refused;
    change needs the current password, ends other sessions and renews the token; a player cookie on an admin
    route is `401`; an admin cookie on a player route is ignored; login limited per email from many
    addresses, registration per address, reset emails per email. Unit — `player-session.test.ts` (the
    startup checks, `401` before the handler), worker `templates.test.ts` (the three emails), validation
    (player passwords, player contracts, the email payloads).

- [x] **P3-BE-10 — Favorites**
  - **Do:** List, add, remove, and a sync endpoint that merges the browser's list once after login.
    Maintain `games.favorites_count` atomically.
  - **Where:** `apps/api/src/modules/player-library/favorites.*`.
  - **Depends on:** P3-BE-09.
  - **Done when:** favorites follow the player across devices.
  - **Tests:** integration — add twice is one row; sync merges without duplicates and ignores unknown or
    unpublished games; a player never sees another player's favorites; counter stays right under
    concurrent adds.
  - **Built (2026-12-15):** decision [BE-0021](../decisions/BE-0021-player-library-rules.md). Module
    `apps/api/src/modules/player-library/` (`favorites.*`, `library.repository.ts`). Games are named by slug
    (`/v1/me/favorites/{slug}`; the route table said `{gameId}`, which the public API never shows). Only
    public games can be added and are listed; favorites need a confirmed email (`403 EMAIL_NOT_VERIFIED`,
    `requireVerifiedPlayer`); the counter moves in the same SQL statement as the rows and leaves the game's
    `updated_at` alone; 1,000 favorites at most (`422 FAVORITES_LIMIT`); sync answers every favorite slug.
  - **Tests (2026-12-15):** integration — `favorites.integration.test.ts` (favorites part, 7): add twice is
    one row and one count, the game's `updated_at` unchanged, remove twice is fine; 8 players adding twice
    and 3 removing twice at once leave the counter at 5; a draft and an unknown slug are `404`; a hidden
    game's favorite leaves the list and its total, and comes back; newest first, page 2; sync merges without
    duplicates and ignores unknown and draft games, and again changes nothing; the limit (`422`, sync adds
    nothing); unconfirmed email `403`, visitor `401`, a player never sees or removes another's. Fault check:
    without the public filter on the count, the hidden-game test fails.

- [x] **P3-BE-11 — Recently played**
  - **Do:** List and sync endpoints backed by `game_play_history`, capped per player (default 50).
  - **Where:** `apps/api/src/modules/player-library/recently-played.*`.
  - **Depends on:** P3-BE-09.
  - **Done when:** the newest plays come first and the list never grows past the cap.
  - **Tests:** integration — ordering; cap enforced; sync merges by latest time.
  - **Built (2026-12-15):** in `player-library` (`recently-played.*`, [BE-0021](../decisions/BE-0021-player-library-rules.md)).
    Sync takes `{ plays: [{ slug, playedAt }] }` (the browser's list after login, or one new play); each game
    keeps its latest time, a future time counts as now, unknown and hidden games are ignored, and only the
    newest 50 (`RECENTLY_PLAYED_LIMIT`) stay. No confirmed email needed.
  - **Tests (2026-12-15):** integration — `favorites.integration.test.ts` (recently played part, 4): newest
    first with each game's latest time, an older time never moves a game back; a future time counts as now,
    unknown and draft games ignored; 53 plays keep the newest 50; works unconfirmed, visitor `401`, a player
    never sees another's.

- [x] **P3-BE-12 — Ratings (like / dislike)**
  - **Do:** Get, set and remove a vote for a logged-in player or an anonymous visitor (visitor hash). One
    vote per voter per game. Atomic `likes_count` / `dislikes_count`. Rating summary shown only above a
    minimum number of votes (setting).
  - **Where:** `apps/api/src/modules/player-library/ratings.*`.
  - **Depends on:** P3-BE-01.
  - **Done when:** the game page can show real vote counts and the visitor's own vote.
  - **Tests:** integration — changing a vote moves both counters correctly; removing a vote; two requests at
    once leave correct counters; below the minimum the summary is `null`; rate limit; anonymous vote merges
    into the account vote after login without double counting.
  - **Plan change (P3-PL-01 review, 2026-12-15):** nothing defines the anonymous voter yet. The visitor hash
    of [../analytics.md](../analytics.md) section 4 changes every day, so it cannot keep one vote per
    visitor. Choose a stable voter id here (for example a random first-party cookie set only when the
    visitor votes, stored as a keyed hash so the raw value never reaches the database), check it against
    the consent rules, and record it in a decision record.
  - **Plan change (P3-BE-02, 2026-12-15):** the `rated` list order sorts by `likes_count` descending, then
    `dislikes_count`, then the Popular order ([BE-0013](../decisions/BE-0013-public-game-orders-badge-and-new-game-position.md)).
    If the summary needs a minimum number of votes, decide here whether `rated` should follow the same
    rule (for example a stored score), and add the rating summary to `PublicGameSummarySchema` and
    `PublicGameSchema`.
  - **Built (2026-12-15):** [BE-0022](../decisions/BE-0022-ratings-and-the-anonymous-voter.md).
    `GET`/`PUT`/`DELETE /v1/games/{slug}/rating` (`ratings.routes.ts`, `.service.ts`, `.repository.ts`),
    answering `{ myVote, summary }`. A player votes as the player; a visitor by the `__Host-zappyo_voter`
    cookie, set only with a vote and stored as an HMAC (`common/crypto/voter-hash.ts`). A request with both
    moves the visitor's votes to the player first (the player's vote wins) and clears the cookie. The vote
    row is locked (`FOR UPDATE`, insert `ON CONFLICT DO NOTHING` then a second pass) and the counters move in
    the same transaction in plain SQL. New settings group `player` (`ratingMinimumVotes`, default 10), read
    through the Redis cached read `settings:player`; saving it also refreshes `games` and `home`. `rating`
    added to `PublicGameSummarySchema` and `PublicGameSchema` (`null` below the minimum; an old cached
    answer reads as `null`). The `rated` order stays as BE-0013 decided. Admin screen for the group: new
    step P3-AD-10.
  - **Tests (passed):** `ratings.integration.test.ts` (7): a vote counted once, a changed vote moves both
    counters, taking it back, the game's `updated_at` unchanged; 24 requests at once from 6 players leave the
    counters equal to the rows, and so do 12 removals at once; `404` for a hidden game (and no cookie), `400`
    for a value other than 1 or -1; the summary `null` below the minimum on the rating and the game page;
    the voter cookie (only on a vote, `HttpOnly`, only a hash stored); the merge after login (no double
    count, the player's vote wins, the cookie cleared); the `rating` rate limit per address. A fault check
    (a changed vote not lowering the old counter) failed 3 of them. Unit: `games.public-mapper.test.ts`
    (the summary and the minimum), `voter-hash.test.ts`, `cached-reads.test.ts`, `cache-tag-rules.test.ts`;
    validation `ratings.schemas.test.ts` (5).

- [x] **P3-BE-13 — Saved progress**
  - **Do:** Load and save endpoints for SDK-capable games only, with a size limit per save (setting).
  - **Where:** `apps/api/src/modules/player-library/progress.*`.
  - **Depends on:** P3-BE-09.
  - **Done when:** a game with the `PROGRESS` capability can store and read one save per player.
  - **Tests:** integration — game without the capability refused; oversize save `413`; only the owner reads
    it; invalid JSON refused.
  - **Plan change (P2-PL-07 review, 2026-12-14):** the capability is `PROGRESS` in
    `packages/validation/src/games/runtime-config.schemas.ts`; the player refuses `progress_save` and
    `progress_load` today (`REFUSED_ANSWERS` in `packages/game-adapters/src/messaging/host-messenger.ts`),
    with a rate limit of 6 saves a minute (`rate-limiter.ts`). Keep the API's limits in step with it.
  - **Built (2026-12-15):** `GET`/`PUT /v1/me/progress/{slug}` in `progress.repository.ts`,
    `progress.service.ts` and `progress.routes.ts`; contracts in
    `packages/validation/src/player-library/progress.schemas.ts` (`PROGRESS_MAX_BYTES` 16 KB,
    `progressSizeOf`); the setting `progressMaxBytes` in group `player` (1,024–16,384, default 16,384); error
    code `PROGRESS_NOT_SUPPORTED`. A confirmed email is needed, as BE-0020 set for saved progress; `null`
    clears the save; no extra rate bucket (decision
    [BE-0023](../decisions/BE-0023-saved-progress-rules.md)).
  - **Tests (passed):** `progress.integration.test.ts` (7): one save per player and game, the last winning,
    `size_bytes` kept; `null` clears it; `422 PROGRESS_NOT_SUPPORTED` without the capability, `404` for a
    hidden or unknown game; `413` past the SDK limit and past a lowered setting, the last save kept; another
    player reads nothing and a visitor gets `401`; `403 EMAIL_NOT_VERIFIED`; `400` for broken JSON and a
    body without `data`. A fault check (capability and size checks loosened) failed 2 of them. Unit:
    validation `progress.schemas.test.ts` (5), `ratings.schemas.test.ts`; game-adapters
    `progress-limits.test.ts` (the API's limit equals the SDK's `MAX_PROGRESS_BYTES`).

- [x] **P3-BE-14 — Account settings and deletion**
  - **Do:** Update display name and preferences; delete account with its favorites, history, progress and
    rating links; end all sessions.
  - **Where:** `apps/api/src/modules/player-auth/account.*`.
  - **Depends on:** P3-BE-10 to P3-BE-13.
  - **Done when:** after deletion no personal data of that player remains, and vote counters stay consistent.
  - **Tests:** integration — all rows removed; counters adjusted; the email can register again.
  - **Built (2026-12-15):** `PATCH` and `DELETE /v1/auth/account` in `account.repository.ts`,
    `account.service.ts` and `account.routes.ts`; preferences in
    `packages/validation/src/player-auth/player-preferences.schemas.ts` (`{ theme }`, dark by default, read
    leniently by `playerPreferencesOf`) and carried by the session, its Redis copy and `PlayerSchema`.
    Deletion needs the password, ends every session first, then in one transaction locks the account row,
    removes favorites and votes while lowering their counters, and deletes the account (the foreign keys
    take the rest). The unused `removeAllVotesOf` of the ratings repository is gone (decision
    [BE-0024](../decisions/BE-0024-player-account-settings-and-deletion.md)).
  - **Tests (passed):** `account.integration.test.ts` (6): name and preferences change and another
    device's session sees them; empty change, unknown field and bad theme `400`; `401` without a session;
    a wrong or missing password changes nothing; deletion removes the account, its sessions, tokens,
    favorites, play history, votes and saves, lowers `favorites_count`, `likes_count` and
    `dislikes_count` by exactly its share (another player's stay), and logs out both devices at once; the
    email registers again as a new account. Fault checks (no favorites counter decrease; sessions not
    ended first) each failed the deletion test. `player-auth.routes.integration.test.ts` (login answers
    `preferences`); validation `player-preferences.schemas.test.ts` (5).

- [x] **P3-BE-15 — Game tiles for a list of slugs** *(added 2026-12-15 for P3-FE-10 and P3-FE-11)*
  - **Do:** An anonymous endpoint that turns the game slugs a visitor keeps on their device (favorites and
    recently played, [FE-0005](../../frontend/decisions/FE-0005-anonymous-favorites-in-local-storage.md))
    into game tiles. No other public endpoint takes a list of slugs.
  - **Where:** `POST /v1/games/lookup` in `apps/api/src/modules/games/games.routes.ts`,
    `games.public-service.ts` and `games.public-repository.ts`; `GamesLookupBodySchema` and
    `GAMES_LOOKUP_MAX` (500, the website's favorites limit) in
    `packages/validation/src/games/public-game.schemas.ts`.
  - **Depends on:** P3-BE-02.
  - **Done when:** the answer holds only public games, in the order given, each once, and is never cached; a
    list longer than the limit is refused.
  - **Tests:** integration — order and duplicates, games players cannot see left out, `no-store`, `400` for
    an empty list, 501 slugs, a bad slug, an extra field or no `slugs`; 500 slugs accepted; another site's
    `Origin` refused; the query count does not grow with the list.
  - **Built (2026-12-15):** `POST` because 500 slugs do not fit in a web address; the body is
    `{ slugs: [...] }` (strict), the answer `{ data: [game tile] }` with the list's tile fields and
    `Cache-Control: no-store` (the answer depends on the visitor's list). The public game rule is the
    list's (`public-games.ts`). Like every `POST`, it needs the website's `Origin`; it has no session and
    so no CSRF token. `FAVORITES_SYNC_MAX` stays 200: the website sends a longer list to the sync route in
    parts.
  - **Tests (passed):** `games.public.integration.test.ts` (50 in the file): the four lookup tests above
    and the lookup in the query-count test (one slug and six slugs use the same number of queries).

- [x] **P3-BE-16 — The website server's own requests are not rate limited per IP** *(added 2026-12-15)*
  - **Do:** Stop the website's server, which makes every page render from one address, from using up the
    `global-public` (and `search`) budget meant for one client.
  - **Where:** `apps/api/src/common/rate-limit/rate-limit-hook.ts`, `common/http/internal-caller.ts`,
    `config/config.ts`; the website's `lib/config.ts`, `services/api-base-url.server.ts` and `api-client.ts`;
    `.env.example`.
  - **Depends on:** P1-BE-07 (rate limits), P1-FE-05 (the API client).
  - **Done when:** the website's server requests are never refused for its address, a browser's still are,
    and the secret never reaches a browser bundle.
  - **Tests:** integration — with the right secret three requests pass a bucket of one; a wrong secret and no
    secret are counted; with no secret configured the header is ignored. Unit — the API config (optional,
    empty is none, 32 characters, required in production); the website config; the API client sends the
    header on the server only.
  - **Built (2026-12-15):** `X-Website-Secret` from `API_WEBSITE_SECRET`, compared in constant time
    (`isWebsiteServer`); a matching request skips every IP bucket and gains nothing else
    ([BE-0025](../decisions/BE-0025-website-server-requests-are-not-rate-limited-per-ip.md)). The website
    adds it in `buildRequest` on the server only, from `serverOnlyHeaders()` in the `server-only` file; the
    browser file's version returns nothing.
  - **Tests (passed):** `rate-limiter.integration.test.ts` (8, 2 new); a fault check (the exemption turned
    off) failed the new test. `config.test.ts` (20: required in production with the https rule in one
    error; optional elsewhere). Website: `config.test.ts`, `api-client.test.ts` and
    `api-client.server.test.ts` (330 website unit tests pass).

- [x] **P3-BE-17 — A Featured filter on the admin games list** *(added 2026-12-15 for P3-AD-06)*
  - **Do:** Add `featured` (`true` or `false`) to `ListGamesQuerySchema` and the games list filter, so the
    admin games list can show the featured games only, or the others.
  - **Where:** `packages/validation/src/games/games.schemas.ts`; `apps/api/src/modules/games/`
    (`games.repository.ts`, `games.service.ts`).
  - **Depends on:** P2-BE-09 (games list).
  - **Done when:** `GET /v1/admin/games?featured=true` lists only featured games, `featured=false` the others,
    and any other value is `400`.
  - **Tests:** unit — the query schema takes `true` and `false` and refuses other values; integration — the
    games list filtered by `featured`.
  - **Built (2026-12-15):** `featured` in `ListGamesQuerySchema`; `GameListFilter.featured` (a boolean) adds
    `isFeatured` to the list's `where`.
  - **Tests (passed):** `games.schemas.test.ts` (43 in the games folder), `games.routes.integration.test.ts`
    (15: `featured=true`, `featured=false` and `featured=yes` refused with `400`).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Public mappers (no internal fields), tag-mapping functions, section settings schemas, related-games logic | Vitest |
| Integration | Visibility rules on every public endpoint, filters and pagination, search ranking and typo tolerance, collections, homepage resolution, cache invalidation and the refresh job, Redis cache behaviour, player auth, favorites, recently played, ratings under concurrency, progress, account deletion | Vitest + real Postgres/Redis |
| End-to-end | Scenarios 8 and 12 are owned by P3-PL-04; cache refresh proof by P3-PL-02 | Playwright |
| Manual checks | Read `EXPLAIN ANALYZE` for the list, search and homepage queries with a seeded catalogue of a few thousand games | — |

## Definition of done

- [x] All steps ticked.
- [x] All tests listed above pass in CI (integration job green on 8488c4e, 5b42847 and acd14ef).
- [x] Lint and type-check pass.
- [x] No public endpoint returns unpublished data or internal fields (covered by tests).
- [x] kyp docs updated (list below; checked in the phase review P3-PL-05).

## Docs to update when this plan is finished

- [../api-design.md](../api-design.md), [../database-design.md](../database-design.md) (search method in section 12).
- [../caching.md](../caching.md) — real TTLs and any tag change (also update the frontend doc in the same commit).
- [../auth-and-permissions.md](../auth-and-permissions.md) — player session numbers as built.
- [../decisions/BE-0002-separate-admin-and-player-accounts.md](../decisions/BE-0002-separate-admin-and-player-accounts.md),
  [../decisions/BE-0003-sessions-in-postgres-with-redis-cache.md](../decisions/BE-0003-sessions-in-postgres-with-redis-cache.md) — status.
- [../README.md](../README.md) — current state line.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P3-BE-09 (real email delivery only) | The owner's Gmail address and app password (Gmail is the chosen SMTP server). Built and tested with a capture transport. | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-06 | P2-BE-24: notes added to P3-BE-02 (what `sort_order` holds after a manual-order save; new games keep `0`) and P3-BE-07 (bulk actions run one game at a time; the order route needs tags). |
| 2026-12-06 | P2-BE-27: `GET /v1/games/{slug}` was built in Phase 2 (minimal page and `play`, [BE-0011](../decisions/BE-0011-minimal-public-game-resource-in-phase-2.md)). Notes added to P3-BE-02 (grow it) and P3-BE-07 (refresh `game:{slug}` on every change that affects it). |
| 2026-12-14 | Reviewed against Phase 2 as built (P2-PL-07): notes on P3-BE-01 (the vote and favorite counters exist), P3-BE-07 (Phase 2's other write paths; the website endpoint exists), P3-BE-08 (the Redis cache helper exists) and P3-BE-13 (the capability name and the player's current refusal). P3-PL-01 still runs at phase start. |
| 2026-12-15 | **Reviewed at phase start (P3-PL-01).** Notes on P3-BE-05 (collection covers in the media "in use" check), P3-BE-06 (prototype blocks to section types; the new `CATEGORY` type; Most played until Phase 7) and P3-BE-12 (a stable anonymous voter id, with a decision record). |
| 2026-12-15 | P3-BE-01 built: the Phase 3 tables, the search columns and indexes, and the triggers that keep `search_keywords` current (the method is recorded in database-design.md section 12). |
| 2026-12-15 | P3-BE-02 built: the public game list, page, related games and `…/play` ([BE-0013](../decisions/BE-0013-public-game-orders-badge-and-new-game-position.md): named orders, the NEW badge rule, new games take the unplaced position). Note added to P3-BE-12 (the Top rated order). |
| 2026-12-15 | P3-BE-03 built: public categories and tags ([BE-0014](../decisions/BE-0014-public-catalogue-counts-and-category-tree.md): stored counts leave out disabled games and are recounted on disable and enable; tag counts within a category are live; the tree is flat and a hidden parent hides its branch). The public game rule moved to `apps/api/src/common/catalogue/public-games.ts`. |
| 2026-12-15 | P3-BE-04 built: search and suggestions ([BE-0015](../decisions/BE-0015-search-query-rules.md): blank text is an empty answer, 100-character limit, text rank then popularity, trigram suggestions at word similarity 0.4). |
| 2026-12-15 | P3-BE-05 built: collections ([BE-0016](../decisions/BE-0016-collection-rules.md): the first publication date is kept, games players cannot see may be listed but are never public, a binned game keeps its link at the end, the page returns game tiles with a live count, the cover is a media usage and the media list is open to `collections.manage`). |
| 2026-12-15 | P3-BE-06 built: homepage sections ([BE-0017](../decisions/BE-0017-homepage-section-rules.md): a settings schema per type, automatic rules until Phase 7, a typed public answer, sections with nothing to show left out, a fixed query budget; `GET /v1/admin/homepage/section-types` added; the seed creates the prototype layout on an empty homepage). |
| 2026-12-15 | P3-BE-07 built: the website cache refresh ([BE-0018](../decisions/BE-0018-cache-refresh-rules.md): game tags from before-and-after facts, one `*.cache-tags.ts` per module, one job per bulk action or scheduled run, a refresh that never fails the request; tag names shared through `@zappyo/validation`; the worker's website client). |
| 2026-12-15 | P3-BE-08 built: Redis caching of the homepage, the category tree, the first page of each unfiltered list and the suggestions ([BE-0019](../decisions/BE-0019-cached-public-reads.md): measured first; version-counter groups in `createCache`; cleared through the cache invalidator by the website's tags; suggestions now cleared on game changes too). |
| 2026-12-15 | P3-BE-09 built: player accounts ([BE-0020](../decisions/BE-0020-player-account-rules.md): one answer for every email, unconfirmed accounts may log in, `config.player` on each route with startup checks, player CSRF; resend and log-out-everywhere routes added). |
| 2026-12-15 | P3-BE-10 and P3-BE-11 built: favorites and recently played ([BE-0021](../decisions/BE-0021-player-library-rules.md): games by slug, only public games, favorites need a confirmed email, counters in the same SQL statement, 1,000 favorites, 50 recent games). |
| 2026-12-15 | P3-BE-12 built: ratings with the anonymous voter cookie, the merge after login and the settings group `player` ([BE-0022](../decisions/BE-0022-ratings-and-the-anonymous-voter.md)). Admin step P3-AD-10 added for the group's screen. |
| 2026-12-15 | P3-BE-13 built: saved progress for games with the `PROGRESS` capability, a confirmed email needed, size from the setting `progressMaxBytes` ([BE-0023](../decisions/BE-0023-saved-progress-rules.md)). |
| 2026-12-15 | P3-BE-14 built: account name and preferences, and deletion with the password that removes every row and lowers the counters ([BE-0024](../decisions/BE-0024-player-account-settings-and-deletion.md)). All backend steps are built; the definition of done waits for CI. |
| 2026-12-15 | P3-BE-15 added and built for the website's device favorites and recently played: `POST /v1/games/lookup` turns up to 500 slugs into public game tiles, in the order given, never cached. |
| 2026-12-15 | P3-BE-16 added and built: the website server's own requests carry `X-Website-Secret` and are not counted per IP ([BE-0025](../decisions/BE-0025-website-server-requests-are-not-rate-limited-per-ip.md)); the website's browser tests had hit `429`. |
| 2026-12-15 | P3-BE-17 added and built for P3-AD-06: `featured` filter on `GET /v1/admin/games`. |
| 2026-12-16 | Phase review (P3-PL-05): api-design.md, database-design.md (status, games indexes, search columns), caching.md, security.md rate-limit buckets, auth-and-permissions.md (player sessions, voter cookie), BE-0003 and the README brought up to date; definition of done ticked; **plan done**. |
