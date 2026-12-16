# Phase 4 — SEO and CMS · Admin panel

| | |
|---|---|
| **Status** | In progress |
| **Area** | Admin panel |
| **Depends on** | Admin Phase 3 done. Backend Phase 4 (SEO metadata, redirects, robots, sitemap, reports, CMS pages and revisions, blog, FAQs, navigation). |
| **Last updated** | 2026-12-16 |

## Goal

Admins manage everything search engines and readers see beyond the games themselves: SEO defaults and
per-item SEO fields, redirects, robots and indexing rules, CMS pages with revisions and scheduling, the blog,
FAQs, and the header, sidebar and footer menus. No link or policy page is hardcoded in the website.

## Read first

- [../screens.md](../screens.md) — Website and SEO sections
- [../conventions.md](../conventions.md), [../ui-ux.md](../ui-ux.md), [../security.md](../security.md) (sections 7 and 9)
- [../../backend/api-design.md](../../backend/api-design.md)
- [../../frontend/README.md](../../frontend/README.md) — how the public site uses this content
- [../../plans/phase-4-seo-cms.md](../../plans/phase-4-seo-cms.md) — the phase overview

## In scope / Out of scope

- **In:** reusable SEO fields card and search preview; SEO tab on games; SEO fields on categories, tags,
  collections, pages and posts; SEO settings; redirects; robots, indexing rules and sitemap status; missing
  metadata and broken links reports; CMS pages, revisions, scheduling, preview; blog posts, categories, tags,
  authors; FAQ groups plus game and category FAQs; navigation menus.
- **Out:** consent and analytics integrations beyond storing an identifier (Phases 5 and 7). Multilingual
  content editing — the data model is ready for it, but no translation screens are planned yet.

## Steps

### Sidebar and routes (added at P4-PL-01)

The sidebar (`apps/admin/lib/navigation.ts`) has Catalogue, Website (Homepage) and System; each step that adds a
screen adds its entry and its `routes.*` builder (`lib/routes.ts`) and, where a public page exists, a
`publicSite.*` builder for View on site. The entries follow ui-ux.md: Website › Pages, Blog, FAQs,
Navigation; SEO › Settings, Redirects, Robots, Missing metadata, Broken links. The media library list
allows the new content permissions (decision 0025, consequences).

### SEO building blocks

