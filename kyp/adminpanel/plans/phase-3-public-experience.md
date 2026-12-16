# Phase 3 — Public Gaming Experience · Admin panel

| | |
|---|---|
| **Status** | Done — P3-AD-01 to P3-AD-10 (2026-12-16) |
| **Area** | Admin panel |
| **Depends on** | Admin Phase 2 done. Backend Phase 3 (homepage sections, collections, featured and ordering fields, cache refresh of the public site). |
| **Last updated** | 2026-12-16 |

## Goal

Phase 3 is mostly public-website work. The admin panel's part is small but important: admins get the
controls that decide **what the public site shows** — homepage sections, curated collections, featured games
and manual ordering — so nothing on the homepage is hardcoded.

## Read first

- [../screens.md](../screens.md) — Website and Catalogue sections
- [../conventions.md](../conventions.md), [../ui-ux.md](../ui-ux.md)
- [../../frontend/README.md](../../frontend/README.md) — what the public site reads from these settings
- [../../backend/api-design.md](../../backend/api-design.md)
- [../../plans/phase-3-public-experience.md](../../plans/phase-3-public-experience.md) — the phase overview

## In scope / Out of scope

- **In:** game picker, homepage sections editor, collections, featured toggle and homepage placement on
  games, featured categories check, "View on site" links, the player settings screen (registration and the
  rating minimum), end-to-end checks that admin changes reach the public site.
- **Out:** navigation and footer editors (Phase 4). Promotional banners and ad placements on the homepage
  (Phase 5). Player account management screens — not planned; add a plan step first if the owner wants them.

## Steps

### Building block

- [x] **P3-AD-01 — Game picker**
  - **Do:** Build the game picker dialog: search published games (option to include drafts), filter by
    category, multi-select, shows what is already selected. Returns an ordered list.
  - **Where:** `components/pickers/game-picker.tsx`
  - **Depends on:** Phase 2 games list endpoint.
  - **Done when:** the picker can be dropped into any form to choose one or many games.
  - **Tests:** component — search debounce, already-selected items are marked, selection limit respected,
    keyboard use.
  - **Plan change (P2-PL-07 review, 2026-12-14):** `components/pickers/` holds the category picker, media
    picker and tag input from Phase 2 (`catalogue.ts` and `catalogue.queries.ts` load their data); add the
    game picker beside them and reuse that loading pattern.
  - **Built (2026-12-15):** `components/pickers/game-picker.tsx`: `GamePickerDialog` (title, the chosen
    games, a `limit`, `onPick` with the whole ordered list) and `pickedFromListItem`. Its games are
    `AdminCollectionGame`, the shape collections and homepage sections list. `searchGames` in `catalogue.ts`
    and `useGameSearch` in `catalogue.queries.ts` (`GET /games`, title order, 20 at a time, published only
    unless drafts are included, no bin). It needs `games.view` and says so without it (screens.md).
  - **Tests (passed):** Vitest `game-picker.test.tsx` (9): one request after typing stops; drafts and the
    category filter; chosen games start ticked and new ones join at the end; unticking removes; at the limit
    the other boxes are disabled with a message, a chosen one can still be unticked; Space ticks and Enter
    on "Use these games" returns the list; no match and failed loads; no search without `games.view`;
    `pickedFromListItem` visibility.

### Homepage

