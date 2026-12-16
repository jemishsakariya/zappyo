# Phase 3 — Public Gaming Experience · Frontend

| | |
|---|---|
| **Status** | Done (2026-12-16) |
| **Area** | Frontend |
| **Depends on** | Frontend Phases 1 and 2 done. Backend Phase 3: public catalogue, homepage sections, search, votes, favorites and history sync, player authentication. |
| **Last updated** | 2026-12-16 |

## Goal

At the end of this plan the public website is the product a visitor uses: the homepage with every section
from the prototype, all list pages, the full game page, search, favorites, recently played and optional
player accounts — on desktop, tablet and phone, in both themes, with real data. The built pages match the
owner's prototype.

## Read first

- [../prototype-reference.md](../prototype-reference.md) — all of it
- [../ui-ux-design-system.md](../ui-ux-design-system.md) — all of it
- [../routing-and-rendering.md](../routing-and-rendering.md)
- [../conventions.md](../conventions.md)
- [../game-player.md](../game-player.md) (section 12, hooks into the site)
- [../performance.md](../performance.md)
- [../../backend/api-design.md](../../backend/api-design.md)
- Decisions [FE-0005](../decisions/FE-0005-anonymous-favorites-in-local-storage.md),
  [FE-0006](../decisions/FE-0006-url-state-instead-of-a-global-store.md),
  [FE-0007](../decisions/FE-0007-real-page-urls-for-pagination.md)

## In scope / Out of scope

- **In:** catalogue components, homepage, list pages (`/games`, `/new-games`, `/popular-games`,
  `/trending-games`, `/category/{slug}`, `/tag/{slug}`, `/collection/{slug}`), search, favorites, recently
  played, the full game page, votes, share, ad slot placeholders with reserved sizes, player accounts,
  responsive and visual polish. Each page gets a basic title and description.
- **Out:** full metadata, canonical rules, sitemaps, JSON-LD, redirects, CMS pages, blog, FAQ page
  (Phase 4); real ads and consent (Phase 5); the report dialog, contact and submission forms (Phase 6 —
  the "Report a problem" link is not shown until then); analytics events (Phase 7). Until Phase 7, popular
  and trending lists show whatever order the API returns, which may be manual or by date.

## Steps

### Catalogue building blocks

- [x] **P3-FE-01 — Catalogue services and formatting helpers**
  - **Do:** Add services for game lists, categories, tags, collections and homepage sections, with cache
    tags. Add helpers: compact play counts (`133K`, `4.9M`), relative and absolute dates with `Intl`, and
    the list query parser (`page`, `sort`).
  - **Where:** `apps/web/services/`, `apps/web/features/catalog/lib/`, `packages/utilities` if shared.
  - **Depends on:** backend public catalogue resources.
  - **Done when:** every list page can get typed, paginated data with one call.
  - **Tests:** unit — formatting at boundaries (999, 1,000, 999,999, 1,000,000); parser defaults, invalid
    values, unknown parameters; services set the documented tags.
  - **Built:** `features/catalog/lib/format.ts` (`formatCompactCount`, `formatCount`, `formatDate` in UTC,
    `formatRelativeDate`) and `list-query.ts` (`parsePage`, `parseSort`, `parseListQuery`,
    `isBeyondLastPage`: a bad value becomes the default; a page past the last is a 404 for the page to
    return). One service per resource: `games` (`listGames`, `listRelatedGames`), `categories`, `tags`,
    `collections` (`getCollectionPage`), `homepage`, `search` (`searchGames` is never cached;
    `searchSuggestions` asks nothing under 2 characters). `services/catalog-request.ts` holds the shared
    cached read and the "null on 404 or a bad slug" rule. Lists use the list cache time, single items the
    item time. Packages were not needed: nothing here is shared with the admin panel yet.
  - **Tests (passed):** 13 test files, 83 tests in `apps/web` — compact counts at 999, 1,000, 999,999 and
    1,000,000; dates in UTC and relative units; parser defaults, bad values, unknown parameters and the
    last page; every service's path, query and cache tags (`games`, `category:{slug}`, `tag:{slug}`,
    `collection:{slug}`, `home`, …). Fault check: removing the category tag from `listGames` failed 2 tests.