- [x] **P4-AD-01 — SEO fields card and search preview**
  - **Do:** Build the reusable `SeoFieldsCard`: meta title and description with character counters and
    recommended lengths, canonical URL, Open Graph title and description, social image (media picker),
    index/noindex switch, structured-data options where the item type has them. Build `SearchPreview` that
    shows how the result may look, using the title template from settings.
  - **Where:** `features/seo/components/seo-fields-card.tsx`, `search-preview.tsx`
  - **Depends on:** Phase 1 form blocks, Phase 2 media picker; backend SEO metadata shape.
  - **Done when:** the card can be added to any form with one line.
  - **Tests:** component — counters and over-length warnings; empty fields show the default that will be
    used; preview follows the template.
  - **Plan change (P4-PL-01, 2026-12-16):** reuse `MediaField` (`components/pickers/media-picker.tsx`) and the form blocks. The empty-field hints show the defaults from the `seo` settings group (P4-BE-02). The card saves through the SEO metadata route of decision 0025 point 2, separately from the item's own form, and also holds the item's index switch.
  - **Built (2026-12-16):** `features/seo/`: `SeoFieldsCard` (`components/seo-fields-card.tsx`) is its own `AppForm` (it is placed beside an item's form, never inside it) that reads and saves `GET`/`PUT /seo/metadata/{type}/{id}` (`api/seo.api.ts`, `api/seo.queries.ts`, `seoKeys`). Sections: **Search engines and sharing** (the live `SearchPreview`, the API's warnings as "SEO advice", meta title with a counter of 60, meta description with a counter of 155, canonical address (a path on the site), and "Search engines may list this page" for every item but a fixed page), **When shared** (title, description, image with a 1200 × 630 size hint, and a game's social image), **Structured data** (one checkbox per type the kind of page can carry, `STRUCTURED_DATA_BY_TARGET`). Each empty box's hint names the default the page gets ("Left empty, the page uses: “Car Racing | Zappyo”"). Saves with `seo.manage` or the item's own edit permission (`SEO_ITEM_PERMISSIONS`, as the API's list); without either the card says so and reads nothing; `readOnly` for a host that is read only (a game in the bin). `SearchPreview` (`components/search-preview.tsx`) shows the address, title and description cut where search results cut them (60 and 155 characters), with "An estimate". Form rules and the save body are plain functions in `lib/seo-fields.ts` (empty text is sent as `null`; only offered types can be turned off; no index switch for fixed pages and a social image only for games, as the API refuses them). Shared: `TextField` takes `recommendedLength` like `TextareaField`, both through `CharacterCount` (`components/form/character-count.tsx`), which now says "(longer than advised)" in words past the length. **API change:** `AdminSeoMetadataSchema` gained `defaults` (the values with every field left empty: the title template filled with the item's own title, its own description or the site default), so the hints and the preview follow the title template without the admin reading the settings; `seo.service.ts` fills it with `buildPublicSeo(subject, null, site)`.
  - **Tests (passed):** `features/seo/components/seo-fields-card.test.tsx` (14): counters and the over-length warning in words; the API's advice; the default under each empty box; the preview shows the template's title while the title box is empty and the typed one after, and cuts a long title; the save body (trimmed title, index switch, social image, a structured-data type turned off, `updatedAt: null`) and the website note in the toast; a full URL refused as canonical; a tag offers only the breadcrumb and no social image; a fixed page has no index switch and sends neither `isIndexable` nor `socialImageMediaId`; `seo.manage` alone saves; without permission nothing is read; read only from the host; the stale-update dialog; the load error. `components/form/app-form.test.tsx` (the counter's new words). API: `seo.integration.test.ts` (10, `defaults` checked on a game). Admin typecheck and lint, API and validation typecheck and lint clean.

- [x] **P4-AD-02 — SEO on games, categories, tags and collections**
  - **Do:** Add the SEO tab to the game editor. Add the SEO card to the category form and collection form.
    Add SEO fields and an index switch to the tag dialog (tags default to noindex until they have enough
    content). Save is allowed with `seo.manage` or the item's own edit permission.
  - **Where:** `features/games/`, `features/categories/`, `features/tags/`, `features/collections/`
  - **Depends on:** P4-AD-01
  - **Done when:** SEO values saved here appear in the public page's metadata.
  - **Tests:** component — an SEO Manager can save the SEO tab but not the Basic tab; noindex switch state
    is shown in the list as a small marker.
  - **Plan change (P2-AD-13):** a game's social image is its `SOCIAL` media role. Today only
    `PUT …/games/{id}/media` sets it: that needs `games.edit`, replaces every role at once and sends the
    game's `updatedAt`. The Media tab sends the social image back as it is. For an SEO Manager to set it,
    give the SEO save its own way to set only this role (with `seo.manage` or `games.edit`), and keep the
    Media tab's rule of sending back what it does not show.
  - **Plan change (P3-PL-05 review, 2026-12-16):** the collections screens exist since Phase 3 (P3-AD); their form gets the SEO card like games, categories and tags.
  - **Plan change (P4-PL-01, 2026-12-16):** no SEO tab exists: add `'seo'` to `GameEditorTab` (`lib/routes.ts`) and to `EDITOR_TABS`/`BUILT_TABS` (`features/games/lib/editor-tabs.ts`), between Content and Publication (ui-ux.md). `GameEditorShell` decides one `canEdit` from `games.edit` for every tab; it becomes per tab (the SEO tab with `seo.manage` or `games.edit`), which the planned test needs. The index switches that exist move into the SEO card instead of being added twice: the collection form's "Search engines may list its page" switch, and the `isIndexable` field of categories and tags, which the API has but neither form shows. Tags stay indexable by default (`CreateTagBodySchema`); thin tag pages are kept out of search by the minimum-games rule in the SEO settings (decision 0025 point 1), so "tags default to noindex" is dropped. The editors of collections, pages and posts open for `seo.manage` read-only except the SEO card (decision 0025 point 3): their route guards accept `seo.manage` too. Add meta title and description to the publish checklist's recommended hints (`features/games/lib/publication.ts`).
  - **Built (2026-12-16):** the game editor's **SEO** tab (`'seo'` in `GameEditorTab`, `EDITOR_TABS` and `BUILT_TABS`, between Content and Publication; `features/games/components/game-seo-tab.tsx`, `app/(panel)/games/[gameId]/seo/page.tsx`) is `SeoFieldsCard` with the game's social image; after a save the game is read again so the Media tab sends the new social image back. `GameEditorShell` now decides `canEdit` per tab with `tabEditRule` (`games.edit`; the SEO tab `games.edit` or `seo.manage`), with its own read-only line on the SEO tab. The publish checklist's recommended hints gain "A meta title" and "A meta description" on the SEO tab, read only by an admin who may see the SEO fields (`recommendedHints(game, seo)`). The category edit page, the tag edit dialog and the collection edit page show the SEO card (with the index switch) after their own form; the collection form's "Search engines may list its page" box is gone (a new collection starts indexable). The collection edit page opens for `seo.manage` too (`requirePermission({ anyOf: ['collections.manage', 'seo.manage'] })`): without `collections.manage` the form and games list are read only, Delete and Choose games… are hidden and a line says why. `NoindexMarker` ("Not in search", `features/seo/components/noindex-marker.tsx`) marks a noindex item in the categories tree and the tags and collections tables. After an SEO save each host refreshes its list. **API changes:** `GET /v1/admin/collections/{id}` is `authenticated` and lets in `collections.manage` or `seo.manage` (`requireAnyPermission`, new in `common/auth/permission-guard.ts`), so an SEO Manager can see the collection beside its SEO card; `saveItemIndexable` (`seo/seo.items.ts`) keeps the item's `updatedAt`, so changing the index switch in the SEO card does not make the item's own form, open on the same page, stale. **Not done here:** the games list has no noindex marker, because the admin game list (`AdminGameListItemSchema`) has no `isIndexable`; it can come with a later step that needs it.
  - **Tests (passed):** `game-seo-tab.test.tsx` (4: an SEO Manager saves; `games.edit` saves; read only in the bin; `games.view` alone reads nothing), `game-editor-shell.test.tsx` (the SEO tab in the bar; an SEO Manager can change the SEO tab but not Basic, and the SEO tab's own read-only line), `editor-tabs.test.ts` (the tab order and `tabEditRule`), `publication.test.ts` and `game-publication-tab.test.tsx` (the meta title and description hints and their link to the SEO tab; not read without the permission), `collection-form-screen.test.tsx` (the index switch is in the SEO card; read only for an SEO Manager except the SEO card), `collections-screen.test.tsx`, `tags-screen.test.tsx` and `categories-screen.test.tsx` (the "Not in search" marker; the tag dialog's SEO card), `category-form-screen.test.tsx` (the SEO card under the form), `app/(panel)/collections/page.test.tsx` and `app/(panel)/games/[gameId]/seo/page.test.tsx` (the guards). Admin: the 52 test files of games, collections, categories, tags and SEO pass (432 tests). API integration: `collections.integration.test.ts` (an SEO Manager reads one collection and changes nothing) and `seo.integration.test.ts` (the category's `updatedAt` is kept when its index switch changes), 21 tests. Typecheck and lint clean for admin and API. "SEO values saved here appear in the public page's metadata" is covered by the API's `seo.integration.test.ts`; the browser journey is P4-AD-17.

### SEO management

- [x] **P4-AD-03 — SEO settings**
  - **Do:** Build `/seo/settings`: default title template, default meta description, default social image,
    canonical domain, Search Console verification value, analytics integration identifier. Identifiers are
    validated by pattern; no script fields.
  - **Where:** `features/seo/`, `app/(panel)/seo/settings/`
  - **Depends on:** Phase 1 form blocks; backend SEO settings endpoints.
  - **Done when:** changing the title template changes the search preview everywhere.
  - **Tests:** component — template must contain the title placeholder; invalid identifier rejected.
  - **Plan change (P4-PL-01, 2026-12-16):** settings screens live at `/system/settings/{group}` (`features/settings/`, `settings.manage`); `/seo/settings` is a separate route with `seo.manage` that follows the same pattern (one form per group, the whole group with `updatedAt`, the stale-update dialog). No analytics identifier here (decision 0025 point 7). The form also holds the trusted link hosts (P4-BE-02) with the note that the change applies to content saved afterwards, and the indexing rules (shared with P4-AD-05).
  - **Built (2026-12-16):** `/seo/settings` (`app/(panel)/seo/settings/page.tsx`, guard `seo.manage`; `features/seo/components/seo-settings-screen.tsx`, `features/seo/lib/seo-settings.ts`) is one `AppForm` for the whole `seo` group: the eight title templates, each with "Example: …" filled the way the API fills it (`fillTitleTemplate`) and a game page's `SearchPreview` that follows the game template and the default description as typed; every template but the homepage's must hold `{title}`; the default meta description (with the advised-length counter) and the default image when shared (`MediaFormField`); the canonical address (`''` = the website's own); the Google and Bing verification codes (codes only, checked with `SiteVerificationSchema`); the trusted link hosts, one per line, each line checked (applies to content saved afterwards); and the fewest public games for a category or tag page to be listed. The save sends the whole group with the `updatedAt` it loaded and the robots paths as loaded (P4-AD-05 edits them); a `400` lands on the form's fields; the stale-update dialog reloads the latest. After a save every cached SEO card (`seoKeys.allMetadata()`) is read again, so the title templates change the search preview everywhere. Sidebar: a new **SEO** group with **SEO settings** (`routes.seoSettings()`). **API change (decision 0026):** the admin panel never reads the stored media key: `GET /v1/admin/seo/settings` answers `AdminSeoSettingsSchema` (`defaultSocialImageMediaId`, the image as a `MediaAssetSummary`, the site name and tagline) and `PUT` takes `SaveAdminSeoSettingsBodySchema`; the API stores the key of the image's widest WebP variant and refuses an image that is not processed. **Validation:** `AdminSeoSettingsValuesSchema`, `AdminSeoSettingsSchema` and `SaveAdminSeoSettingsBodySchema` (`seo/seo.schemas.ts`); `SiteVerificationSchema` is now exported.
  - **Tests (passed):** `seo-settings-screen.test.tsx` (8: the templates with their examples and the game page preview; the example and preview follow typing; a page template without `{title}` is refused but the homepage's is not; an unknown variable, a verification meta tag, an address with a path and a bad host line are refused; the save sends the whole group with the image id, the loaded robots paths and `updatedAt`, then the saved `updatedAt`; a save marks the cached SEO cards for a new read; the API's refusal of the image lands on the image field; the load error offers a retry), `app/(panel)/seo/settings/page.test.tsx` (2: the `seo.manage` guard), `lib/navigation.test.ts` and `lib/routes.test.ts` (the SEO settings entry and route). Validation: `seo.schemas.test.ts` (the admin save body takes a media id, never a key). API integration: `seo.integration.test.ts` and `sitemap.integration.test.ts` (24, including the image saved by id, its key stored and never sent back, an unprocessed image refused). Admin: all 167 test files pass (1,326 tests). Typecheck and lint clean for admin, API and validation.

- [x] **P4-AD-04 — Redirects**
  - **Do:** Build `/seo/redirects`: table (from, to, type, hits, source: automatic or manual, created),
    add/edit dialog, delete. Show warnings from the API for loops, chains and a "from" path that is a live page.
  - **Where:** `features/seo/` (redirects), `app/(panel)/seo/redirects/`
  - **Depends on:** Phase 1 `DataTable`; backend redirects endpoints.
  - **Done when:** a manual redirect works on the public site; a slug change creates an automatic one that
    appears in the table.
  - **Tests:** component — loop and chain warnings; paths must start with `/`; gated by `redirects.manage`.
  - **Plan change (P2-AD-12):** until redirects exist, `SlugField`'s `isPublished` warning says honestly
    that links to the old address stop working ("This is live on the website. Saving a new slug moves it
    to a new address, and links to the old address stop working.", `components/form/long-fields.tsx`).
    Once a slug change makes an automatic redirect, change it to say the old address will redirect, as
    conventions.md section 3 rule 6 asks, and update the tests that read it (`game-basic-form.test.tsx`,
    `tests/game-basic.spec.ts`).
  - **Plan change (P4-PL-01, 2026-12-16):** `game-basic-form.test.tsx` matches only the start of the warning, so only `tests/game-basic.spec.ts` reads the full text. Only the game form passes `isPublished` to `SlugField`; categories, tags (visible), collections (published), pages and posts (published) get the same warning in this step. `conventions.md` section 3 rule 6 loses its "as built" exception.
  - **Built (2026-12-16):** `/seo/redirects` (`app/(panel)/seo/redirects/page.tsx`, guard `redirects.manage`; `features/seo/components/redirects-screen.tsx`, `redirect-dialog.tsx`, `redirects.columns.tsx`, `features/seo/lib/redirect-form.ts`, `features/seo/api/redirects.api.ts` and `redirects.queries.ts`). The table shows the old path (a button that opens the edit dialog), the new path, the kind (Permanent (301) or Temporary (302)), the visits, how it was made (automatic or manual) and when it was added; it searches by path (`q`), filters by `source` and pages on the server. `RedirectDialog` adds or edits one: both paths are checked with the shared `RedirectPathSchema` (start with `/`, no full address, no `?` or `#`, normalised as stored) and may not be the same; the kind is a radio choice. The API's refusals land on fields: `REDIRECT_LOOP` on the new path, `REDIRECT_FROM_LIVE_PAGE` and `ALREADY_EXISTS` on the old path. The API never stores a chain, so when the stored target differs from the one typed, a notice above the table says the redirect goes straight to the final page (the chain warning). Editing an automatic redirect says saving makes it manual; the save sends the whole form with the `updatedAt` it opened. Delete asks first. Sidebar: SEO › Redirects (`routes.redirects()`). `SlugField`'s warning now says "…and the old address redirects to it." (the API adds the redirect on a slug change, P4-BE-03), and the category form (visible), the tag dialog (visible) and the collection form (published) pass `isPublished` too; `conventions.md` section 3 rule 6 lost its "as built" exception. Pages and posts get it with their editors (P4-AD-09, P4-AD-12).
  - **Tests (passed):** `redirects-screen.test.tsx` (11: the columns; search and the source filter reach the API; the empty state; paths must start with `/` and not be full addresses; not to its own address; the body is normalised, 301 unless chosen; a loop on the new path; a live page and a taken old path on the old path; the chain notice and its dismissal; an automatic redirect's edit with its `updatedAt`; delete after asking), `app/(panel)/seo/redirects/page.test.tsx` (2: the `redirects.manage` guard), `lib/navigation.test.ts` and `lib/routes.test.ts`, and the slug warning on a visible category, a visible tag and a published collection (none on a hidden or draft one) in `category-form-screen.test.tsx`, `tags-screen.test.tsx` and `collection-form-screen.test.tsx`. The 50 test files of SEO, tags, categories, collections, the new page and `lib` pass (343 tests). Typecheck and lint clean. `tests/game-basic.spec.ts` reads the new warning text; it was **not run** here (browser suite; P4-AD-17 runs the Phase 4 browser journeys). "A manual redirect works on the public site; a slug change makes an automatic one" is covered by the API's `redirects.integration.test.ts`; the browser journey is P4-AD-17.

- [x] **P4-AD-05 — Robots, indexing rules and sitemap status**
  - **Do:** Build `/seo/robots`: plain-text robots editor with validation and a live preview of the final
    file; indexing rules per page type (search results, tag pages, filtered lists); sitemap status card (last
    built, URL count, errors) with **Rebuild now**. Confirm dialog before saving a rule that blocks the whole site.
  - **Where:** `features/seo/` (robots), `app/(panel)/seo/robots/`
  - **Depends on:** backend robots and sitemap endpoints.
  - **Done when:** the public `robots.txt` matches the preview.
  - **Tests:** component — "Disallow: /" for all agents needs typed confirmation; invalid syntax is flagged
    with the line number.
  - **Plan change (P4-PL-01, 2026-12-16):** the typed confirmation is `ConfirmDialog`'s `typedConfirmation` prop (`components/feedback/confirm-dialog.tsx`); the Do and Tests mean the same thing.
  - **Built (2026-12-16):** `/seo/robots` (`app/(panel)/seo/robots/page.tsx`, guard `seo.manage`; `features/seo/components/robots-screen.tsx`, `features/seo/lib/robots.ts`), titled **Robots and sitemap**. **Robots rules:** the `seo` group's `robotsDisallowedPaths` as text, one `Disallow: /path` per line; each wrong line is flagged with its number (not a `Disallow:` line, a path without `/`, a repeat), at most 50. The preview shows the production `robots.txt` as typed: `User-agent: *`, `Allow: /`, `ROBOTS_ALWAYS_DISALLOWED`, the admin's paths without repeats, and the sitemap line on the canonical origin (else the website's). The save sends the whole group as loaded with the new paths and its `updatedAt`. A rule that newly blocks the whole site (`/` or `/*`) opens `ConfirmDialog` with the typed word `BLOCK`; declining throws the new `SaveCancelledError` (`components/form/form-helpers.ts`, handled by `AppForm`), so the form keeps the change with no banner and no toast. **Indexing rules:** the category and tag minimum games from the settings (with a link to SEO settings, where they are changed, P4-AD-03), and the pages never listed. **Sitemap status:** each sitemap's addresses, files and latest change, the total, and **Check again**, from the new `GET /v1/admin/seo/sitemap`. **Changed from the plan:** there is no "Rebuild now", because nothing is built ahead: the API answers the sitemap from live data and the website refreshes its copy with its cache tags; "Check again" reads the counts afresh. Saving the SEO settings now also marks the sitemap status for a new read (the minimums change it). Sidebar: SEO › Robots and sitemap (`routes.robots()`). **API change:** `GET /v1/admin/seo/sitemap` (`seo.manage`), the same index as the public route, uncached and open in maintenance mode.
  - **Tests (passed):** `robots-screen.test.tsx` (7: the saved rules and the preview following typing, without a repeated fixed path; a wrong line flagged with its number for each of the three mistakes; the save body and its `updatedAt`; `Disallow: /` asks for the typed word, cancelling keeps the change unsaved without a banner or toast, typing `BLOCK` saves; the indexing rules and their link; the sitemap counts, total and Check again; the sitemap load error), `app-form.test.tsx` (a cancelled save keeps the changes with no banner and no toast), `app/(panel)/seo/robots/page.test.tsx` (2: the guard), `lib/navigation.test.ts`, `lib/routes.test.ts`. API integration: `sitemap.integration.test.ts` (14, with the admin index and its permission, and the admin index during maintenance). Admin: 171 test files; every test passes except one run of `game-build-upload.test.tsx` ("carries on by itself once the connection is back"), a timing test unrelated to this step that passed three times on its own. Typecheck and lint clean for admin and API. "The public `robots.txt` matches the preview" depends on the website's `app/robots.ts` (P4-FE); the preview follows kyp/frontend/seo.md section 5.

- [x] **P4-AD-06 — Missing metadata report**
  - **Do:** Build `/seo/missing-metadata`: published items with a missing or too-long title, description or
    social image, filter by item type and problem, each row links to the right editor tab.
  - **Where:** `features/seo/` (reports), `app/(panel)/seo/missing-metadata/`
  - **Depends on:** P4-AD-02; backend report endpoint.
  - **Done when:** fixing an item removes it from the report.
  - **Tests:** component — four states, including the pleasant empty state "Nothing is missing".
  - **Plan change (P4-PL-01, 2026-12-16):** the tag editor is a dialog on `/tags` with no address of its own: add `?edit={tagId}` to open it, so a report row can link to it. Game rows link to the SEO tab (P4-AD-02).
  - **Note (P4-BE-05 built, 2026-12-16):** `GET /v1/admin/seo/reports/missing-metadata` gives rows with `entityType`, `entityId`, `name`, `field` (`title`, `description`, `socialImage`) and `problem` (`MISSING`, `TOO_LONG`), filters `entityType` and `problem`; `…/status` gives `lastCheckedAt`. Only public, indexable items are checked.
  - **Built (2026-12-16):** `/seo/missing-metadata` (`app/(panel)/seo/missing-metadata/page.tsx`, guard `seo.manage`; `features/seo/components/missing-metadata-screen.tsx` with `missing-metadata.columns.tsx`, `features/seo/lib/seo-reports.ts`, `features/seo/api/reports.api.ts` and `reports.queries.ts`). A `DataTable` of the report rows: the item (its name linked to where it is fixed; "(deleted)" without a link once gone), its type, the problem in plain words ("Meta title longer than 60 characters", "No meta description", "Meta description longer than 155 characters", "No image when shared") and the day it was found; filters **Type** (every type with SEO fields; a fixed page has none) and **Problem** (Missing, Too long), in the URL. Links: a game goes to its SEO tab, a category and a collection to their editors, a tag to `/tags?edit={tagId}`, a page to `/pages/{id}` and a blog post to `/blog/posts/{id}` (their editors come with P4-AD-09 and P4-AD-12). The empty state is "Nothing is missing", or "Not checked yet" before the first build. The shared `ReportCheckBar` (also for P4-AD-07) says when the reports were last built, and **Check again** asks for a build (`POST …/reports/check`), reads the status every 2 seconds until `lastCheckedAt` moves on (at most 2 minutes, then it says the check is taking a while), and reads the report again; leaving the screen stops the wait. **Done when:** a fixed item leaves the report at the next build, daily or after Check again (the report is stored, not live). **Tag links (plan change):** `/tags?edit={tagId}` opens the tag's edit dialog; a tag that is not on the current page of the table is read on its own with the new `GET /v1/admin/tags/{tagId}`; a tag that is gone shows an error toast; closing the dialog takes `?edit=` out of the address. Sidebar: SEO › Missing metadata (`routes.missingMetadata()`). New routes: `routes.editTag`, `routes.missingMetadata`, `routes.brokenLinks`, `routes.pages`, `routes.newPage`, `routes.page`, `routes.blogPosts`, `routes.newBlogPost`, `routes.blogPost`. **API change:** `GET /v1/admin/tags/{tagId}` (`tags.manage`).
  - **Tests (passed):** `missing-metadata-screen.test.tsx` (10: the rows with type, problem words, date and last-checked line; the editor links and no link for a deleted item; the two filters in the URL and the API call, without "Fixed page"; the four states: loading, error with retry, data, and the empty states "Nothing is missing" and "Not checked yet"; Check again asks once, waits while the status is unchanged and reads the report again when it moves on; the time limit; a refused check), `seo-reports.test.ts` (4: the problem words and every editor link), `tags-screen.test.tsx` (3 new: `?edit=` opens a tag on the page and closing takes it out of the address; a tag on another page is read on its own; a missing tag shows an error toast and no dialog), `app/(panel)/seo/missing-metadata/page.test.tsx` (2: the guard), `lib/navigation.test.ts`, `lib/routes.test.ts`. API integration: `tags.routes.integration.test.ts` (10, with reading one tag, 404 for a missing one and the permission). Vitest for `features/seo`, `features/tags`, `lib` and `app/(panel)/seo`: 50 files passed. Typecheck and lint clean for admin and API.

- [x] **P4-AD-07 — Broken internal links report**
  - **Do:** Build `/seo/broken-links`: source item, broken target, reason (not found, unpublished), last
    checked, link to edit the source. "Check again" action.
  - **Where:** `features/seo/` (reports), `app/(panel)/seo/broken-links/`
  - **Depends on:** backend link-check job and endpoint.
  - **Done when:** a link to a hidden game appears in the report and disappears after it is fixed.
  - **Tests:** component — four states; "Check again" shows progress and refreshes.
  - **Note (P4-BE-05 built, 2026-12-16):** `GET /v1/admin/seo/reports/broken-links` rows carry `linkPath`, `problem` (`NOT_FOUND`, `UNPUBLISHED`) as the reason, `field` (the HTML field, or `faq:{faqId}` for an FAQ answer, whose row names the game, the category, or `STATIC_ROUTE` with the FAQ group's id) and `checkedAt`. "Check again" is `POST /v1/admin/seo/reports/check` (`202`); show progress until `…/status` gives a newer `lastCheckedAt`.
  - **Built (2026-12-16):** `/seo/broken-links` (`app/(panel)/seo/broken-links/page.tsx`, guard `seo.manage`; `features/seo/components/broken-links-screen.tsx`, columns in `reports.columns.tsx`, words and links in `lib/seo-reports.ts`). A `DataTable` of the report rows: **Found in** (the item's name, linked to where the text with the link is edited, with its type and the text: "Game · How to play", "FAQ group · An FAQ answer"; "(deleted)" without a link once gone), **Broken link** (the path), **Reason** ("Page not found" for `NOT_FOUND`, "Page not public" for `UNPUBLISHED`) and **Found** (the day of the check); filters by where the link is (a site or developer FAQ answer is an "FAQ group") and by reason, in the URL. Source links: a game's long description goes to its Basic tab, its other texts and its FAQ answers to the Content tab (where P4-AD-15 puts game FAQs), a category and a collection to their editors, a page and a post to theirs (P4-AD-09, P4-AD-12), a site FAQ to `/faqs` (P4-AD-14). Empty: "No broken links", or "Not checked yet" before the first build. **Check again** is the shared `ReportCheckBar` of P4-AD-06: progress ("Checking…", disabled, a status message) until the status gives a newer `lastCheckedAt`, then the report is read again. **Done when:** a link to a hidden game is listed as "Page not public" and leaves the report at the next build after it is fixed (shown with Check again in the component test; the build itself is the API's, tested in P4-BE-05). Sidebar: SEO › Broken links (`routes.brokenLinks()`); new `routes.faqs()`. No API change.
  - **Tests (passed):** `broken-links-screen.test.tsx` (7: each row's source, text, path, reason and date; the source links for a game's Content and Basic tabs, a site FAQ and a page; the two filters in the URL and the API call; loading then empty; "Not checked yet"; the error state with retry; Check again shows progress, then the fixed link to a hidden game is gone and the toast says the check finished), `seo-reports.test.ts` (6, 2 new: the reasons and text names; every source link), `app/(panel)/seo/broken-links/page.test.tsx` (2: the guard), `lib/navigation.test.ts`, `lib/routes.test.ts`, and `missing-metadata-screen.test.tsx` still passing with the shared columns. Vitest for `features/seo`, `lib` and `app/(panel)/seo`: 50 files passed. Typecheck and lint clean for the admin.

### CMS pages

- [x] **P4-AD-08 — Pages list**
  - **Do:** Build `/pages` table: title, slug, status, in header/footer, updated, updated by. Filter by status.
  - **Where:** `features/pages/`, `app/(panel)/pages/`
  - **Depends on:** Phase 1 `DataTable`; backend pages endpoints.
  - **Done when:** list works with server paging and filters.
  - **Tests:** component — four states, status badges use the content status mapping.
  - **Built (2026-12-16):** `/pages` (`app/(panel)/pages/page.tsx`, guard `pages.manage`; `features/pages/` with `api/pages.api.ts`, `api/pages.queries.ts` (`pageKeys`), `components/pages-screen.tsx`, `pages.columns.tsx` and `legal-review-marker.tsx`). A `DataTable` paged, searched (title or slug) and sorted on the server: **Title** (links to `/pages/{id}`, with `/{slug}` under it; sorts by title), **Status** (`StatusBadge kind="content"`, the publish time of a scheduled page, "Needs legal review" for a starter text not yet checked, "Not in search" when the index switch is off), **In menus** ("Header", "Footer", "Header and footer" or "None"), **Updated** (sorts, newest first by default as the API does) and **Updated by** (the author of the latest revision, "—" once that admin is gone). Filter **Status** with the four content statuses. Row menu: Edit, and Delete… after a confirm that says the address will show "Page not found" and the revisions and menu links go too; focus then goes to the heading. A **New page** link in the header and the empty state goes to `/pages/new` (the editor is P4-AD-09). Sidebar: Website › Pages (`routes.pages()`). New test samples `test/page-samples.ts`. No API change.
  - **Tests (passed):** `pages-screen.test.tsx` (8: loading, then each row's address, menus, date, author, link, legal-review and not-in-search marks and the scheduled time; the four status labels from the content status mapping; the error state with the request id; the empty state with its links; the status filter in the URL and the API call; no results for a search; delete after asking, with the toast; `menusText`), `app/(panel)/pages/page.test.tsx` (2: the guard), `lib/navigation.test.ts`. Admin vitest for `features/pages`, `app/(panel)/pages` and `lib`: 41 files passed. Typecheck and lint clean for the admin.

- [x] **P4-AD-09 — Page editor**
  - **Do:** Form: title, slug, rich text with headings, images, links and tables, SEO card, header and footer
    visibility. Actions: Save draft, Preview (opens the public site's draft preview with a short-lived
    token), Publish, Unpublish, Schedule. Starter templates for the policy pages carry a visible notice
    "Template — needs legal review before publishing".
  - **Where:** `features/pages/components/page-form.tsx`, `app/(panel)/pages/[pageId]/`
  - **Depends on:** P4-AD-01, Phase 2 rich-text editor (enable the table tool); backend preview token for content.
  - **Done when:** a page can go draft → preview → publish → unpublish, and be scheduled.
  - **Tests:** component — status actions offered per status; schedule must be in the future; slug-change
    warning on a published page.
  - **Plan change (P4-PL-01, 2026-12-16):** "enable the table tool" means passing `tables` to `RichTextField`. `ScheduleDialog` is game-specific (`features/games/components/schedule-dialog.tsx`, `gameTitle`): move it to `components/` with a neutral title prop before pages and posts use it. Publishing a page still marked for legal review asks for confirmation and sends `confirmLegalReviewPending` (P4-BE-12 note).
  - **Built (2026-12-16):** `/pages/new` and `/pages/[pageId]` (`app/(panel)/pages/new/page.tsx` with `pages.manage`, `app/(panel)/pages/[pageId]/page.tsx` with `pages.manage` or `seo.manage`; `features/pages/components/page-editor-screen.tsx`, `page-form.tsx`, `page-status-card.tsx`, `lib/page-form.ts`; `pages.api.ts` and `pages.queries.ts` grow get, create, update, publish, schedule, unpublish and preview token). **Form:** title, slug (follows the title until edited, `/` before it; the reserved slugs are refused in the form with the API's own rule, `PageSlugSchema`; a slug in use shows on the field), content (`RichTextField` with `tables`: headings, images, links and tables), and **Menus** (may be listed in the header, in the footer). The save button says **Save draft** (**Save** on a published page, which changes the live page) and keeps a revision; the editor document (`contentJson`) is not sent, as the editor works in HTML. On a published page the slug warning says the old address redirects. **Publishing card:** the status in a sentence, **Preview**, and the actions the status allows (`offeredPageActions`: draft and unpublished → Publish, Schedule…; scheduled → Publish now, Change time…, Unpublish; published → Unpublish), each asked first; they act on the saved version, so they wait while the form has unsaved changes. A refusal because someone else saved loads the latest version and says so in the dialog. **Preview** asks for a 15-minute token and opens `{website}/preview/pages/{pageId}?token=` in a tab opened at the click (`lib/open-tab.ts`, so it is not blocked as a pop-up). **Legal review:** a starter text (`needsLegalReview`) shows the notice "Template — needs legal review before publishing"; Publish and Schedule warn first ("Publish anyway") and send `confirmLegalReviewPending: true`; ticking "A lawyer has checked this text" and saving sends `needsLegalReview: false`. The SEO card (target `page`) sits under the form; View on site shows on a published page; Delete in the header. **SEO Manager:** the editor opens read only with only the SEO card to change (decision 0025 point 3). **Plan change done:** `ScheduleDialog` moved to `components/feedback/schedule-dialog.tsx` with `itemTitle`, an optional `description` and a `notice` slot; the game Publication tab uses it unchanged. **Shared changes:** `publicPaths.previewPage(pageId)` and `publicPaths.previewBlogPost(postId)` in `@zappyo/validation` name the website's preview addresses (under the reserved `/preview/`, never indexed); the website builds those routes (P4-FE-08, P4-FE-09 notes, kyp/frontend/routing-and-rendering.md). **API change:** `GET /v1/admin/pages/{pageId}` answers `pages.manage` or `seo.manage`, as the collection does.
  - **Tests (passed):** `page-editor-screen.test.tsx` (18: a new page as a draft with the slug from the title, the footer tick, then the editor; a reserved slug refused in the form and a taken one on the field; a draft saved against the version shown; the slug-change warning and View on site only on a published page; read only for an SEO Manager with no status actions or Delete, the SEO card read for `page`; a missing page; **the status actions offered per status** with their sentences; publish after asking; the legal-review warning and `confirmLegalReviewPending: true`; clearing the legal mark; **schedule only in the future**, then the scheduled actions; unpublish after asking; the actions wait while the form has unsaved changes; a stale action loads the latest version; Preview opens the website's preview address with the token, closes the tab on a refusal, and asks to allow pop-ups when blocked), `app/(panel)/pages/page.test.tsx` (3: the guards, the SEO Manager rule, the screens), `lib/open-tab.test.ts` (1), `game-publication-tab.test.tsx` (unchanged, with the moved `ScheduleDialog`), `public-paths.test.ts` in validation (21). API integration: `pages.integration.test.ts` (23, with an SEO Manager reading one page and refused the list, an edit, a preview token and a delete). Typecheck and lint clean for admin, API and validation. Not run: a browser test of the website's preview (the route is P4-FE-08's).

- [x] **P4-AD-10 — Revisions**
  - **Do:** Build the reusable revision history: list of revisions (who, when), view one, compare with the
    current version, restore with confirm. Used by pages and blog posts.
  - **Where:** `components/revisions/`, `app/(panel)/pages/[pageId]/revisions/`
  - **Depends on:** P4-AD-09; backend revisions endpoints.
  - **Done when:** restoring a revision creates a new revision and updates the editor.
  - **Tests:** component — compare view marks added and removed text; restore asks first; a restore after
    someone else saved hits the stale-update dialog.
  - **Built (2026-12-16):** the reusable history in `components/revisions/`: `RevisionHistory` (a `DataTable` of the revisions, newest first and paged: **Revision n** with "Current" on the latest, the title, when it was saved and by whom; the chosen revision in a panel that **compares it with the current version** or **reads it** in `RichTextViewer`; **Restore…** asked first, not offered for the current revision), `RevisionCompare` (the title change, then the text word by word: added text underlined on green, removed text struck through on red, both also named for screen readers, with a legend) and `text-diff.ts` (`htmlToText`, one line per block, read by `DOMParser`, which runs no script and loads no image; `diffWords`, Myers' diff over words and spaces after the shared start and end, the whole text shown as replaced beyond 40,000 differing words). No new dependency. For pages: `/pages/[pageId]/revisions` (`app/(panel)/pages/[pageId]/revisions/page.tsx`, `pages.manage`; `features/pages/components/page-revisions-screen.tsx`) with **Back to the editor**, and a **Revisions** link in the page editor's header. `pages.api.ts` and `pages.queries.ts` add the revision list, one revision (cached for good: a revision never changes) and restore; every page change now also reads the history again. **Done when:** a restore saves the revision as a new one (the toast says "Revision 2 restored as revision 4"), the page's cache takes the restored page, so the editor opens on it, and the history is read again. A restore refused with `STALE_UPDATE` opens the stale-update dialog, whose **Load the latest version** reads the page and the history again. Blog posts use the same blocks in P4-AD-12.
  - **Tests (passed):** `page-revisions-screen.test.tsx` (7: the list with the current mark, title, time and author, the editor link and the API call; **the compare view marks removed text** with `del` and the title change with `del` and `ins`; reading a revision; no restore for the current one; **restore asks first**, sends the shown `updatedAt`, then shows the new revision number, the toast and a fresh history; **a restore after someone else saved opens the stale-update dialog** and loads the latest version; a missing page), `text-diff.test.ts` (5: added, removed and replaced words; empty and equal texts; changes in the middle; both texts kept whole; the text of rich text one line per block), `page-editor-screen.test.tsx` (the Revisions link, not for an SEO Manager), `app/(panel)/pages/page.test.tsx` (the revisions route's guard and screen), `lib/routes.test.ts`. Admin vitest for `features/pages`, `components/revisions`, `app/(panel)/pages` and `lib`: 45 files passed. Typecheck and lint clean for the admin.

### Blog

- [x] **P4-AD-11 — Blog posts list**
  - **Do:** Build `/blog/posts` table: title, author, category, status, published date. Filters: status,
    category, author.
  - **Where:** `features/blog/`, `app/(panel)/blog/posts/`
  - **Depends on:** Phase 1 `DataTable`; backend blog endpoints.
  - **Done when:** list works with server paging and filters.
  - **Tests:** component — four states, gated by `blog.manage`.
  - **Built (2026-12-16):** `/blog/posts` (`app/(panel)/blog/posts/page.tsx`, `blog.manage`; `features/blog/components/blog-posts-screen.tsx` and `blog-posts.columns.tsx`): a `DataTable` of the posts with the title linking to the editor and the address `/blog/{slug}` under it, the author, the category, the status (with the scheduled time and the "Not in search" marker for a post kept out of search), the published date and the updated date. Searched by title or slug; filtered by **status**, **category** and **author**, the category and author choices read from `GET /blog/categories` and `GET /blog/authors` (one page of 100; until they load the filters offer no choices and the table still works); sorted by title, published or updated date; paged on the server; **New post** in the header and the empty state; **Delete…** asked first. `features/blog/api/`: `blog-posts.api.ts` and `blog-posts.queries.ts` (list, delete; `blogPostKeys`), `blog-taxonomy.api.ts` and `blog-taxonomy.queries.ts` (the category, tag and author lists for choices; `blogTaxonomyKeys`). The sidebar's Website group has **Blog posts** for `blog.manage`. Test samples in `test/blog-samples.ts`. No API or validation change.
  - **Tests (passed):** `blog-posts-screen.test.tsx` (7: **loading, then the rows** with address, author, category, the four statuses, scheduled time, "Not in search", dates and the editor link; **the error state** with the request id; **the empty state** linking to the editor; **no match for the filters**; the status filter sent to the server and kept in the address; the category and author filters built from the listed choices and sent to the server; delete asked first, with the toast), `app/(panel)/blog/posts/page.test.tsx` (2: **gated by `blog.manage`** before anything is drawn; draws the table), `lib/navigation.test.ts` (Blog posts for `blog.manage`). 14 passed. Typecheck and lint clean for the admin.

- [x] **P4-AD-12 — Blog post editor**
  - **Do:** Form: title, slug, excerpt, rich text, featured image, author, categories, tags, related
    articles (picker), SEO card. Internal link picker in the editor toolbar to link games and categories.
    Show calculated reading time and the generated table of contents (read-only). Draft, Preview, Publish,
    Schedule. Revisions through P4-AD-10.
  - **Where:** `features/blog/components/post-form.tsx`, `components/pickers/internal-link-picker.tsx`
  - **Depends on:** P4-AD-01, P4-AD-10, P4-AD-13
  - **Done when:** a published post appears on the public blog with its links working (spec scenario 18).
  - **Tests:** component — internal link picker inserts a link to a published game; a post needs an author
    and a featured image to publish.
  - **Plan change (P4-PL-01, 2026-12-16):** the link dialog takes typed addresses only (`components/rich-text/link-dialog.tsx`); the internal link picker adds a "Game or category" choice that reuses `GamePickerDialog` and `searchGames({ includeDrafts: false })`, and `readCategoryTree` (`components/pickers/catalogue.ts`), all readable with `games.view`.
  - **Built (2026-12-16):** `/blog/posts/new`, `/blog/posts/[postId]` and `/blog/posts/[postId]/revisions` (`app/(panel)/blog/posts/…`, all `blog.manage`). `features/blog/components/post-form.tsx` (`PostForm`): **Post** (title, slug under `/blog/` following the title until edited, excerpt, content with tables and internal links) and **Details** (featured image, author, category, tags as tick boxes, related posts); the author, category and tag choices are read from the blog's lists (one page of 100, P4-AD-11's `blog-taxonomy` calls, so P4-AD-13 is not needed first), keeping the post's own choice while they load (`choicesWith`). `related-posts-field.tsx`: **Add related posts…** searches the other posts by title (never the post itself), then drag to order and Remove, six at most. `post-status-card.tsx`: Preview, Publish, Schedule…, Unpublish as the status allows, each asked first, waiting while the form has unsaved changes; **Publish and Schedule wait until the saved post has an author and a featured image** (`missingForPublish` in `lib/post-form.ts`; the message names what is missing and is the buttons' description). `post-facts-card.tsx`: the reading time and the table of contents, read only. `post-editor-screen.tsx` (header: View on site, Revisions, Delete; the SEO card for `blog-post`) and `post-revisions-screen.tsx` (P4-AD-10's `RevisionHistory`). The **internal link picker** (`components/pickers/internal-link-picker.tsx`, plan change P4-PL-01): in the rich-text link dialog where the field has `internalLinks`, **Choose a game…** opens `GamePickerDialog` with published games only (new `publishedOnly` and `pickLabel` props; `searchGames` with `includeDrafts: false`) and a select lists the visible categories (`readCategoryTree`); the choice fills the address with `publicPaths.game` or `publicPaths.category`, and with nothing selected the editor inserts the name as the link's text. Without `games.view` the picker is not offered and nothing is read. Shared now: `components/feedback/preview-button.tsx` (from the page editor) and `lib/content-actions.ts` (the status actions of pages and posts, from `features/pages/lib/page-form.ts`). `blog-posts.api.ts` and `blog-posts.queries.ts` add one post, create, update, publish, schedule, unpublish, the preview token, the revisions, one revision and restore. No API or validation change. **Done when** (spec scenario 18, a published post on the public blog with working links) is for the end-to-end suite (P4-AD-17) and the website's blog pages; not run here.
  - **Tests (passed):** `post-editor-screen.test.tsx` (10: a new post created with every field and opened in the editor; a slug the blog uses itself refused and a taken slug shown on the field; the post loaded with its reading time and table of contents and saved against the version shown; related posts chosen from the others in order, one removed; a missing post; **a post needs an author and a featured image to publish**: Publish and Schedule disabled with the message as their description; only the missing one named; publish after asking once both are there, then View on site; a stale publish loads the latest version; the preview opens `/preview/blog/posts/{id}?token=` in a new tab), `internal-link-picker.test.tsx` (3: **the picker inserts a link to a published game**, named after it, with drafts never offered; a visible category linked on the selected text, hidden ones not listed; not offered without `games.view`), `post-revisions-screen.test.tsx` (3), `app/(panel)/blog/posts/page.test.tsx` (2: the four routes gated by `blog.manage`; each draws its screen), `lib/content-actions.test.ts` (2), `lib/routes.test.ts`; the page editor, rich-text and picker tests again. Admin vitest for `features/blog`, `features/pages`, `features/homepage`, `features/collections`, `components`, `lib` and `app/(panel)`: 174 files, 1,335 tests passed. Typecheck and lint clean for the admin.

- [ ] **P4-AD-13 — Blog categories, tags and authors**
  - **Do:** Three small tables with dialog editors. Authors: name, slug, bio, photo. Delete is blocked while
    in use, with the count shown.
  - **Where:** `features/blog/` (taxonomy, authors), `app/(panel)/blog/categories|tags|authors/`
  - **Depends on:** Phase 1 building blocks.
  - **Done when:** all three can be managed and chosen in the post editor.
  - **Tests:** component — duplicate name errors; blocked delete message.

### FAQs

- [ ] **P4-AD-14 — FAQ editor building block and global FAQs**
  - **Do:** Build `FaqEditor` (ordered questions with rich-text answers, show/hide, reorder). Build `/faqs`:
    FAQ groups (global, developer, custom groups) each using the editor.
  - **Where:** `components/faq-editor/`, `features/faqs/`, `app/(panel)/faqs/`
  - **Depends on:** Phase 2 sortable and rich-text blocks; backend FAQ endpoints.
  - **Done when:** questions can be added, edited, reordered and hidden per group.
  - **Tests:** component — empty question or answer is rejected; reorder saves; hidden items are marked.
  - **Plan change (P4-PL-01, 2026-12-16):** build the editor like `ControlsEditor` (a `SortableList` inside a form, `features/games/components/controls-editor.tsx`). `/faqs` lists the groups of every scope with a scope filter, and a game or category group is added there by picking the game or category (decision 0025 point 3).

- [ ] **P4-AD-15 — Game and category FAQs**
  - **Do:** Add `FaqEditor` to the game Content tab and to the category form.
  - **Where:** `features/games/`, `features/categories/`
  - **Depends on:** P4-AD-14
  - **Done when:** a game FAQ appears on the public game page.
  - **Tests:** component — gated by the host form's permission.
  - **Plan change (P3-PL-05 review, 2026-12-16):** the game editor's Content tab (P2-AD-15) and the category form (P2-AD-06) are where the FAQ building block goes.
  - **Plan change (P4-PL-01, 2026-12-16):** the FAQ card on the game Content tab and on the category form saves with `faqs.manage` or the host's edit permission, so it stays editable for a Content Manager when the rest of the tab is read-only; the category form needs `categories.manage` to open, so Content Managers edit category FAQs in `/faqs` (P4-AD-14 note). The test checks both rules.
  - **Note from P4-BE-10 (2026-12-16):** load a game's or category's groups with `GET /v1/admin/faq-groups?gameId=` / `?categoryId=`: without `faqs.manage` the list must name one owner the admin may edit, else `403`. The question routes answer with the whole group (its `updatedAt` and every question's change on a reorder), so keep the returned group as the form's state. An answer that is empty once sanitised is `400`; at most 100 questions a group (`422 FAQ_GROUP_FULL`).

### Navigation

- [ ] **P4-AD-16 — Navigation menus**
  - **Do:** Build `/navigation` with tabs for Header, Sidebar and Footer. Footer has sections. Items: internal
    link (pick a page, category, collection or fixed route), external link (https only), social link. Drag to
    reorder, show/hide, rename. Warn when an item points to something unpublished.
  - **Where:** `features/navigation/`, `app/(panel)/navigation/`
  - **Depends on:** Phase 2 sortable tree; backend navigation endpoints.
  - **Done when:** the public header, sidebar and footer follow the menus.
  - **Tests:** component — external link must be https; unpublished-target warning; reorder saves.
  - **Plan change (P4-PL-01, 2026-12-16):** "fixed route" choices come from `publicPaths` in `@zappyo/validation` (decision 0025 point 4); the admin's `publicSite` today knows only games, categories and collections. Collection targets read `readPublishedCollections`, which needs `collections.manage`: the navigation picker gets its own small list route allowed for `navigation.manage`. Contact us and Submit a game are not offered until Phase 6.
  - **Note (P4-BE-11 built, 2026-12-16):** the menu list answers every item with `href` (`null` while its target is not public: the unpublished warning) and `targetName`; items are saved by `PUT …/items` with the whole ordered list and the menu's `updatedAt`. Icons are `NAVIGATION_ICON_NAMES`. The picker's list route for `navigation.manage` was not built in P4-BE-11: build it with this step, with its integration test.

### End-to-end

- [ ] **P4-AD-17 — Phase 4 end-to-end suite**
  - **Do:** Spec scenarios 18 (publish a blog post) and 20 (sitemap and metadata update after publish,
    unpublish and slug change). Also: edit and publish a CMS page and restore a revision; add a footer link
    and see it on the public site; create a redirect and follow it. Extend the role matrix (Content Manager,
    SEO Manager). Accessibility scan of new screens.
  - **Where:** `tests/e2e/admin/`
  - **Depends on:** all steps above; frontend Phase 4 pages.
  - **Done when:** the suite passes in CI.
  - **Tests:** this step is the tests.
  - **Plan change (P4-PL-01, 2026-12-16):** admin-only browser tests live in `apps/admin/tests/` (the role matrix in `role-matrix.spec.ts`, axe in `accessibility.spec.ts`); admin-to-site journeys in `tests/e2e/scenarios/` and `tests/e2e/public-site/` (kyp/adminpanel/testing.md), as recorded for P3-AD-09. The Content Manager and SEO Manager roles exist with their Phase 4 permissions; the matrix gains rows for the new screens.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Title template preview, length rules, redirect path rules | Vitest |
| Integration | Content status changes, revisions, redirects and menus against the real API (through the end-to-end environment) | Playwright |
| End-to-end | Scenarios 18 and 20; CMS page with revision restore; navigation; redirects; role matrix | Playwright |
| Manual checks | Long page with tables and images in the editor; both themes; keyboard use of the editor toolbar | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] kyp docs updated: [../screens.md](../screens.md), [../roles-and-permissions.md](../roles-and-permissions.md),
      [../security.md](../security.md) (the rich-text allow-list: one list for every content type, AD-0010, with tables switched on per field).

## Docs to update when this plan is finished

- [../security.md](../security.md) — the exact list of rich-text elements allowed per content type.
- [../folder-structure.md](../folder-structure.md) — check the planned `revisions/` and `faq-editor/` entries (already listed) against what is built.
- [../README.md](../README.md), [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-12 | Note added to P4-AD-04 (P2-AD-12): change the published-slug warning once slug changes make redirects. |
| 2026-12-12 | Note added to P4-AD-02 (P2-AD-13): a game's social image is a media role, set today only by the Media tab's save, which needs `games.edit`. |
| 2026-12-16 | Notes from the Phase 3 review (P3-PL-05) on P4-AD-02 and 15: the collections form and where the FAQ editors go. |
| 2026-12-16 | **Reviewed at phase start (P4-PL-01).** A sidebar and routes section; notes on 12 steps: the SEO tab and per-tab rights, the index switches that exist, read-only editors for SEO Managers (decision 0025), `/seo/settings` beside the settings screens, the shared schedule dialog, FAQ permissions, the internal link picker, and where the tests live. |
| 2026-12-16 | P4-AD-01 built: the SEO fields card and search preview; the API adds `defaults` to an item's SEO fields. |
| 2026-12-16 | P4-AD-02 built: the SEO tab and per-tab rights, the SEO card on categories, tags and collections, the noindex marker; the collection editor opens read only for SEO Managers. |
| 2026-12-16 | P4-AD-03 done: the SEO settings screen at `/seo/settings` (title templates with examples and a search preview, defaults, canonical address, verification codes, trusted link hosts, the category and tag indexing minimums). The admin SEO settings route now speaks media ids (decision 0026). |
| 2026-12-16 | P4-AD-04 done: the redirects screen at `/seo/redirects` with its add and edit dialog, the loop, live-page and chain warnings; the slug warning now says the old address redirects, on categories, tags and collections too. |
| 2026-12-16 | P4-AD-05 done: robots and sitemap at `/seo/robots` (robots rules with line checks, a live preview and a typed confirm for blocking the site; the indexing rules; the sitemap status from the new admin sitemap route). No rebuild action: the sitemap is built from live data. |
| 2026-12-16 | P4-AD-06 built: the missing metadata report with the shared Check again bar, and `/tags?edit={tagId}` with `GET /v1/admin/tags/{tagId}`. |
| 2026-12-16 | P4-AD-07 built: the broken links report, linked to where each link is edited, with the shared Check again bar. |
| 2026-12-16 | P4-AD-08 built: the pages table with status, menus, legal-review and search marks, filter, search and delete. |
| 2026-12-16 | P4-AD-09 built: the page editor with Save draft, Preview, Publish, Schedule and Unpublish, the legal-review warning, and the SEO card; `ScheduleDialog` moved to `components/feedback/`; `publicPaths.previewPage` and `previewBlogPost`; `GET /v1/admin/pages/{pageId}` also for `seo.manage`. |
| 2026-12-16 | P4-AD-10 built: the reusable revision history (compare word by word, read, restore with the stale-update dialog) and the page revisions screen. |
| 2026-12-16 | P4-AD-11 built: the blog posts table with status, category and author filters. |
| 2026-12-16 | P4-AD-12 built: the blog post editor with the internal link picker, publish rules, preview and revisions. |