- [x] **P3-AD-02 — Homepage sections list**
  - **Do:** Build `/homepage`: sections in their public order with drag to reorder, show/hide switch, title,
    type and source summary ("Trending · automatic · 20 games").
  - **Where:** `features/homepage/`, `app/(panel)/homepage/`
  - **Depends on:** Phase 2 `SortableList`; backend homepage-sections endpoints.
  - **Done when:** order and visibility changes are saved and shown on the public homepage.
  - **Tests:** component — four states, reorder saves, toggle saves, gated by `homepage.manage`.
  - **Plan change (P3-BE-06, 2026-12-15):** read `GET /v1/admin/homepage/sections` (every section in order
    with `settings` and hand-picked games); save the order with `PUT …/sections/order` listing every section
    once, visibility with `PATCH` and the `updatedAt` read. The source summary comes from `settings`
    (`source`, `limit`) ([BE-0017](../../backend/decisions/BE-0017-homepage-section-rules.md)).
  - **Built:** `features/homepage/` (api, queries, `lib/section-types.ts`, screen, row) and
    `app/(panel)/homepage/page.tsx`; a **Website** group in the sidebar with Homepage; `routes.homepage()`.
    The list is a `SortableList` (the order saves with `PUT …/order`, snapping back on refusal); each row has
    the summary line, a `Switch` (new in `components/form/switch.tsx`, also used by `SwitchField`) and a menu
    (Edit…, Move up, Move down, Delete… with a confirm). New section is off at 40 sections. Success toasts
    end "The website updates within a few seconds." (`lib/public-site.ts`).
  - **Tests (passed):** `homepage-screen.test.tsx` (8: loading, list and summaries, empty, error and Try
    again, reorder saved, refused reorder snaps back, show/hide with `updatedAt`, delete asks first, New
    section off at the limit), `homepage.api.test.ts` (3), `app/(panel)/homepage/page.test.tsx` (gated by
    `homepage.manage`), `lib/navigation.test.ts` and `lib/routes.test.ts`. Whether the public homepage follows
    is checked end to end in P3-AD-09.

- [x] **P3-AD-03 — Homepage section editor**
  - **Do:** Dialog to add or edit a section: title, section type (featured, trending, most played, new games,
    popular categories, recommended, category row, collection row, custom list, intro text), source
    (automatic rule or hand-picked games through the game picker), item limit, visibility. Field set changes
    with the type. Section types come from the API, not from a hardcoded list.
  - **Where:** `features/homepage/components/homepage-section-dialog.tsx`
  - **Depends on:** P3-AD-01, P3-AD-02
  - **Done when:** each section type can be created, edited and removed.
  - **Tests:** component — fields follow the chosen type; a manual section needs at least one game; removing
    a section asks for confirmation.
  - **Plan change (P3-PL-01 review, 2026-12-15):** the types above are the API's `FEATURED`, `TRENDING`,
    `MOST_PLAYED`, `NEW`, `CATEGORIES`, `RECOMMENDED`, `CATEGORY` (category row, added at this review),
    `COLLECTION`, `MANUAL` (custom list) and `SEO_TEXT` (intro text); the backend's P3-BE-06 note maps them
    to the prototype.
  - **Plan change (P3-BE-06, 2026-12-15):** the type list and each type's default settings come from
    `GET /v1/admin/homepage/section-types` (`hasGames`, `allowsManualGames`, `isPerVisitor`); the fields of
    each type are `HOMEPAGE_SECTION_SETTINGS` in `@zappyo/validation`, which the form uses for its checks.
    Settings errors come back as `400` with `settings.<field>` paths. Hand-picked games are saved with
    `PUT …/sections/{id}/games` (at most 48) for `MANUAL` and for types with `source: MANUAL`.
    `PROMO_BANNER`, `AD_SLOT`, `DEVELOPER_CTA`, `RECENTLY_PLAYED` and `FAVORITES` are also types the API
    offers.
  - **Built:** `HomepageSectionDialog` and `section-settings-fields.tsx`. The form schema checks `settings`
    against `HOMEPAGE_SECTION_SETTINGS[type]` (errors on `settings.<field>`, worded for admins) and needs a
    game when `usesManualGames`. The fields come from the type's schema keys; a new type starts from the
    API's `defaultSettings` (each field's default and blanks where the API sends `null`). Hand-picked games:
    a sortable list with Remove and the game picker (at most 48). Saving sends only the changed fields
    (`type` always with its `settings`), then `PUT …/games` with the newest `updatedAt`; a create whose
    games fail still closes, with an error toast, so the section is not added twice. The collection select
    reads published collections (`readPublishedCollections` in `components/pickers/catalogue.ts`) and needs
    `collections.manage`; every built-in role with `homepage.manage` has it, and the field says so for a
    role without.
  - **Tests (passed):** `homepage-section-dialog.test.tsx` (6: a new custom list needs a game, then creates
    and saves its games in order; the fields follow the type, and the games only when hand-picked; settings
    checked before saving; only changed fields sent, then the games with the new `updatedAt`; only the games
    when nothing else changed; an API settings error on its field), `catalogue.test.ts` (published
    collections). Delete asks first: `homepage-screen.test.tsx`.