- [x] **P3-FE-02 — Game tiles, cards and grids**
  - **Do:** Build `GameTile` (1×1 and 2×2), `HeroSideTile`, `GameCard` (4:3 and 16:10), `TileGrid`,
    `GameGrid` and their skeletons. Images with `next/image`, correct `sizes`, the category swatch as
    placeholder. One badge at most, from API data. Every tile and card is a link. The favorite heart marker
    is a small island.
  - **Where:** `apps/web/features/catalog/components/`.
  - **Depends on:** P3-FE-01.
  - **Done when:** the grids match the prototype at 118px tiles and 180px cards and reflow fluidly.
  - **Tests:** component — link `href`, title, badge variant, no badge when none, rating hidden when the
    API returns none, 2×2 span, skeleton sizes. Playwright — gallery screenshots in both themes.
  - **Plan change (P3-BE-02, 2026-12-15):** tiles and cards read `PublicGameSummarySchema`
    (`GET /v1/games`, `…/related`): `thumbnailUrl`, `iconUrl`, `primaryCategory.colorHue` (the placeholder
    swatch; `null` means the default colour), `badge` and `playsCount`. Until Phase 7 the API gives only the
    `NEW` badge ([BE-0013](../../backend/decisions/BE-0013-public-game-orders-badge-and-new-game-position.md)).
    No rating field exists before P3-BE-12, so the rating stays hidden.
  - **Plan change (P3-BE-12, 2026-12-15):** tiles and the game page now carry `rating`:
    `{ likes, dislikes, likePercent }`, or `null` below the minimum number of votes (settings group `player`,
    [BE-0022](../../backend/decisions/BE-0022-ratings-and-the-anonymous-voter.md)). Show it only when it is
    not `null`.
  - **Plan change (P3-FE-02, 2026-12-15):** the heart marker is built here as `HeartMarker`, drawn beside
    the card's link through a `marker` slot (`GameGrid`'s `markerFor`); P3-FE-10 fills the slot with the
    island that reads `useFavorites`. The hover preview (the admin's 4:3 GIF) waits until the API sends it:
    `PublicGameSummarySchema` has no preview field yet. Game images use the variant loader of
    [FE-0023](../decisions/FE-0023-game-images-pick-their-media-variant.md).
  - **Built:** in `features/catalog/components/`: `GameArt` (the swatch box with the image on top, the
    variant loader, `alt=""` because the link names the game), `GameBadge`, `GameRating`, `GameTile` (1×1 and
    2×2), `HeroSideTile`, `GameCard` (4:3 list and 16:10 strip), `HeartMarker`, `TileGrid` (118px tiles, the
    large positions span 2×2), `GameGrid` (180px cards) and the skeletons. The gallery page
    `/internal/gallery/games` shows each of them.
  - **Tests (passed):** 2 files, 22 tests — link `href`, title, each badge variant, no badge when none, no
    rating when the API sends `null`, the 2×2 span, skeleton sizes, the variant picked per width. Playwright
    (Desktop and Phone Chromium): axe on the gallery page, and its screenshots in both themes (the baselines
    were drawn by CI's Chromium, see [testing](../../testing.md)).

- [x] **P3-FE-03 — Section and row components**
  - **Do:** Build `SectionHeader`, `Hero`, `PlayPill`, `ContinueCard`, `MostPlayedRow`, `CategoryCard`,
    `ContentPanel`, and the horizontal strip container (keyboard and touch scrolling, no page-level
    sideways scroll).
  - **Where:** `apps/web/features/home/components/`, `apps/web/features/catalog/components/`.
  - **Depends on:** P3-FE-02.
  - **Done when:** each matches its spec in the design system.
  - **Tests:** component — content and links; category card uses the hue; the strip is reachable and
    scrollable with the keyboard. Playwright — gallery screenshots.
  - **Plan change (P3-PL-01 review, 2026-12-15):** `plays_count` stays 0 until Phase 7 counts plays. Show a
    play count (hero, Most played, cards) only when the API gives more than 0, as with ratings: no number
    is ever invented.
  - **Built:** `SectionHeader`, `HorizontalStrip` (a named, focusable region: arrow keys and touch scroll
    it, the page itself never scrolls sideways), `CategoryCard` (the category hue) and `ContentPanel` in
    `features/catalog/components/`; `PlayPill`, `Hero` (one link; plays only when more than 0),
    `ContinueCard` and `MostPlayedRow` in `features/home/components/`. The gallery page
    `/internal/gallery/sections` shows each of them.
  - **Tests (passed):** 2 files, 14 tests — content and links, the hue on the category card, no play count
    at 0, the strip is focusable and named. Playwright (Desktop and Phone Chromium): the strip scrolls with
    the arrow key and the page has no sideways scroll; axe; screenshots in both themes (drawn by CI).

### Homepage

- [x] **P3-FE-04 — Homepage with configurable sections**
  - **Do:** Build the section renderer: it takes the ordered list of homepage sections from the API and
    renders the matching component for each type (hero with side tiles, trending tile grid with category
    chips, new-games strip, popular categories, most played, intro panel, plus the extra types recommended,
    favorites and promotional banner). Unknown types are skipped and logged. Non-essential sections stream
    with `Suspense`. Replace the Phase 1 placeholder home.
  - **Where:** `apps/web/app/page.tsx`, `apps/web/features/home/`.
  - **Depends on:** P3-FE-03; backend homepage sections resource.
  - **Done when:** the home page shows the sections in the order, with the titles and visibility, set in
    the admin panel, and matches the prototype's home screenshot with the seed layout.
  - **Tests:** unit — the renderer maps each type and skips unknown ones. Playwright — sections appear in
    the configured order; a hidden section is absent; changing the order in the API plus revalidation
    changes the page; hero is one link to its game; LCP image has priority; screenshots in both themes.
  - **Plan change (P3-BE-06, 2026-12-15):** read `GET /v1/homepage`: `{ data: PublicHomepageSection[] }`, a
    union on `type` (`PublicHomepageSectionSchema`). `FEATURED` gives `label`, `games` (the first is the hero)
    and `heroImageUrl` (fall back to the thumbnail when `null`); `TRENDING` gives `largeTilePositions` and the
    chip `categories`; `CATEGORY` and `COLLECTION` give the category or collection for "See all";
    `RECENTLY_PLAYED` and `FAVORITES` give only `limit`; `PROMO_BANNER`, `SEO_TEXT`, `AD_SLOT` and
    `DEVELOPER_CTA` give their text. The API already leaves out sections with nothing to show
    ([BE-0017](../../backend/decisions/BE-0017-homepage-section-rules.md)). `pnpm db:seed` creates the
    prototype's layout.
  - **Plan change (P3-FE-04, 2026-12-15):** no section streams on its own with `Suspense`: the API resolves
    every section in one answer with a fixed number of queries (BE-0017), so there is nothing slower to wait
    for; the page's loading state is the one the shell already has. The visitor's own sections
    (`RECENTLY_PLAYED`, `FAVORITES`) are drawn by P3-FE-11 and P3-FE-10 (done), and `AD_SLOT` by P3-FE-14; until
    then the renderer draws nothing for them. The homepage service reads each section on its own, so a
    section the website cannot read is skipped and logged (`logServerWarning`) and the rest still show. The
    intro text and the developer block share one panel, as in the prototype, when they come one after the
    other. The page's one `h1` is "{site name}: {tagline}", read by screen readers and search engines only
    (the prototype has no visible title). The seed has no games, so the browser tests use a layout of their
    own with the seed's section types (see [testing](../testing.md)); the shell screenshots moved to the
    404 page, which never changes.
  - **Built:** `features/home/components/homepage-sections.tsx` (`HomepageSections`: hero with up to 4 side
    tiles, trending tiles with category chips, game strips for new, hand-picked, category and collection
    sections with their "See all" links, recommended tiles, most played, popular categories, promotional
    banner, intro and developer panel), `promo-banner.tsx`, `lib/homepage-blocks.ts`; `components/rich-text.tsx`
    with `lib/sanitize-rich-text.ts` for the intro text; `services/homepage.service.ts` reads each section
    on its own; `app/page.tsx` is the real homepage (indexable in production; title "{site name}: {tagline}").
  - **Tests (passed):** Vitest `homepage-sections.test.tsx` (6: each type's component, the visitor's and ad
    sections drawn by later steps), `homepage-blocks.test.ts` (4), `homepage.service.test.ts` (2: an
    unreadable section is skipped and logged), `rich-text.test.tsx` and `sanitize-rich-text.test.ts`,
    `app/page.test.tsx` (3). Playwright `home.spec.ts` (8, Desktop Chromium, in CI): the sections in the
    configured order with their titles; a hidden section and the undrawn types are absent; the hero is one
    link with the only `fetchpriority="high"` image; no axe violations in either theme; screenshots in both
    themes on desktop and phone, drawn by CI's Chromium; a new order shows only after the refresh.

### List pages

- [x] **P3-FE-05 — List page layout**
  - **Do:** Build `ListBanner`, the list page template (breadcrumb, banner, optional tag pills, grid, empty
    state, ad slot position, pagination) and wire `SortSwitch` and `Pagination` to `?sort=` and `?page=`.
    A page beyond the last returns 404.
  - **Where:** `apps/web/features/catalog/`.
  - **Depends on:** P3-FE-02.
  - **Done when:** one template renders every list variant from props.
  - **Tests:** component — banner with hue, title, description; sort links keep other parameters and drop
    `page`; pagination links are correct at the first, middle and last page.
  - **Built:** `ListBanner` (tint, tilted swatch shape, `h1`, description, the sort switch on the right;
    neutral colours without a hue) and `ListPage`, the one template: breadcrumb, banner, optional pills,
    `GameGrid` or the empty state ("Browse all games" by default), the in-feed ad slot only from seven
    games (`AD_SLOT_MIN_GAMES`; the `AdSlot` itself comes with P3-FE-14), `Pagination`, then extra blocks.
    A list passes `hrefForSort` and `hrefForPage` built with `routes.*`, so the links keep the list's own
    parts (slug, search text), a new sort starts at page 1, and page 1 and the default sort never appear in
    a URL. A page beyond the last calls `notFound()` inside the template, so every list gets the 404.
    `lib/sort-options.ts` holds the switch's labels (Popular, Newest, Top rated).
  - **Tests (passed):** `list-page.test.tsx`, 12 tests — banner hue, title and description, and the
    neutral banner; sort links (same list, page 1, current one marked); no switch on a one-order list;
    pagination links on the first, middle and last page; 404 past the last page but not on an empty page 1
    (fault check: without the `notFound()` call that test fails); empty state; ad slot only from seven
    games; pills and extra blocks.

- [x] **P3-FE-06 — Category pages**
  - **Do:** Build `/category/{slug}`: banner with the category hue and description, related tag pills,
    games, pagination, and the "About + FAQ" panel shown only when the category has that content. Add the
    sidebar's "Categories" group (divider, `label-mono` heading, `SidebarCategoryItem` with swatch, name and
    game count) from the categories shown in the sidebar; P1-FE-11 built the sidebar without it.
  - **Where:** `apps/web/app/(catalog)/category/[slug]/`, `apps/web/features/navigation/`.
  - **Depends on:** P3-FE-05.
  - **Done when:** it matches the prototype's category screenshot with real data.
  - **Tests:** Playwright — games listed; sort changes URL and order; page 2 link works; beyond-last page
    is 404; unknown or hidden category is 404; the panel is absent when there is no long description;
    screenshot vs the prototype layout.
  - **Plan change (P3-BE-03, 2026-12-15):** the page reads `GET /v1/categories/{slug}` (description,
    banner, hue, `ancestors` for the breadcrumb; `404` for a hidden category or one under a hidden parent),
    the tag pills read `GET /v1/tags?category=<slug>` (only the tags of that category's games, each counted
    there, most used first), and the sidebar group reads `GET /v1/categories` (a flat list in tree order with
    `depth` and `parentSlug`; `gamesCount` counts the games a visitor can open, so it matches the list). The
    category's FAQs, and so the "FAQ" half of the panel, come with Phase 4; until then the panel shows the
    description only ([BE-0014](../../backend/decisions/BE-0014-public-catalogue-counts-and-category-tree.md)).
  - **Plan change (P3-FE-06, 2026-12-15):** the banner shows the prototype's line "Play free {name} games
    online in your browser."; the category's description (its only text until Phase 4) goes in the "About
    {Name} Games" panel through `RichText`, shown only when it has words. The sidebar group lists the
    top-level categories in tree order, because no category setting says "show in the sidebar"; a failed
    read leaves the group out and logs a warning. The game page's breadcrumb now links its category.
  - **Built (2026-12-15):** `app/(catalog)/category/[slug]/page.tsx` on `ListPage` (hue, `TagPills` with up
    to 8 tags, 24 games a page, sort and page links, `isIndexable` for robots); `SidebarCategories` in the
    sidebar and the drawer; `tests/category.spec.ts` with `tests/support/catalog-state.ts`.
  - **Tests (passed):** Vitest `category/[slug]/page.test.tsx` (5: metadata follows `isIndexable`; sort,
    page and tags read; the About panel only with a description; 404 for an unknown category and past the
    last page), `category-page.test.ts` (3), the sidebar group's tests in `sidebar.test.tsx` and
    `sidebar-categories.test.ts`. Playwright `category.spec.ts` (8, Desktop Chromium, in CI): the first 24
    of 26 games with the banner, pills and panel; "Newest" sets `?sort=new` and reverses the order; the
    "Page 2" link shows the last two and page 3 is a 404; a sub-category links its parent; no panel
    without a description; unknown and hidden categories are 404; no axe violations and the screenshot
    (drawn by CI) in both themes.

- [x] **P3-FE-07 — All, new, popular and trending pages**
  - **Do:** Build `/games`, `/new-games`, `/popular-games`, `/trending-games` with the template, the fixed
    banner hues and the texts from [../prototype-reference.md](../prototype-reference.md).
  - **Where:** `apps/web/app/(catalog)/`.
  - **Depends on:** P3-FE-05.
  - **Done when:** each lists published games in its order with working pagination.
  - **Tests:** Playwright — each page renders and paginates; only published games appear (the seeded draft
    and hidden games are absent).
  - **Plan change (P3-BE-02, 2026-12-15):** the website's `?sort=` values pass to the API unchanged
    (`popular`, `new`, `rated`), and `/trending-games` asks for `sort=trending`. The API orders are in
    [BE-0013](../../backend/decisions/BE-0013-public-game-orders-badge-and-new-game-position.md); a list's
    `meta.totalPages` tells the page whether `?page=` is beyond the last.
  - **Plan change (P3-FE-07, 2026-12-15):** the prototype has no banner for `/games` and `/trending-games`,
    so they use "All Games — Every game on the site, ready to play in your browser." (hue 200) and
    "Trending Games — The games rising fastest this week." (hue 330), now in
    [../prototype-reference.md](../prototype-reference.md). Only `/games` has the sort switch; the other
    three lists have one order each.
  - **Built (2026-12-15):** `features/catalog/lib/fixed-lists.ts` (title, text, hue, API order and address
    of each list), `FixedListPage` and `fixedListMetadata` on `ListPage`, and the four pages under
    `app/(catalog)/`. `tests/support/cache-refresh.ts` refreshes the API's and the website's caches for the
    tests (the homepage helper now uses it).
  - **Tests (passed):** Vitest `fixed-list-page.test.tsx` (5: each list's API order, the sort switch only on
    `/games` with the sort kept in page links, 404 past the last page, metadata). Playwright `lists.spec.ts`
    (6, Desktop Chromium): each of the four lists walked page by page with "Next" holds the test's 26
    published games once each in the list's order, never its draft or hidden game; `/games`' "Newest" link
    sets `?sort=new` and reverses the order; a page past the last is a 404.

- [x] **P3-FE-08 — Tag and collection pages**
  - **Do:** Build `/tag/{slug}` and `/collection/{slug}` (collection keeps the admin's order; no sort
    switch).
  - **Where:** `apps/web/app/(catalog)/tag/[slug]/`, `apps/web/app/(catalog)/collection/[slug]/`.
  - **Depends on:** P3-FE-05.
  - **Done when:** both render with real data and 404 correctly.
  - **Tests:** Playwright — tag page lists its games; collection keeps the configured order; unknown slug
    is 404.
  - **Plan change (P3-BE-05, 2026-12-15):** the collection page reads `GET /v1/collections/{slug}?page=`: one
    answer with the collection (`title`, `descriptionHtml`, `coverUrl`, `coverAltText`, `isIndexable`,
    `gamesCount`) and `games`, one page of game tiles in the admins' order, with `meta` paging those games. A
    draft or deleted collection is `404` ([BE-0016](../../backend/decisions/BE-0016-collection-rules.md)).
  - **Plan change (P3-FE-08, 2026-12-15):** tags and collections have no colour, so their banners use fixed
    hues (tags 240, collections 290). A tag page is "{Name} Games" with the tag's description, or "Free
    {name} games to play in your browser." without one, and has the sort switch. A collection page shows
    "{n} games, picked by our team." in the banner and its rich description in an "About this collection"
    panel below the games, only when it has words; `routes.collection` takes `?page=`.
  - **Built (2026-12-15):** `app/(catalog)/tag/[slug]/page.tsx` and `app/(catalog)/collection/[slug]/page.tsx`
    on `ListPage`; `features/catalog/lib/tag-and-collection-pages.ts` (hues and texts). The tests' catalog
    helper also makes collections.
  - **Tests (passed):** Vitest `tag/[slug]/page.test.tsx` (3: metadata follows `isIndexable`, sort and page
    links, 404), `collection/[slug]/page.test.tsx` (4: metadata, the admins' order with no sort switch and
    `?page=` links, the panel only with a description, 404), `tag-and-collection-pages.test.ts` (2) and a
    `routes` case. Playwright `tag-collection.spec.ts` (4, Desktop Chromium): a tag lists only its
    published games and "Newest" reverses them; a tag without games shows the empty state; a collection keeps
    its configured order (not the games' own) and leaves out its draft game, with no sort switch; unknown
    tags and collections, a draft collection and a page past the last are 404.

### Search

- [x] **P3-FE-09 — Search**
  - **Do:** Finish `SearchBox` (real `<form role="search">`, Clear button, keeps the current query on the
    results page). Build `/search?q=`: dynamic, `noindex`, results grid, count line, empty state text from
    the prototype, pagination. Validate and trim the query; an empty query redirects home.
  - **Where:** `apps/web/features/search/`, `apps/web/app/(catalog)/search/`.
  - **Depends on:** P3-FE-05; backend search resource.
  - **Done when:** searching from any page shows matching games.
  - **Tests:** unit — query validation and length limit. Playwright — a query finds a seeded game; an
    unknown query shows "No games match that search"; the form works with JavaScript disabled; markup in
    the query is shown as text; the page is `noindex`.
  - **Plan change (P3-PL-01 review, 2026-12-15):** `SearchBox` exists in
    `features/navigation/components/search-box.tsx` (P1-FE-11, in the header). Finish it there, or move it
    to `features/search/` with the results page and update [../folder-structure.md](../folder-structure.md).
  - **Plan change (P3-BE-04, 2026-12-15):** the page reads `GET /v1/search?q=&page=` (game tiles with `listOf`
    meta; `meta.total` is the "{n} games found" count) and a search-as-you-type list may read
    `GET /v1/search/suggestions?q=` (at most 8 tiles, none under 2 characters). Use `SEARCH_QUERY_MAX_LENGTH`
    (100) from `@zappyo/validation` for the box and the page; the API refuses longer text and control
    characters with `400`, so trim and check before calling. Visitors may type "phrases", `or` and `-word`
    ([BE-0015](../../backend/decisions/BE-0015-search-query-rules.md)).
  - **Plan change (P3-FE-09, 2026-12-15):** `SearchBox` stays in `features/navigation/` (the header owns
    it); `features/search/` holds the results page's texts. The header box is in the shared layout, which
    cannot read the query without making every page dynamic, so the results page draws a second box,
    "Search again", filled with the query (the header box starts empty). It is a plain `GET` form, so it
    works before or without JavaScript. Search-as-you-type suggestions are optional and left out for now.
  - **Built (2026-12-15):** `app/(catalog)/search/page.tsx` on `ListPage` (hue 275, "{n} games found.",
    `noindex`, an empty or blank query redirects home, `cleanSearchText` before the API); `SearchBox` takes
    `initialText` and `maxLength` 100; `features/search/lib/search-texts.ts`.
  - **Tests (passed):** Vitest `search/page.test.tsx` (4: trimmed text, count, filled box and page links;
    empty state; blank query goes home without asking the API; `noindex`), `search-texts.test.ts` (1),
    `search-box.test.tsx` (+1: starting text, length limit), with the existing `cleanSearchText` tests (trim,
    control characters, 100 characters). Playwright `search.spec.ts` (5, Desktop Chromium): the header search
    finds the two published games, not the draft, and the results page keeps the text; an unknown word shows
    "No games match that search"; the form works with JavaScript off; markup in the query is shown as text;
    the page is `noindex` and a blank search goes home.

### Visitor features

- [x] **P3-FE-10 — Favorites**
  - **Do:** Build the favorites storage module (validated, versioned, limit 500), the `useFavorites` hook
    on `useSyncExternalStore`, `FavoriteButton`, the header count (reserved width), the heart marker on
    cards, and `/favorites` (client page, `noindex`, empty state "No favorites yet").
  - **Where:** `apps/web/features/favorites/`, `apps/web/app/(personal)/favorites/`.
  - **Depends on:** P3-FE-02.
  - **Done when:** hearting a game updates the button, the header count and the favorites page at once and
    survives a reload.
  - **Tests:** unit — add, remove, duplicates, limit, corrupted storage ignored, storage errors do not
    throw. Component — `aria-pressed` and label change. Playwright — heart, count, page, reload, remove;
    an unpublished favorite disappears from the page; no layout shift from the count.
  - **Note from P3-BE-10 (2026-12-15):** keep favorites by **slug** (the API names games by slug,
    [BE-0021](../../backend/decisions/BE-0021-player-library-rules.md)). For a logged-in player with a
    confirmed email the account is the list: `GET /v1/me/favorites` (paginated tiles), `PUT`/`DELETE
    /v1/me/favorites/{slug}`; the sync answer gives every favorite slug for the hearts. The API allows 1,000.
  - **Note from P3-BE-15 (2026-12-15):** a visitor's device list becomes tiles through `POST /v1/games/lookup`
    (`{ slugs }`, up to 500, in the order given, only public games, never cached); `/v1/me/favorites/sync`
    takes 200 slugs a call, so a longer device list is sent in parts.
  - **Plan change (P3-FE-10, 2026-12-15):** the heart is in the player's action bar (`PlayerFrame` and
    `PlayerActionBar` take `actions`, drawn before Restart). A full list (500) refuses a new game rather than
    dropping an old one unseen. The header count stays empty at zero (and before the page reads the device),
    so the shell looks the same for a visitor without favorites. A game players can no longer see leaves
    the page but stays on the device, in case it comes back; the header counts saved games. `FixedListPage`
    moved to its own feature, `features/fixed-lists/`: client components import `@/features/catalog`, so
    that index must hold nothing that reads server-only code. The website's Playwright config gives both
    servers `WEB_ORIGIN=http://localhost:3100`, the port the tests use, since the API accepts a browser's
    `POST` only from the website's origin. The account side (login merge, logout clearing) is P3-FE-16's.
  - **Built (2026-12-15):** `features/favorites/`: `lib/favorites-storage.ts` (`zappyo:favorites:v1`, slugs
    newest first, read leniently: not JSON, not a list, bad or repeated slugs and anything past 500 are
    dropped; blocked storage never throws; pure `addFavorite` and `removeFavorite`), `lib/favorites-store.ts`
    (one snapshot for `useSyncExternalStore`, a change event for this tab and the `storage` event for
    others), `hooks/use-favorites.ts`, `FavoriteButton` (`aria-pressed`, disabled until the device is read),
    `FavoritesCount` (two digits reserved, "N saved" for screen readers), `FavoriteMarker` with
    `favoriteMarkerFor` (in a plain file so server pages can call it) on every list page and the home strips,
    `FavoritesList` (skeleton, empty, error with Try again; a heart on each card removes the game) and
    `FavoritesSection`, the homepage's `FAVORITES` section (the newest favorites up to its `limit`, "See all",
    drawn only when there is a game to show). Both read tiles through `hooks/use-game-tiles.ts`
    (`services/game-lookup.service.ts`, `POST /v1/games/lookup`, each game asked for once), which P3-FE-11
    reuses. The page
    `app/(personal)/favorites/page.tsx` draws the breadcrumb and banner on the server (hue 350, `noindex,
    follow`).
  - **Tests (passed):** Vitest `favorites-storage.test.ts` (8: key and limit, add first and once, bad slug,
    remove, limit, corrupted storage, blocked storage, round trip), `favorite-button.test.tsx` (4: label and
    `aria-pressed` change with the count and the card mark at once; another tab's change; full list;
    corrupted storage), `favorites-list.test.tsx` (4: empty without a call; order and a game no longer public
    left out; remove without a new call; error and Try again), `game-lookup.service.test.ts` (2),
    `player-action-bar.test.tsx` (the actions come before Restart), `favorites-section.test.tsx` (3: nothing
    and no call without favorites; the newest up to the limit with "See all"; hidden when nothing is public
    or the call fails), `homepage-sections.test.tsx` (nothing for a visitor without favorites). Playwright `favorites.spec.ts` (4):
    heart, count, page, reload and the header's width unchanged; the heart mark on a category page's cards;
    remove on the page and a hidden game leaving it; the banner in the server HTML and `noindex`.