### Collections

- [x] **P3-AD-04 — Collections list**
  - **Do:** Build `/collections` table: title, slug, number of games, visibility, updated.
  - **Where:** `features/collections/`, `app/(panel)/collections/`
  - **Depends on:** Phase 1 `DataTable`; backend collections endpoints.
  - **Done when:** the list filters and pages on the server.
  - **Tests:** component — four states, gated by `collections.manage`.
  - **Plan change (P3-BE-05, 2026-12-15):** read `GET /v1/admin/collections` (filters `q` and `status`; sorts
    `title`, `createdAt`, `updatedAt`). "Visibility" is the content status (`DRAFT` / `PUBLISHED`); the row
    has `gamesCount` (games not in the bin) and the cover.
  - **Built:** `CollectionsScreen` on the shared `DataTable`: title (links to the editor) with its
    `/collection/<slug>` address, Visibility (the content badge), Games, Updated; search by title or slug, a
    Visibility filter, paging, all on the server through the address. Row actions Edit and Delete… (asked
    first). New collection links to `/collections/new`, also from the empty state. The three pages call
    `requirePermission('collections.manage')`; the Catalogue menu shows Collections with that permission.
  - **Tests (passed):** `collections-screen.test.tsx` (5: loading then rows, error with request id, empty
    state, the Visibility filter sent to the API, delete after asking), `collections/page.test.tsx` (the
    three pages gated by `collections.manage`), `collections.api.test.ts`, `navigation.test.ts`,
    `routes.test.ts`.

- [x] **P3-AD-05 — Collection editor**
  - **Do:** Form: title, slug, description (rich text), cover image, visibility, and the ordered games list
    (add with the game picker, drag to reorder, remove). Delete with confirm.
  - **Where:** `features/collections/components/collection-form.tsx`
  - **Depends on:** P3-AD-01, P3-AD-04
  - **Done when:** a collection page on the public site shows the games in the chosen order.
  - **Tests:** component — reorder and remove save; duplicate slug error; a hidden game in the list is marked
    as "not visible to players".
  - **Plan change (P3-BE-05, 2026-12-15):** the form saves fields with `PATCH` and the game list with
    `PUT …/games` (the whole ordered list, at most 200), each with the `updatedAt` it read: a `409
    STALE_UPDATE` asks the admin to reload, `409 SLUG_TAKEN` goes on the slug field. Each listed game has
    `isVisibleToPlayers`. The game picker must not offer games in the bin (the API refuses them); a binned game
    drops out of the list and comes back at the end if restored. The cover uses the media picker, which is open
    to `collections.manage` ([BE-0016](../../backend/decisions/BE-0016-collection-rules.md)).
  - **Built:** `/collections/new` creates the collection (title, slug following the title, rich-text
    description, cover from the media picker, Draft or Published, "Search engines may list its page") and
    opens it for its games. `/collections/[collectionId]` holds `CollectionForm` and `CollectionGamesPanel`,
    which share the collection last saved so each save sends the newest `updatedAt`. The games list is a
    `SortableList` of `PickedGameRow`s (`components/pickers/picked-game-row.tsx`, shared with the homepage
    dialog): drag or keyboard to reorder, Remove, Choose games… with the game picker (at most 200); each
    change saves the whole list with `PUT …/games`. A game players cannot see says "Not visible to players",
    and the count line says the website leaves it out. Delete in the header asks first and returns to the
    list. A `409 SLUG_TAKEN` goes on the slug field; a `409 STALE_UPDATE` opens the shared reload dialog.
    The public page showing the chosen order is checked by P3-AD-09.
  - **Tests (passed):** `collection-form-screen.test.tsx` (9: create as a draft and open; a taken slug on
    the slug field when creating and when editing; loading, then the games with the hidden one marked; not
    found; a reorder saved with the `updatedAt` loaded; remove saved, and the next change sends the newer
    `updatedAt`; games added from the picker; delete after asking).

### Featured and ordering

- [x] **P3-AD-06 — Featured and homepage placement on games**
  - **Do:** Add to the game Publication tab: featured toggle, homepage placement (which hand-picked sections
    include this game) and manual sort order. Add a quick "Feature / Unfeature" row action and a Featured
    filter to the games list.
  - **Where:** `features/games/`
  - **Depends on:** P3-AD-03; backend fields.
  - **Done when:** featuring a game from the list changes the public homepage.
  - **Tests:** component — toggle gated by `games.publish`; an unpublished game cannot be featured and says why.
  - **Plan change (P2-PL-07 review, 2026-12-14):** the manual order exists: the games list has an order mode
    (`features/games/components/game-order-editor.tsx`, the first 100 games, saved with
    `PUT /v1/admin/games/order`, P2-BE-24). Do not add a second sort-order field to the Publication tab; link
    to that mode instead. `games.is_featured` exists in the database already.
  - **Plan change (P3-PL-01 review, 2026-12-15):** `isFeatured` is already in `UpdateGameBodySchema`, saved by
    `PATCH /v1/admin/games/{gameId}`, which needs `games.edit`, while this step gates the toggle by
    `games.publish`. Decide here: move the flag to a route that needs `games.publish` (add the backend work
    and its tests to the backend plan first) or gate it by `games.edit`, and make the API and the panel
    agree.
  - **Decided (2026-12-15):** gated by `games.edit`, the API's rule; the panel features published games only
    ([AD-0012](../decisions/AD-0012-featuring-a-game-is-a-game-edit.md)). The test "toggle gated by
    `games.publish`" becomes "gated by `games.edit`". The Featured filter needed P3-BE-17.
  - **Built:** `lib/featuring.ts` (`mayFeature`, the reason, the toast), `useSetFeatured` (a `PATCH` of
    `isFeatured` with the `updatedAt` read), the games list's Featured filter, Featured mark and Feature /
    Unfeature row action, and `GameFeaturedSection` on the Publication tab: the switch (off with the reason
    for a game that is not published; a stale save reads the game again), the hand-picked homepage sections
    that list the game (`useHomepageSections`, with `homepage.manage`), and a link to the games list's order
    mode instead of a second order field. The public homepage following a featured game is checked by
    P3-AD-09.
  - **Tests (passed):** `featuring.test.ts` (2), `game-featuring.test.tsx` (11: feature from the list with the
    row's `updatedAt` and the mark; a draft says why and saves nothing; unfeature; no action without
    `games.edit`; the filter sent to the API; the switch saves; off with the reason for a draft; a hidden
    featured game can be unfeatured; read-only without `games.edit`; the sections that list the game; a stale
    save reads the game again). The games and homepage folders: 298 tests pass.