- [x] **P3-FE-11 — Recently played**
  - **Do:** Build the storage module (latest 50, newest first), `useRecentlyPlayed`, the wiring from the
    player's `onReady` event, the "Continue playing" strip on home (hidden when empty), and
    `/recently-played` (client page, `noindex`, empty state "Nothing played yet").
  - **Where:** `apps/web/features/recently-played/`, `apps/web/app/(personal)/recently-played/`.
  - **Depends on:** P3-FE-03; the Phase 2 player events.
  - **Done when:** a game appears in "Continue playing" after it reached `playing`, not just after its
    page was opened.
  - **Tests:** unit — order, de-duplication, the 50 limit. Playwright — play a fixture game, see it first
    in the strip and on the page; opening a page without pressing Play adds nothing.
  - **Plan change (P2-PL-07 review, 2026-12-14):** `onReady` is one of `GamePlayer`'s event props
    (`GamePlayerEvents` in `packages/game-adapters/src/player/use-game-player.ts`); it fires when the player
    reaches `ready`, not on Play. Pass it through `LazyPlayerFrame` in `apps/web/features/player/`.
  - **Note from P3-BE-11 (2026-12-15):** keep plays by slug with the time. For a logged-in player, send a
    new play with `POST /v1/me/recently-played/sync` (`{ plays: [{ slug, playedAt }] }`, one entry); the
    answer is the account's list (newest first, 50 at most).
  - **Plan change (2026-12-15):** the account sync of a new play comes with the login steps (P3-FE-15 and
    P3-FE-16), because the website has no player session yet; until then plays stay on the device. The
    homepage strip is checked in `home.spec.ts`, the only test that may give the shared homepage a layout:
    it reads the same device list the played game was written to.
  - **Built:** `features/recently-played/`: `lib/recently-played-storage.ts` (key
    `zappyo:recently-played:v1`, `{ slug, playedAt }` entries, newest first, each game once, 50 at most =
    the account's `RECENTLY_PLAYED_LIMIT`; read leniently), `lib/recently-played-store.ts`
    (`useSyncExternalStore` source with a change event and the `storage` event; `recordPlay(slug)`),
    `useRecentlyPlayed`, `RecentlyPlayedSection` (the homepage's `RECENTLY_PLAYED` section: `ContinueCard`s
    with "History", drawn only when there is a game to show), `RecentlyPlayedList` (the page's grid with the
    favorite marks, "Nothing played yet", Try again) and the page texts. `ContinueCard` moved here from
    `features/home`. `PlayerFrame` takes `onReady`; `GamePagePlayer` (`features/player`) records the play
    when the game reaches its ready screen, so opening a page adds nothing. The page
    `app/(personal)/recently-played/page.tsx` draws the breadcrumb and banner (hue 255) on the server,
    `noindex, follow`. The Canvas SDK example helpers moved to `tests/support/example-game.ts`.
  - **Tests (passed):** Vitest `recently-played-storage.test.ts` (8: key and limit, newest first, each game
    once with the new time, the oldest leaves past 50, bad slug, broken and partly broken storage, blocked
    storage, round trip), `recently-played-section.test.tsx` (3), `recently-played-list.test.tsx` (3: empty
    without a call; newest first without a hidden game; Try again), `continue-card.test.tsx` (2),
    `game-page-player.test.tsx` (nothing on open, the play on ready), `player-frame.test.tsx` (`onReady`
    passed on). Playwright `recently-played.spec.ts`: a real game played with the Canvas SDK example joins
    the list only after Play and comes first on `/recently-played` (`noindex`, "Nothing played yet"
    before); `home.spec.ts`: "Continue playing" shows the device's games newest first with "History", and is
    absent for a new visitor.

### Game page

- [x] **P3-FE-12 — Full game page content**
  - **Do:** Extend `/games/{slug}`: `GameInfoPanel` (h1, meta row, long description, how to play, controls
    with `KeyCap`, features, tips, screenshots, supported devices, category and tag pills, game FAQ,
    developer and dates), `RelatedPanel`, `PopularStrip`, the two-column layout that wraps on small
    screens. Blocks with no content are not rendered. Rich text goes through the sanitising renderer.
  - **Where:** `apps/web/features/game/`, `apps/web/app/(catalog)/games/[slug]/`.
  - **Depends on:** P2-FE-13; backend full game resource.
  - **Done when:** it matches the prototype's game page screenshot and all text is in the server HTML.
  - **Tests:** component — each block renders from data and hides when empty. Playwright — content is
    present with JavaScript disabled; related and popular lists link to games; a script tag in a
    description does not run; screenshot vs the prototype layout.
  - **Plan change (P2-FE-13):** the minimal page exists (`app/(catalog)/games/[slug]/page.tsx`,
    `services/games.service.ts`, `LazyPlayerFrame`). It is `noindex, follow` and its breadcrumb shows the
    category as plain text; this step makes the page indexed (with its canonical URL), links the category
    once its page exists, and moves the cache lifetime back to `CACHE_LIFETIME_SECONDS.item` when P3-BE-07
    refreshes `game:{slug}` ([FE-0020](../decisions/FE-0020-minimal-game-page-cache-index-and-player-loading.md)).
    Keep the page's tests in `tests/game-page.spec.ts` and `page.test.tsx` passing, changing the `noindex`
    checks.
  - **Plan change (P2-AD-13):** the admin's Media tab asks for each game image at a shape and smallest size
    (kyp/adminpanel/game-management-flow.md, "Game images"): icon square 512, thumbnail 4:3 800 × 600,
    featured 16:9 1,280 × 720, banner 3:1 1,920 × 640, screenshots 1,280 × 720 either way (in order), a
    4:3 GIF preview. Show each at that shape here and in P3-FE-02 (the thumbnail and its hover preview on
    cards). If the design needs another shape, change the advice in the admin's
    `features/games/lib/game-media.ts` and that table together.
  - **Plan change (P3-BE-02, 2026-12-15):** `GET /v1/games/{slug}` now gives every block of the page
    (sanitised HTML blocks, `controls`, `screenshots` with their size, `categories` with the primary first,
    `tags`, developer, `releasedAt`, `publishedAt`, `contentUpdatedAt`, `badge`, `playsCount`) and
    `…/related` gives the "More like this" games. Game FAQs come with the FAQ module in Phase 4; until then
    the FAQ block has no data and is not rendered. Update `toPlayableGame`'s test fixtures only if the
    player starts reading a new field.
  - **Plan change (2026-12-15):** "Report a problem" is Phase 6's (`ReportGameDialog`), so the credits row
    has no link yet. The cache lifetime goes back to `CACHE_LIFETIME_SECONDS.item` in P3-PL-02, once the
    end-to-end run proves the API's refresh of `game:{slug}`. The prototype's whole-page screenshot cannot
    be compared: "Popular right now" shows every game in the database. The screenshots are of the info
    panel and "More like this", on games of the test's own, reviewed against the prototype.
  - **Built:** `features/game/`: `GameInfoPanel` (server component: `h1`; meta row with the like share,
    plays, "Updated … ago" from `contentUpdatedAt` or `publishedAt`, and the engine; the long description,
    or the short one without it; "How to play" beside "Controls" with `KeyCap`; features; tips; additional
    content; screenshots; details — plays on (the player's own device line), age rating, language;
    category pills (primary first, with their hue) and tag pills; credits — developer linked `nofollow`,
    publisher when it differs, release month), `GameScreenshots` (media variants by width),
    `RelatedPanel` ("More like this", six), `PopularStrip` ("Popular right now": 16 trending games
    without this one, first tile 2×2), `lib/game-details.ts` (engine, age and language names, release
    month). The page has the two columns that wrap (`flex: 999 1 600px` and `1 1 300px`), reads the game,
    the related and the trending games at once, and leaves a list it cannot read out (logged). It is
    indexed, with its canonical address on `WEB_ORIGIN`. `RichText` no longer puts space above a first
    block that is not a paragraph. Test fixture `test/fixtures/public-game.ts`.
  - **Tests (passed):** Vitest `game-info-panel.test.tsx` (7: every block in order; key caps; pills and
    links; details and credits; no script from a description; every empty block left out; no engine for
    an external game and no publisher equal to the developer), `related-panel.test.tsx` (3),
    `popular-strip.test.tsx` (2), `game-details.test.ts` (4), `page.test.tsx` (indexed with its canonical
    address), `rich-text.test.tsx`. Playwright `game-page-content.spec.ts` (4, Desktop Chromium): every
    block in the server HTML with JavaScript off; "More like this" links to the test's six other games and
    "Popular right now" to up to 16 games without this one; a `<script>` and an `onerror` in a
    description never run and are not in the HTML; screenshots of the info panel and "More like this"
    (drawn by CI's Chromium). `game-page.spec.ts` checks the canonical link instead of `noindex`.

- [x] **P3-FE-13 — Action bar: votes, favorite and share**
  - **Do:** Complete `PlayerActionBar`: like with count, dislike, favorite, Share (Web Share API with a
    copy-link fallback and "Link copied"), Restart, Fullscreen. Votes go through the API with CSRF and an
    optimistic update that rolls back on error. The visitor's own vote is loaded in the browser.
  - **Where:** `apps/web/features/game/components/`.
  - **Depends on:** P3-FE-12, P3-FE-10; backend votes resource.
  - **Done when:** every button in the prototype's action bar works for real.
  - **Tests:** component — active states and `aria-pressed`; rollback on API error; rate-limit message.
    Playwright — like, switch to dislike, remove; share copies the page URL; the vote survives reload.
  - **Plan change (P2-FE-13):** `PlayerActionBar` already exists in `apps/web/features/player/components/`
    with the icon, name, Restart and Fullscreen (and their tests). Add the other buttons there, or move it
    to `features/game` if votes and favorites make it belong there, and update
    [../folder-structure.md](../folder-structure.md).
  - **Plan change (P3-BE-12, 2026-12-15):** votes are `GET`, `PUT { value: 1 | -1 }` and `DELETE` on
    `/v1/games/{slug}/rating`, sent with credentials; each answers `{ myVote, summary }`, so the bar needs no
    copy of the vote in local storage: load it with `GET` on the page. A visitor's vote works without an
    account (the API sets an `HttpOnly` voter cookie with the first vote). `summary` is `null` below the
    minimum number of votes: then show the buttons without a count. `429 RATE_LIMITED` after 30 votes a
    minute ([BE-0022](../../backend/decisions/BE-0022-ratings-and-the-anonymous-voter.md)).
  - **Plan change (2026-12-15):** `PlayerActionBar` stays in `features/player` (the player drives Restart
    and Fullscreen); the game page passes its buttons in through `actions` (`GameActions` in
    `features/game`) and the developer's name for the "by {developer}" line. A refused vote is told in a
    toast: the buttons are already back as they were, so nothing on the page needs fixing. A logged-in
    player's `X-CSRF-Token` is added to these requests with the login steps (P3-FE-15); a visitor without
    an account needs only the browser's `Origin`, which the API checks.
  - **Built:** `features/game/components/rating-buttons.tsx` (reads the visitor's vote with `GET` when the
    page opens, the buttons disabled until then; Like with the compact count and a label with the full
    one, only when the API gives a summary; Dislike; the pressed button takes the vote back; the new vote
    and counts show at once, the API's answer replaces them, an error puts the earlier ones back and shows
    "Your vote was not saved. Try again." or, on `429`, "You are voting too fast. Wait a minute and try
    again."), `lib/rating-votes.ts` (`nextVote`, `withVote`), `share-button.tsx` (the Web Share API when the
    browser has it; otherwise the page address is copied and the button says "Link copied" for 2 s; a
    closed share sheet is not an error), `game-actions.tsx`; `services/ratings.service.ts`.
    `PlayerActionBar` and `PlayerFrame` take `developer`; the actions wrap on narrow screens.
  - **Tests (passed):** Vitest `rating-buttons.test.tsx` (7: pressed state and count from the API; no
    count without a summary; the vote shows at once and the API's answer replaces it; switch and take back;
    rollback with a message on an API error; the rate-limit message; voting still works when the vote could
    not be read), `rating-votes.test.ts` (4), `share-button.test.tsx` (3: copy and "Link copied" for a
    moment; the share sheet; a closed sheet copies nothing), `ratings.service.test.ts` (2: paths, methods
    and cookies through `/api`; a `429` is `ApiRateLimitedError`), `player-action-bar.test.tsx` (the
    developer line). Playwright `game-actions.spec.ts` (3): like, switch to dislike and take back, each
    surviving a reload, with the count moving from 11 to 12 and back; no count below the minimum; Share
    copies the page's address and says "Link copied".

- [x] **P3-FE-14 — Ad slot placeholders**
  - **Do:** Build the first version of `AdSlot`: label, reserved size per device from a static seed of the
    four prototype placements, the dashed development placeholder, nothing in production. Place it on
    home, list and game pages at the prototype positions.
  - **Where:** `apps/web/features/ads/`.
  - **Depends on:** P3-FE-04, P3-FE-05, P3-FE-12.
  - **Done when:** layouts already reserve the right space, so Phase 5 changes no layout.
  - **Tests:** component — size per placement and device; renders nothing when disabled. Playwright —
    layout shift on home and game page is under 0.1.
  - **Plan change (2026-12-15):** the server cannot see the device, so the reserved size is CSS per
    breakpoint (phone below `tablet`, 640px), and "development" is the flag `WEB_SHOW_AD_PLACEHOLDERS` (the
    browser tests run a production build) ([FE-0024](../decisions/FE-0024-ad-slot-placeholders-and-reserved-sizes.md)).
    The homepage's slot is the admin's `AD_SLOT` section (`placementKey`, seeded as `home_leaderboard`
    between "Trending now" and "New this week"), so it moves with the layout.
  - **Built:** `features/ads/`: `lib/placements.ts` (`home_leaderboard` 728×90 / phone 320×100,
    `category_infeed` 970×90 / 300×250, `game_below_player` 728×90 / 320×100, `game_sidebar` 300×250 at
    the column's width, at most 260px high; the box classes of each), `AdSlotBox` ("ADVERTISEMENT" 6px above
    a dashed, striped box with the name and the size for the device), `AdSlot` (server: the box when
    `WEB_SHOW_AD_PLACEHOLDERS` is on, nothing at all otherwise or for an unknown name). The utility
    `ad-placeholder` in `@zappyo/ui`. Placed: the homepage's `AD_SLOT` sections, `category_infeed` under
    the grid of every list page (category, tag, collection, search and the fixed lists, only from seven
    games), `game_below_player` under the player and `game_sidebar` at the top of the game page's side
    column. `WEB_SHOW_AD_PLACEHOLDERS` is in `.env.example` and the Playwright website server.
  - **Tests (passed):** Vitest `placements.test.ts` (3: the four sizes per device; the box classes; names
    only from the seed), `ad-slot.test.tsx` (4: label, name and size per device; the sidebar fills its
    column; nothing when off; nothing for an unknown name), `homepage-sections.test.tsx` (the `AD_SLOT`
    section draws its placement), `config.test.ts`. Playwright `ad-slots.spec.ts` (2, Desktop and Phone
    Chromium): the game page's two boxes have their size for the device; cumulative layout shift under 0.1
    on the game page and the homepage. `home.spec.ts`: the slot sits between "Trending now" and "New this
    week". The homepage and category screenshots now include the placeholder (new baselines drawn by CI).

### Player accounts

- [x] **P3-FE-15 — Player accounts**
  - **Do:** Build the session hook (asks the API for the session state and CSRF token; memory only),
    `/login`, `/register`, `/account` (preferences), logout, and the header login state with reserved
    space. All hidden (404 and no button) when registration is off in settings. Forms use React Hook Form
    with the shared schemas; errors do not reveal whether an email exists.
  - **Where:** `apps/web/features/account/`, `apps/web/app/(personal)/`.
  - **Depends on:** backend player authentication.
  - **Done when:** a visitor can register, log in, see the logged-in state and log out.
  - **Tests:** component — validation messages; submit disabled while sending. Playwright — register, log
    in, wrong password message, log out; `/account` redirects to login when logged out; with registration
    off, the pages are 404 and the button is absent; `next` with an external URL is ignored.
  - **Note from P3-BE-09 (2026-12-15):** the API is built ([BE-0020](../../backend/decisions/BE-0020-player-account-rules.md)).
    Also build `/verify-email`, `/forgot-password` and `/reset-password`: the emails link to them. Register
    answers `202` with one message for every email (show it, do not log in); login answers the player and
    the CSRF token and sets the cookie; `GET /v1/auth/session` gives `{ player, csrfToken }` or nulls;
    unconfirmed players may log in (`isEmailVerified` false: show a "confirm your email" notice with
    `POST /v1/auth/verify-email/resend`); `registrationOpen` comes from `GET /v1/settings`. The API still
    lets existing players log in while registration is closed; whether `/login` stays reachable then is this
    step's choice.
  - **Plan change (P3-BE-14, 2026-12-15):** the player now carries `preferences` (`{ theme: 'dark' | 'light' }`,
    dark by default). `/account` changes the name and theme with `PATCH /v1/auth/account` (only the keys
    sent change) and offers "Delete my account" with `DELETE /v1/auth/account { password }` (`401` when the
    password is wrong; `204` clears the cookie, then clear the device lists as on logout)
    ([BE-0024](../../backend/decisions/BE-0024-player-account-settings-and-deletion.md)).
  - **Plan change (P3-FE-13, 2026-12-15):** once a player is logged in, the API refuses a vote without the
    `X-CSRF-Token` header. Add it to every browser request that changes something (`services/api-client.ts`,
    so the votes of `services/ratings.service.ts` get it too), and test a vote while logged in.
  - **Built:** decision [FE-0025](../decisions/FE-0025-player-session-in-the-browser-and-closed-registration.md).
    `features/account/`: `lib/session-store.ts` (`loading` / `visitor` / `player`, one
    `GET /v1/auth/session` per page load; `signedIn`, `signedOut`, `playerChanged`) with `useSession`;
    `LoginForm`, `RegisterForm` (shows the API's one message and "Go to log in"), `ForgotPasswordForm`,
    `ResetPasswordForm`, `VerifyEmail` (sends the token once on open), `AccountPanel` (a visitor goes to
    `/login?next=%2Faccount`; "Email me a new link" for an unconfirmed email; Log out and
    `DeleteAccountDialog`, password required, go to the homepage), `AccountDetailsForm` (name and theme,
    applied at once), `AccountButton` (the header corner, fixed width, placeholder while loading),
    `safeNextPath`, `account-messages.ts` (messages that never say whether an email exists). React Hook Form
    with the shared Zod schemas. `services/player-auth.service.ts`; `services/csrf-token.ts` (memory only);
    `apiRequest` adds `X-CSRF-Token` to every browser request that changes something and, on
    `403 CSRF_FAILED`, reads the session again and repeats the request once. The six pages in
    `app/(personal)/` call `requireAccountsOpen()` (`lib/accounts.ts`, 404 while registration is closed)
    and are `noindex, nofollow`; the layout passes `registrationOpen` to the header. `applyTheme` moved to
    `features/theme/lib/apply-theme.ts`. `lib/routes.ts`: the three new pages and their reserved slugs,
    `login(next)`. The account browser tests run in a Playwright project of their own ("Accounts
    Chromium", after the two Chromium projects, also in CI), because opening registration changes every
    page's header.
  - **Tests (passed):** Vitest `session-store.test.ts` (3), `account-messages.test.ts` (1),
    `safe-next-path.test.ts`, `login-form.test.tsx` (3: validation messages and nothing sent; the button is
    disabled while sending, then the player's theme and `next`; the wrong-credentials message),
    `register-form.test.tsx` (2), `account-button.test.tsx` (1), `account-panel.test.tsx` (3: a visitor is
    sent to log in; logout goes to the homepage, not to login; logout works offline), `api-client.test.ts`
    (3 new: the token on writes only; read again and repeat once on `CSRF_FAILED`; give up after one try or
    with nobody logged in), `routes.test.ts`. Playwright `tests/accounts/accounts.spec.ts` (10): register
    from the header and log in, the initial in the header and `/account`; a wrong password; `/account`
    sends a visitor to log in and back; an external `next` is ignored; log out (also after a reload); the
    confirmation link confirms the email once; forgot and reset password with a new password; delete the
    account (a wrong password refused, then gone); a vote while logged in carries the CSRF token and is
    kept; with registration closed the pages are 404 and the header has no "Log in".

- [x] **P3-FE-16 — Sync favorites, history and progress on login**
  - **Do:** On first login, merge the device favorites and recently played into the account through the
    API, then treat the account as the source of truth with the device copy as a cache. Clear the device
    lists on logout. Route SDK `saveProgress` / `loadProgress` to the API for logged-in players.
  - **Where:** `apps/web/features/favorites/`, `apps/web/features/recently-played/`,
    `apps/web/features/player/`.
  - **Depends on:** P3-FE-10, P3-FE-11, P3-FE-15; backend sync resources.
  - **Done when:** favorites made before login appear on another browser after login there.
  - **Tests:** unit — merge rules (union, newest timestamp wins, limits). Playwright — add favorites
    anonymously, log in, log in from a second browser context and see them; log out clears the device
    lists; SDK fixture progress is restored for a logged-in player in a second context.
  - **Plan change (P2-PL-07 review, 2026-12-14):** the player answers every progress request with a
    refusal today (`refuseOpenRequests` in `packages/game-adapters/src/player/player-controller.ts`,
    `REFUSED_ANSWERS` in `messaging/host-messenger.ts`). Routing them to the API means giving the controller
    a request handler that uses `messenger.answer`, in `packages/game-adapters` (with its 95% coverage floor),
    not only in `apps/web/features/player/`.
  - **Plan change (P3-BE-13, 2026-12-15):** the routes are `GET` and `PUT /v1/me/progress/{slug}`, for a
    logged-in player with a confirmed email; `PUT { data }` answers `{ data, savedAt }`, `null` clears the
    save. Answer `progress_load` with `data` (or `null`) and `progress_saved` with `ok: true` only after a
    `200`; `401`, `403 EMAIL_NOT_VERIFIED`, `413` and `422 PROGRESS_NOT_SUPPORTED` answer the refusal
    ([BE-0023](../../backend/decisions/BE-0023-saved-progress-rules.md)).
  - **Note from P3-FE-11 (2026-12-15):** a logged-in player's new play (`recordPlay` in
    `features/recently-played/lib/recently-played-store.ts`, called from `GamePagePlayer`) is also sent with
    `POST /v1/me/recently-played/sync` as one entry; the answer replaces the device copy.
  - **Built (2026-12-15, [FE-0026](../decisions/FE-0026-account-library-sync-and-saved-progress.md)):**
    `features/account/lib/library-sync.ts` (`startLibrarySync` merges at login and at email confirmation,
    takes the account's lists on a page load, keeps changes made while waiting; `stopLibrarySync` empties
    the device lists at logout and deletion), called from the session store. `features/favorites` and
    `features/recently-played` take a remote (`setFavoritesRemote`, `setPlaysRemote`) and gain
    `replaceFavorites`, `clearFavorites`, `replacePlays`, `clearPlays`, `favoriteSyncParts`,
    `withChangesSince`, `mergePlays` and `playsFromEntries`; a favorite the account refuses is put back.
    `services/player-library.service.ts` (favorites, plays, progress). In `packages/game-adapters`:
    `PlayerControllerCallbacks.onProgressSave` and `onProgressLoad`, answered or refused per request
    (`HostMessenger.refuse`); `useGamePlayer` and `PlayerFrame` pass them on; `GamePagePlayer` gives them
    only to a logged-in player with a confirmed email (`useKnownSession`). Visitors keep no progress.
  - **Tests (passed):** Vitest `favorites-storage.test.ts` (+4: device copy, sync parts oldest first, same
    list, changes made while waiting), `favorites-store.test.ts` (4), `recently-played-storage.test.ts`
    (+2: union with the latest time, limit 50; entries to plays), `recently-played-store.test.ts` (3),
    `library-sync.test.ts` (7: merge at login; long list in parts; page load reads only; a favorite saved
    while waiting is kept; unconfirmed email keeps favorites on the device; offline keeps the lists; logout
    empties and drops a running sync's answers), `player-library.service.test.ts`,
    `game-page-player.test.tsx` (+3: no handlers for a visitor or an unconfirmed email; save and load for a
    confirmed player); `packages/game-adapters` `player-controller.test.ts` (+4) and
    `host-messenger.test.ts` (+2), coverage above 95%. Playwright `tests/accounts/library-sync.spec.ts`
    (3, two browser contexts as two devices, the Canvas SDK example with `PROGRESS`): favorites saved as a
    visitor reach the account at login and show on the second device, a removal there reaches the first;
    progress saved through the SDK loads on the second device, and the first device's play is listed
    there; logout empties both device lists and a visitor's `loadProgress` gives `null`. The "Accounts
    Chromium" project now has one worker, so its two files never toggle registration at the same time.

### Polish

- [x] **P3-FE-17 — Responsive pass**
  - **Do:** Check and fix every page at 360px, 768px, 1024px, 1440px and 1920px: header on small screens,
    drawer, grids, the game page column wrap, action bar wrap, touch target sizes, horizontal strips, the
    sidebar's full-height background, fullscreen on phones.
  - **Where:** all Phase 3 features.
  - **Depends on:** P3-FE-04 to P3-FE-16.
  - **Done when:** no page scrolls sideways, nothing overlaps, and every control is usable by touch.
  - **Tests:** Playwright — each key page at each width has no horizontal overflow; touch targets are at
    least 44px on the phone project; screenshots at phone and desktop widths.
  - **Built (2026-12-15, [FE-0027](../decisions/FE-0027-touch-targets-and-the-phone-header.md)):** no
    page scrolled sideways at any width before or after the pass. The `touch-target` utility in
    `packages/ui/src/tokens/theme.css` gives `Button`, `IconButton`, `TagPill`, `Chip`, the sort switch,
    pagination, breadcrumb links and the header controls an invisible 44×44 touch area on a coarse
    pointer; footer links and drawer rows grow with `pointer-coarse:` because their neighbours are too
    close. On phones the header search folds to a 44px pill that opens across the header while it has
    focus (`SearchBox collapsesOnPhone`, CSS only), and the favorites count becomes a badge on the heart,
    so "Log in" fits at 360px.
  - **Tests (passed):** Playwright `tests/responsive.spec.ts` (3): nine key pages with 30 long-titled games
    and the open drawer have no sideways overflow at 360, 768, 1024, 1440 and 1920; on the phone project a
    44×44 square around every visible control hits that control on every page and in the drawer; a game
    fills the phone screen in fullscreen and leaves it. `tests/accounts/accounts.spec.ts` (+1): at 360px
    the header fits with "Log in" and the search opens across it. Phone and desktop screenshots stay in
    the page tests (new phone baselines from CI); `gallery.spec.ts` now scrolls each lazy image into view
    before checking it loaded.

- [x] **P3-FE-18 — Visual and state review against the prototype**
  - **Do:** Compare built home, category and game pages with the three prototype screenshots, in dark.
    Review light theme by eye. Check the owner's logo in the header in both themes, the generated favicons at
    16 and 32 pixels, and the logo-based colours of FE-0008 on every screen. Confirm each data block has loading, empty and error states. Fix
    differences or record accepted ones in [../prototype-reference.md](../prototype-reference.md).
  - **Where:** all Phase 3 features; kyp docs.
  - **Depends on:** P3-FE-17.
  - **Done when:** the differences list is empty or every remaining item is written down with a reason.
  - **Tests:** Playwright — screenshot baselines for home, category, game (idle and playing), favorites
    empty, search empty, in both themes; axe passes on each in both themes; forced API failure shows the
    error state with "Try again" on a list page.
  - **Built (2026-12-15):** the review is written down in
    [../prototype-reference.md](../prototype-reference.md) ("Review against the prototype"): what matches,
    the accepted differences with their reasons, and the loading, empty and error state of every data block.
    Fixed: the big Play button has the filled ▶ icon (`packages/game-adapters` `GamePlayerStage`); Restart and
    Fullscreen in `PlayerActionBar` show their words beside the icon; the favicons were missing and are now
    made from the owner's icon in `apps/web/app/` (`favicon.ico`, `icon.png`, `apple-icon.png`). The logo
    reads in the header on both themes and the accent colours are the logo's (FE-0008).
  - **Tests (passed):** Playwright `tests/visual-review.spec.ts` (8): the player before and after Play, the
    empty favorites page and a search with no results, each with a screenshot and axe in both themes; the
    favicons are linked from the page and served; `/favorites` whose `POST /v1/games/lookup` fails shows
    "We could not load your favorites" and "Try again" loads the games. Home and category keep their
    screenshots and axe in `home.spec.ts` and `category.spec.ts`. Vitest `player-action-bar.test.tsx` (+1:
    the visible words sit inside the spoken names).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Formatting, list query parsing, section renderer, favorites and history storage, merge rules, search validation | Vitest |
| Component | Tiles, cards, sections, banner, action bar, forms, ad slot placeholder | Vitest + Testing Library |
| End-to-end | Home sections and order, every list page, pagination and sort, search, favorites, recently played, full game page, votes, share, accounts and sync, 404 for unpublished | Playwright (desktop and phone) |
| Accessibility | axe on every key page in both themes; keyboard pass through home → category → game → Play | Playwright + manual |
| Visual | Baselines for key pages and states in both themes | Playwright |
| Manual checks | Side-by-side comparison with the prototype; one real phone and one real desktop | — |

## Definition of done

- [x] All steps ticked.
- [x] All tests listed above pass in CI (the website job on 8488c4e, 5b42847 and acd14ef, with the phase
  review's two new tests).
- [x] Lint and type-check pass.
- [x] No hardcoded categories, navigation, homepage order or sample data anywhere. One planned exception:
  the main and footer menus are `DEFAULT_NAVIGATION` until admins manage them (P4-FE-11, backend Phase 4);
  the sidebar categories come from the API.
- [x] kyp docs updated (see below; checked in the phase review P3-PL-05).

## Docs to update when this plan is finished

- [../prototype-reference.md](../prototype-reference.md) — accepted differences.
- [../ui-ux-design-system.md](../ui-ux-design-system.md) — any component or value that changed or was added.
- [../routing-and-rendering.md](../routing-and-rendering.md) — final modes and tags for each route.
- [../folder-structure.md](../folder-structure.md) — features as built.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| None | — | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | Recorded the owner's answer of 2026-12-05: the logo is supplied, so P3-FE-18 is no longer blocked and also checks the logo, favicons and accent colour. |
| 2026-12-05 | P3-FE-06 also adds the sidebar's category group, left out of P1-FE-11 until categories exist. |
| 2026-12-05 | The owner replaced the logo with a second version and the theme colours now follow it (FE-0008); P3-FE-18 checks them. |
| 2026-12-06 | Notes from P2-FE-13 on P3-FE-12 (the minimal page exists: make it indexed, link the category, the cache lifetime) and P3-FE-13 (`PlayerActionBar` already exists in `features/player`). |
| 2026-12-12 | Note from P2-AD-13 on P3-FE-12: the shapes and sizes the admin asks for each game image. |
| 2026-12-14 | Reviewed against Phase 2 as built (P2-PL-07): notes on P3-FE-11 (where `onReady` comes from) and P3-FE-16 (progress requests are refused inside `packages/game-adapters`). The `(personal)` route group does not exist yet; P3-FE-10 creates it. P3-PL-01 still runs at phase start. |
| 2026-12-15 | **Reviewed at phase start (P3-PL-01).** Notes on P3-FE-03 (no play count until there are plays) and P3-FE-09 (where `SearchBox` is). The homepage section types the renderer maps are in the backend plan's P3-BE-06 note. |
| 2026-12-15 | Notes from P3-BE-02 on P3-FE-02 (the tile fields; only the NEW badge until Phase 7), P3-FE-07 (the `sort` values and `sort=trending`) and P3-FE-12 (the page fields; game FAQs in Phase 4). The website's game test fixtures gained the new page fields. |
| 2026-12-15 | Note from P3-BE-03 on P3-FE-06: the category page, tag pills and sidebar group read `GET /v1/categories/{slug}`, `GET /v1/tags?category=` and `GET /v1/categories`; category FAQs come with Phase 4. |
| 2026-12-15 | Note from P3-BE-04 on P3-FE-09: the results page and suggestions read `GET /v1/search` and `/v1/search/suggestions`; the shared length limit is `SEARCH_QUERY_MAX_LENGTH`. |
| 2026-12-15 | Note from P3-BE-05 on P3-FE-08: the collection page reads `GET /v1/collections/{slug}` (the collection and one page of its game tiles in one answer). |
| 2026-12-15 | Note from P3-BE-06 on P3-FE-04: the homepage reads `GET /v1/homepage` (a union on `type`; empty sections already left out). |
| 2026-12-15 | Note from P3-BE-09 on P3-FE-15: the player auth API, the three pages the emails link to, and `registrationOpen` in the public settings. |
| 2026-12-15 | Notes from P3-BE-10 and P3-BE-11 on P3-FE-10 and P3-FE-11: favorites and plays by slug, and the account routes. |
| 2026-12-15 | Notes from P3-BE-12 on P3-FE-02 and P3-FE-13: `rating` on tiles and the game page, and the rating routes. |
| 2026-12-15 | Note from P3-BE-13 on P3-FE-16: the saved progress routes and how the player answers the game. |
| 2026-12-15 | Note from P3-BE-14 on P3-FE-15: `preferences` on the player, and the account change and deletion routes. |
| 2026-12-15 | **P3-FE-01 done:** catalogue services (one per resource) with cache tags, count and date formatting, and the `page`/`sort` parser. |
| 2026-12-15 | Note from P3-FE-02 on itself: the heart marker slot (filled by P3-FE-10), no hover preview until the API sends one, and the image variant loader (FE-0023). |
| 2026-12-15 | **P3-FE-02 and P3-FE-03 done:** game tiles, cards, grids and the section components, with gallery screenshots drawn by CI. |
| 2026-12-15 | P3-FE-04 built (ticked once CI draws its screenshots): the homepage renderer, `RichText` with a server-side sanitiser, the homepage service that skips a section it cannot read, and `tests/home.spec.ts`. The shell screenshots (P1-FE-11) now use the 404 page, because the home page's content changes. |
| 2026-12-15 | **P3-FE-05 done:** `ListBanner` and the `ListPage` template, with the 404 past the last page inside it. |
| 2026-12-15 | P3-FE-04: the home and shell screenshots drawn by CI are committed. The font test reads its mono label on the component gallery, because the homepage has one only when its sections draw one. |
| 2026-12-15 | P3-FE-06 built (ticked once CI draws its screenshots): the category page, its tag pills and About panel, the sidebar's "Categories" group and a linked category in the game page's breadcrumb. Screenshots hide the sidebar group, because other tests add categories. |
| 2026-12-15 | **P3-FE-07 done:** `/games`, `/new-games`, `/popular-games` and `/trending-games` on one fixed-list page, with their own texts and hues for `/games` and `/trending-games`. |
| 2026-12-15 | **P3-FE-04 and P3-FE-06 done:** CI drew the category screenshots and passed the homepage and shell ones. |
| 2026-12-15 | **P3-FE-08 done:** tag and collection pages, with fixed banner hues and the collection's description below its games. |
| 2026-12-15 | **P3-FE-09 done:** the search results page, with a "Search again" box that keeps the query; the header box gains the length limit. |
| 2026-12-15 | **P3-FE-10 done:** favorites on the device: the heart in the player bar, the header count, the marks on cards and `/favorites`, with tiles from the new `POST /v1/games/lookup` (backend P3-BE-15). `FixedListPage` moved to `features/fixed-lists/`; the Playwright servers get the test port's `WEB_ORIGIN`. |
| 2026-12-15 | **P3-FE-11 done:** recently played on the device: a play is recorded when the game reaches its ready screen, the homepage's "Continue playing" strip and `/recently-played`. `ContinueCard` moved to `features/recently-played/`; the account sync of plays comes with the login steps. |
| 2026-12-15 | Fix: `/favorites` (P3-FE-10) read the configuration when its module loaded, which broke the Docker image build (no environment at build time). It and `/recently-played` now use `generateMetadata()`, with tests; the rule is in [conventions](../conventions.md). |
| 2026-12-15 | **P3-FE-12 done:** the full game page: info panel with every block the game has, "More like this", "Popular right now" and the two columns; indexed with its canonical address. Report a problem stays with Phase 6. |
| 2026-12-15 | **P3-FE-13 done:** the action bar's votes (read in the browser, shown at once, put back on error, a toast on a refused or rate-limited vote), the favorite heart and Share (share sheet or copied link), and the "by {developer}" line. |
| 2026-12-15 | **P3-FE-14 done:** ad slot placeholders with the reserved size of the four prototype placements, per device by CSS, on the home, list and game pages, only when `WEB_SHOW_AD_PLACEHOLDERS` is on (FE-0024). |
| 2026-12-15 | **P3-FE-15 done:** player accounts: login, register, account (name, theme, delete), log out, the email-link pages and the header corner; the session and CSRF token in the browser's memory; every account page 404 while registration is closed (FE-0025). The account browser tests run in a project of their own. |
| 2026-12-15 | **P3-FE-16 done:** a logged-in player's favorites and recently played follow the account (merged at login, a copy on the device, emptied at logout), and saved game progress goes through the player to the API for a confirmed email (FE-0026). |
| 2026-12-15 | **P3-FE-17 done:** responsive pass: no sideways overflow from 360 to 1920px, 44px touch areas on coarse pointers, and a phone header whose search folds to a pill and whose favorites count is a badge (FE-0027). |
| 2026-12-15 | **P3-FE-18 done:** review against the prototype written down in prototype-reference.md; the Play icon, Restart and Fullscreen words and the favicons added; baselines and axe for the player, empty favorites and empty search, and a failing list's "Try again". |
| 2026-12-15 | Follow-up to P3-FE-17 from CI: the section header's "See all" link gets the 44px `touch-target`; the gallery screenshot test scrolls the sideways strips back after loading their images; the phone shell, gallery and homepage baselines redrawn by CI (taller footer, the ad slot of P3-FE-14). |
| 2026-12-16 | Phase review (P3-PL-05): the phone player's start screen leaves out the big icon on stages under 320px, and trending chips keep a 10px row gap on touch screens so their tap areas never overlap, each with a new test; docs brought up to date; definition of done ticked; **plan done**. |
| 2026-12-16 | Follow-up from the phase review's CI Lighthouse run: the player is imported directly instead of through `next/dynamic`, whose streamed placeholder shifted the phone game page by 0.135 (FE-0020 update; new test in `game-page-content.spec.ts`). `@zappyo/validation` is marked free of side effects, so admin schemas no longer ship to the website. JavaScript measured by hand (performance.md section 11); the overrun goes to P8-FE-02. |