- [x] **P3-AD-07 — Featured categories check**
  - **Do:** Confirm the category featured flag and order from Phase 2 drive the public sidebar and the
    "Popular categories" section. Add a note on the categories screen saying where featured categories appear.
  - **Where:** `features/categories/`
  - **Depends on:** Phase 2 categories.
  - **Done when:** the note exists and the end-to-end check below passes.
  - **Tests:** covered by P3-AD-09.
  - **Checked (2026-12-15):** the website's sidebar lists the visible top-level categories in tree order
    (`apps/web/features/navigation/lib/sidebar-categories.ts`); it does not read the featured flag. Featured
    categories, in tree order, fill the `CATEGORIES` section ("Popular categories") and the `TRENDING`
    section's chips (`homepage.public-service.ts`).
  - **Built:** the note under the categories heading says exactly that. Its text is checked by
    `categories-screen.test.tsx` (13 pass).
  - **Tests (passed, 2026-12-16):** P3-AD-09's "a category made featured on its form is listed in the
    homepage's categories section" (`tests/e2e/public-site/homepage-and-settings.spec.ts`).

### Links to the public site

- [x] **P3-AD-08 — "View on site" links and freshness note**
  - **Do:** Add "View on site" to published games, categories and collections (opens the public URL in a new
    tab, built from the configured public site address). After a change that affects the public site, the
    success toast says "Saved. The website updates within a few seconds."
  - **Where:** `components/layout/page-header.tsx`, `lib/routes.ts` (public URL helpers)
  - **Depends on:** frontend Phase 3 routes exist.
  - **Done when:** every published item has a working link; unpublished items have none.
  - **Tests:** unit — public URL helpers; component — link hidden for unpublished items.
  - **Plan change (P2-PL-07 review, 2026-12-14):** the game editor's header already shows "View on site" for
    a live game, built from `WEB_ORIGIN` (`lib/env.ts`, `features/games/components/game-editor-shell.tsx`).
    Move that address helper into `lib/routes.ts` and use it for categories and collections too.
  - **Built:** `publicSite.game|category|collection(origin, slug)` in `lib/routes.ts` (the origin stays
    `webOrigin` from `usePanelConfig()`, read from `WEB_ORIGIN` on the server); `ViewOnSiteLink` in
    `components/layout/` (new tab, `noopener noreferrer`, "View on site (opens in a new tab)"). Shown in the
    game editor while published and not in the bin, on a visible category, and on a published collection.
    `savedMessageFor(message, isOnWebsite)` in `lib/public-site.ts` adds "The website updates within a few
    seconds." to the saves of a published game (Basic, Media, Game configuration, Content), a visible
    category and a visible tag; the homepage, collection and featured toasts already had it.
  - **Tests (passed):** `routes.test.ts` (the public addresses, a slug made safe), `public-site.test.ts`,
    `category-form-screen.test.tsx` and `collection-form-screen.test.tsx` (the link for a visible or
    published item, none for a hidden category or a draft collection), `game-editor-shell.test.tsx` (the
    game's link, unchanged), `tags-screen.test.tsx` and the category save (the new toast). Admin unit suite
    green.

### Settings

- [x] **P3-AD-10 — Player settings: registration and ratings**
  - **Do:** A settings screen for the two Phase 3 groups, built like the games settings screen (P2-AD-26):
    `registration` (`isOpen`: "Visitors can create accounts") and `player` (`ratingMinimumVotes`: "Show a
    game's rating from this many votes", 0–10,000; `progressMaxBytes`: "Largest saved game progress, in bytes",
    1,024–16,384, from P3-BE-13). Each form sends its whole group with the `updatedAt` it
    read; a stale save shows the usual "changed by someone else" message.
  - **Where:** `app/(panel)/system/settings/players/page.tsx`, `features/settings/components/`.
  - **Depends on:** P3-BE-09 and P3-BE-12 (the two groups).
  - **Done when:** an admin with `settings.manage` can open registration and change the rating minimum, and
    the public site follows.
  - **Tests:** component — loads both groups, saves each with its `updatedAt`, field errors from `400`,
    the stale message on `409`, hidden without `settings.manage`.
  - **Added (P3-BE-12, 2026-12-15):** no step covered these groups; the settings engine already serves them
    (`GET`/`PUT /v1/admin/settings/{group}`), so this is the screen only
    ([BE-0022](../../backend/decisions/BE-0022-ratings-and-the-anonymous-voter.md)).
  - **Built:** `PlayerSettingsScreen` at `/system/settings/players` ("Players" in `SettingsNav`), with
    `RegistrationForm` (a switch) and `PlayerForm` (two numbers); `lib/player-settings.ts` (the group and form
    schemas, `settingsBody`, `withFormFieldNames`, which turns the API's `values.<field>` paths into the form's
    names so a `400` lands on its field: the Games form uses it too); the group calls and hooks in
    `settings.api.ts` and `settings.queries.ts`. Each group loads and fails on its own. Both saves end
    with "The website updates within a few seconds." (the API refreshes the website's settings, and for
    `player` its game lists and homepage too). P3-AD-09 checks registration end to end; the rating minimum
    takes the same save and refresh path, and its effect on a game's rating is covered by the backend's and
    website's own tests (P3-BE-12, P3-FE-02, P3-FE-13).
  - **Tests (passed):** `player-settings-screen.test.tsx` (6: both groups load under Players; each group
    saved whole with its `updatedAt`; limits checked before sending; a `400` on its field; the stale dialog on
    `409`; one group failing leaves the other), `player-settings.test.ts` (2), `players/page.test.tsx` (gated
    by `settings.manage`). Settings folder: 21 pass.

### End-to-end

- [x] **P3-AD-09 — Phase 3 end-to-end suite**
  - **Do:** Tests that cross to the public site: reorder and hide a homepage section; hand-pick games for a
    section; create a collection and open its public page; feature a game; feature a category. Complete the
    public half of scenarios 7 and 11–12 (published game is reachable; hidden game is not). Extend the role
    matrix. Accessibility scan of new screens.
  - **Where:** `tests/e2e/admin/`
  - **Depends on:** all steps above; frontend Phase 3 homepage and listing pages.
  - **Done when:** the suite passes in CI.
  - **Tests:** this step is the tests.
  - **Plan change (P2-PL-07 review, 2026-12-14):** the end-to-end suite lives in `tests/e2e/` (`scenarios/`
    and `real-builds/`), not `tests/e2e/admin/`; it already starts the website. Scenarios 7 and 11 already
    check the public game resource (`200` after publishing, `404` after unpublishing); the public half left
    is the lists, search and homepage, which exist only after the frontend Phase 3 pages.
  - **Built:** `tests/e2e/public-site/` (added to the config's `testMatch`) with
    `fixtures/public-site.ts`: published test games made through the API (`publishTestGame`), sections and
    collections deleted after each test, `expectOnWebsite` (reads a website page again until the change is
    there, up to 30 seconds, because the website is refreshed by the API's job), and the registration
    setting. `homepage-and-settings.spec.ts` runs its tests one after another on desktop Chromium only: the
    homepage and the settings are shared by the whole site, and saving the order sends every section.
    `collections.spec.ts` runs on every project. Scenarios 7 and 11 now also read the game's category page
    and the search: listed once published, gone once hidden, back once published again (the game page and
    the game host of scenario 12 stay with P3-PL-04). The admin panel started by the config gets
    `WEB_ORIGIN`, so "View on site" opens the test website. The role matrix (`role-matrix.spec.ts`) has the
    Homepage and Collections sidebar items and the new routes and API reads, with a collection seeded for
    the file; the dashboard test counts the two new shortcuts; `accessibility.spec.ts` scans `/homepage`,
    `/collections`, `/collections/new` and `/system/settings/players` in both themes. The registration and
    player settings saves now say "The website updates within a few seconds." like the other public
    changes.
  - **Tests (passed, 2026-12-16):** `public-site/homepage-and-settings.spec.ts` (5: a hand-picked section
    made on the Homepage screen shows its games in the chosen order; moving a section up and hiding one;
    a game featured from the games list comes first in a Featured section; a category made featured is
    listed in a categories section; opening registration opens `/register`), `public-site/collections.spec.ts`
    (a published collection made in the panel has its page with its games in order, reached from "View on
    site"; made a draft, the page answers `404`), scenarios 7 and 11 with their list checks — all on Desktop
    Chromium, and the collection and scenario tests on Phone Chromium; admin `role-matrix.spec.ts`,
    `dashboard.spec.ts` and `accessibility.spec.ts` (33 pass, Desktop Chromium);
    `player-settings-screen.test.tsx` (the new toasts). CI runs the other browsers.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Public URL helpers, section-type field rules | Vitest |
| Integration | Homepage sections and collections against the real API (through the end-to-end environment) | Playwright |
| End-to-end | Admin change → public site result for sections, collections, featured games and categories | Playwright |
| Manual checks | Drag and drop with keyboard; both themes | — |

## Definition of done

- [x] All steps ticked.
- [x] All tests listed above pass in CI.
- [x] Lint and type-check pass.
- [x] kyp docs updated: [../screens.md](../screens.md), [../roles-and-permissions.md](../roles-and-permissions.md).

## Docs to update when this plan is finished

- [../screens.md](../screens.md) — final list of homepage section types.
- [../README.md](../README.md), [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-14 | Reviewed against Phase 2 as built (P2-PL-07): notes on P3-AD-01 (the pickers folder), P3-AD-06 (the manual order mode and `is_featured` exist), P3-AD-08 ("View on site" exists for games) and P3-AD-09 (the suite's real folder). P3-PL-01 still runs at phase start. |
| 2026-12-15 | **Reviewed at phase start (P3-PL-01).** Notes on P3-AD-03 (the API's section type names, with the new `CATEGORY`) and P3-AD-06 (the featured flag is saved with `games.edit` today). |
| 2026-12-15 | Notes from P3-BE-05 on P3-AD-04 and P3-AD-05: the collection routes, the stale and slug errors, `isVisibleToPlayers`, games in the bin, and the media picker open to `collections.manage`. |
| 2026-12-15 | Notes from P3-BE-06 on P3-AD-02 and P3-AD-03: the homepage routes, `section-types`, the shared settings schemas and the hand-picked list rules. |
| 2026-12-15 | Step P3-AD-10 added (P3-BE-12): the player settings screen for the `registration` and `player` groups. |
| 2026-12-15 | P3-AD-10 also shows `progressMaxBytes` (P3-BE-13, [BE-0023](../../backend/decisions/BE-0023-saved-progress-rules.md)). |
| 2026-12-15 | **P3-AD-01 done:** the game picker dialog in `components/pickers/`. |
| 2026-12-15 | **P3-AD-02 and P3-AD-03 done:** the `/homepage` screen and the section dialog; the Website sidebar group. |
| 2026-12-15 | **P3-AD-04 and P3-AD-05 done.** The collections list and editor, `PickedGameRow` shared with the homepage dialog. |
| 2026-12-15 | **P3-AD-06 done.** Featuring is a `games.edit` change for published games ([AD-0012](../decisions/AD-0012-featuring-a-game-is-a-game-edit.md)); the Featured filter came with P3-BE-17. |
| 2026-12-15 | **P3-AD-08 done:** `publicSite` and `ViewOnSiteLink`, and the website note on public-facing saves. P3-AD-07 built (the note); ticked with P3-AD-09. |
| 2026-12-15 | **P3-AD-10 done:** the Players settings section (registration, rating minimum, saved-progress limit). |
| 2026-12-16 | **P3-AD-09 done, and with it P3-AD-07.** The `tests/e2e/public-site/` suite, the public half of scenarios 7 and 11, the role matrix, dashboard and accessibility scan for the new screens; the settings toasts carry the website note. All steps ticked; the definition of done waits for CI. |
| 2026-12-16 | Definition of done met: every admin test passed in CI on commits 8488c4e and 5b42847 (Chromium, Firefox and WebKit, with the public-site scenarios); screens.md has the final list of homepage section types and the Phase 3 phases; roles-and-permissions.md has the Collections and Website sidebar groups (P3-PL-05). |
