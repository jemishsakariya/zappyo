# Admin Panel — Screens

Every admin screen, grouped the way the sidebar groups them. Add a row here **before** building a screen.

- **Route** is the path inside the admin site.
- **Permission** is what the page needs to open. Extra permissions for single buttons are noted in the purpose
  column. Names come from [../backend/auth-and-permissions.md](../backend/auth-and-permissions.md).
- **Phase** is the phase that builds the screen. Plans are in [plans/](./plans/README.md).
- Endpoints behind each screen are listed in [../backend/api-design.md](../backend/api-design.md).

> **Status:** target list, being built. Built so far: `/` (welcome page, P1-AD-20), `/system/admin-users` (P1-AD-17), `/system/roles` (P1-AD-18), `/login` (P1-AD-05), `/login/two-factor` (P1-AD-06), `/account` (P1-AD-19, P1-AD-22) and `/account/two-factor` (P1-AD-22), `/forgot-password` and `/reset-password` (P1-AD-10), `/no-access` (P1-AD-11). Phase 2: `/games`, `/games/new`, `/games/trash`, `/games/[gameId]` with its tabs (Basic, Media, Game configuration, Content, Publication, Builds), the build page and its preview, `/categories`, `/categories/new`, `/categories/[id]`, `/tags`, `/media`, `/system/settings` (opens `games`) and `/system/settings/games`. Phase 3: `/homepage`, `/collections`, `/collections/new`, `/collections/[id]`, `/system/settings/players`.

## Signed-out screens

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/login` | Email and password sign-in. Shows a clear message after too many failed tries. | None | `LoginForm` | 1 |
| `/login/two-factor` | Enter the 6-digit code, or a recovery code. | Password step passed | `TwoFactorChallengeForm` | 1 |
| `/forgot-password` | Ask for a reset email. Always answers the same way, so it does not reveal who has an account. | None | `ForgotPasswordForm` | 1 |
| `/reset-password` | Set a new password from the emailed link. | Valid reset token | `ResetPasswordForm` | 1 |

## Account and access

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/account` | Own name, password change (signs out the other sessions), two-factor (on or off, recovery codes left, make new recovery codes, turn on, set up on a new phone, turn off with the password), the browsers where the admin is signed in with Sign out per session and "Sign out other sessions". | Signed in | `AccountNameForm`, `ChangePasswordForm`, `TwoFactorSettings`, `MySessionsList` | 1 |
| `/account/two-factor` | Turn two-factor on, or move it to a new phone (decision 0019): QR code, confirm with a code, show recovery codes once, then back to My account. | Signed in | `TwoFactorSetupWizard` | 1 |
| `/no-access` | Shown when the user opens a route they have no permission for. | Signed in | `NoAccessState` | 1 |

## Dashboard

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/` | Phase 1 (built, P1-AD-20): welcome page with the admin's roles and a shortcut card for each section they may open; it opens for every signed-in admin, as it is where sign-in lands. Built (P2-AD-23): with `dashboard.view`, a **Games and builds** section under the greeting: **Games by status** (every status with its number, the total outside the bin, each line linked to `/games?status=…`), **Builds** (in progress and failed) and **Latest builds** (the five newest, each linked to its build page; hidden without `games.view`); loading shapes, a failure with Try again, and "No games yet" (with New game for `games.create`) when there is nothing to count. Phase 7: full dashboard — totals (games by status, pending submissions, categories, launches, active users), popular games, recent activity, processing jobs, failed uploads, storage usage, ad performance and revenue where provider data exists. Date-range filter and charts. | Signed in (Phase 1); `dashboard.view` for the numbers | `WelcomeScreen`, `DashboardNumbers`, `StatCard`, `DateRangePicker`, `LineChartCard`, `RecentActivityList`, `JobsSummary` | 1, 7 |

## Catalogue — Games

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/games` | Searchable, filterable, paginated games table: icon, title, type, categories, developer, active build version, processing status, publication status, plays, created, updated, quick actions. Bulk actions: publish, hide, archive, delete, set category (each needs its own permission; a result per game). Manual order: sorted by manual order, drag rows (or Move up / Move down) and the ranked list is saved (`games.edit`). Built (P2-AD-09): the category column shows the primary category; the filters are status, type, category (by path, from the category tree) and newest build; a refused game in a bulk action is listed with its reason in a results dialog; Change the order shows the first 100 games by their place in a `SortableList`, each move saved at once. Built (P2-AD-25): **Set category** (`games.edit`) in the bulk bar opens a dialog with the categories by their path and the line "The category becomes each game's primary category and is added to its categories."; Set category stays off until one is chosen; all done is a toast ("2 games put in Action / Shooter"), a refused game is listed with its reason in the results dialog, and Cancel keeps the games chosen. Built (P2-AD-22): the row menu has Open, **Duplicate** (`games.create`; opens the new draft) and **Move to bin** (`games.delete`, asked first; the toast offers **Undo**), and the header has a **Bin** link for `games.delete`. Built (P3-AD-06): a **Featured** filter (featured or not, on the server), a Featured mark under the status, and **Feature** / **Unfeature** in the row menu (`games.edit`); a game that is not published says why it cannot be featured. | `games.view` | `DataTable`, `BulkResultsDialog`, `SetCategoryDialog`, `GameOrderEditor` | 2, 3 |
| `/games/trash` | Soft-deleted games. Restore or delete forever. Built (P2-AD-22): the page is called **Bin** (the panel's word), reached from a Bin link on `/games`; the table lists the games in the bin (icon, title, status, category, when it was moved to the bin) with Open, Restore and Delete forever in the row menu; Delete forever asks for the game's title to be typed, and the API's refusal (a build still uploading or processing, or `503`) stays in the dialog. An empty bin says "The bin is empty". | `games.delete` | `GamesBinScreen`, `DataTable` | 2 |
| `/games/new` | Short create form: title, slug, integration method. Creates a draft and opens the editor. Built (P2-AD-10): the slug follows the title until edited; the four methods are radio choices, each with a line of help (ZIP upload chosen first); a taken slug shows on the slug field with a free one to try; the editor opens on Builds, or Game configuration for an external URL. Reached from New game on `/games` (header and empty state). | `games.create` | `NewGameScreen`, `RadioField` | 2 |
| `/games/[gameId]` | The game editor: the header (title, `/games/<slug>`, status badge, Disabled, **View on site** while published) and the tab bar around the open tab; each tab is its own route and its own form. Built (P2-AD-11): `GameEditorShell` in `app/(panel)/games/[gameId]/layout.tsx`; `/games/<id>` opens the first tab shown. Only tabs built so far are shown (now Basic, Media, Game configuration, Content, Publication, then Builds with the build upload, the newest build's status panel and the version history). A page inside a tab (a build's page) keeps its tab marked (`aria-current="true"`) and adds its own crumb after the tab's, which links back to the tab; a tab that misses what publishing needs (`GET …/publish-check`) has a warning dot, named for screen readers. A tab's unsaved changes are asked about before a tab switch (its `AppForm`). Read only, with a line saying why, without `games.edit` or for a game in the bin; for a game in the bin the line has a **Restore** button with `games.delete` (P2-AD-22). Breadcrumbs `Games / <title> / <tab>`; a game that does not exist shows "This game does not exist". The link is `ViewOnSiteLink` with `publicSite.game` (P3-AD-08); a published game's saves on Basic, Media, Game configuration and Content end "The website updates within a few seconds." | `games.view` | `GameEditorShell`, `useGameEditor` | 2 |
| `/games/[gameId]/basic` | **Basic** tab: title, slug, short and long description, developer name and website, publisher, release date, language, categories with one primary, tags, age classification, licensing information and confirmation. Built (P2-AD-12): the first tab; a published game warns before its slug changes; read only without `games.edit` or in the bin. | `games.view` (save: `games.edit`) | `GameEditorShell`, `GameBasicForm`, `CategoryPicker`, `TagInput` | 2 |
| `/games/[gameId]/media` | **Media** tab: icon, thumbnail, featured image, banner, screenshots (up to 20: add, remove, reorder), preview GIF (video later). Each image says its shape and smallest size and warns about a smaller one (game-management-flow.md, "Game images"). One Save sends every image with the game's version; the social image (SEO tab) is kept as it is. Read only without `games.edit` or in the bin. Built in P2-AD-13. | `games.view` (save: `games.edit`) | `GameMediaForm`, `MediaFormField`, `MediaListFormField` (`SortableList`) | 2 |
| `/games/[gameId]/configuration` | **Game configuration** tab: detected game type with manual override, integration method, external game URL with validation, entry-point file, aspect ratio, supported devices, orientation, fullscreen, required browser permissions, runtime configuration, SDK capabilities, loading timeout. Built (P2-AD-14): `GameConfigurationTab` with three forms that save on their own — **Game setup** (how the game is added, locked for a published or scheduled game; supported devices; for an uploaded game the active version with its entry point, read only, and the engine with "The engine found in the version" first), **Game address** for an external game (**Check URL** with a line per check, **Check again** after an unreachable check, a published game's refused address on the field) and **Player settings** (screen, loading, permissions, network hosts and start parameters one per line; the defaults until saved once). The setup and address share the game's version; the player settings have their own. Read only without `games.edit` or in the bin. | `games.view` (save: `games.edit`) | `GameConfigurationTab`, `ExternalUrlCheck` | 2 |
| `/games/[gameId]/content` | **Content** tab: how to play, controls list (rows of a key and what it does, reordered, empty rows not saved), features, tips and tricks, more about the game (rich text with tables). Built in Phase 2 (P2-AD-15). Game-specific FAQs are added in Phase 4. | `games.view` (save: `games.edit`) | `RichTextField`, `ControlsEditor`, `FaqEditor` | 2 (built), 4 |
| `/games/[gameId]/seo` | **SEO** tab: meta title and description, canonical URL, Open Graph title, description and image, index/noindex, structured-data settings, search preview. | `games.view` (save: `seo.manage` or `games.edit`) | `SeoFieldsCard`, `SearchPreview` | 4 |
| `/games/[gameId]/publication` | **Publication** tab: publish checklist, status changes (draft, in review, schedule, publish, hide, archive), featured toggle, homepage placement, duplicate game, delete. (Manual sort order is set on the games list.) Built (P2-AD-21): the checklist's seven required lines, each missing one linked to its tab, and the recommended hints (how to play, controls, a screenshot; the meta title and description join with the SEO tab); a status line; only the actions the status allows and the admin may take (Send for review with `games.edit`); Publish and Schedule off, with the reason, until every line is done and the game is enabled; Schedule in the admin's time zone, shown, moving the time of a scheduled game; the emergency Disable and Enable with a reason. A refused publish (`422`) marks the missing lines; a game changed meanwhile (`409`) is read again. Built (P2-AD-22): a last section, **Copy or remove**, has Duplicate (`games.create`) and Move to bin (`games.delete`, asked first, then back to `/games` with Undo in the toast); it is hidden for a game in the bin and for an admin with neither permission. Built (P3-AD-06): **On the website** has the Featured switch (`games.edit`; off for a game that is not published, with the reason; a featured game can always be unfeatured), the hand-picked homepage sections that list the game with a link to `/homepage` (with `homepage.manage`), and a link to the games list for the manual order. | `games.view` (Send for review and Featured: `games.edit`; the other status changes and Disable: `games.publish`; delete: `games.delete`) | `PublishChecklist`, `StatusActions`, `ScheduleDialog`, `CopyAndBinActions` | 2, 3 |
| `/games/[gameId]/builds` | **Builds** tab: upload a new ZIP or folder, live processing status of the newest build, version history table (version, size, status, uploaded by, date, Active tag), actions: preview, activate, delete inactive. Built (P2-AD-16): the active build's version and the build upload (`GameBuildsTab` in `features/games`; the limits first, a ZIP or a folder straight to storage with progress, speed and time left, Pause, Resume, Cancel, and carrying on by itself after a dropped connection; see [game-management-flow.md](./game-management-flow.md) Step 2a). Without `builds.upload`, for a game in the bin or one played from an external address, the tab says why there is no upload. Built (P2-AD-17): the status panel of the newest build above the upload (`BuildStatusPanel` from `features/game-builds`), read every two seconds until its status is final, with Retry, Stop processing and Set the start file where they apply (Step 3 of the flow). Built (P2-AD-18): the **Version history** below (`BuildHistoryTable`, page in the URL, newest first): version linking to its page with the Active tag and note, status (or "Files deleted"), size, uploaded by, date, and an Open row action; it reads its page again every five seconds while a build on it is on its way. A published game's upload says the live version keeps running. Built (P2-AD-19): **Preview** on the ready card and in the history's row menu, for a ready version whose files are kept, with `games.preview`. Built (P2-AD-20): **Activate** (worded as a rollback for an older version; the Active tag moves at once and the "Active build" line follows; a version another admin made live in the meantime is named) and **Delete** (files only; never the live build or one on its way; a `503` keeps the dialog to try again) in the row menu, with confirm dialogs; neither for a game in the bin. | `games.view` (upload, retry, stop: `builds.upload`; activate: `builds.activate`; delete: `builds.delete`) | `GameBuildsTab`, `GameBuildUpload`, `BuildStatusPanel`, `BuildHistoryTable` | 2 |
| `/games/[gameId]/builds/[buildId]` | One build in detail: status steps, detection result (engine, entry point), scan result, file count and size, full processing log, Retry for a failed build. Built (P2-AD-17): `GameBuildDetailTab` (features/games) inside the game editor, with the Builds tab marked and the trail `Games / <title> / Builds / Build details`, renders `BuildDetail`: **All builds**, the status panel, About this build, Detection, Safety checks and the Log (`#build-log`). Retry, Stop processing and Set the start file need `builds.upload` and a game not in the bin. | `games.view` (retry, stop, start file: `builds.upload`) | `GameBuildDetailTab`, `BuildDetail`, `BuildStatusPanel`, `BuildLog` | 2 |
| `/games/[gameId]/builds/[buildId]/preview` | Private preview of one build in a sandboxed frame on the game domain. Device-size switcher, fullscreen, reload, player event log. Built (P2-AD-19): under the editor's tabs (trail ends "Preview"), the shared player on the API's private address, renewed a minute before it ends; Desktop, Tablet and Phone widths, Reload, Fullscreen, **Player events** with Clear; the untrusted-content note and **Private preview** tag; a build that cannot be played says why. The only screen whose policy may frame the game hosts, so it is always loaded in full (AD-0011); see [game-management-flow.md](./game-management-flow.md) Step 4. | `games.preview` | `GameBuildPreviewTab` (games), `BuildPreview`, `GamePreviewFrame` (game-builds) with the player's `PlayerDebugLogList` | 2 |
| `/games/[gameId]/advertising` | **Advertising** tab: ads on or off for this game, in-game ad capability, interstitial frequency override. | `games.view` (save: `ads.manage`) | `GameAdsForm` | 5 |
| `/games/[gameId]/analytics` | **Analytics** tab: launches, successful loads, failed loads, load time, sessions for this game. | `analytics.view` | `LineChartCard`, `StatCard` | 7 |

## Catalogue — Categories, tags, collections, media

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/categories` | Category tree. Drag to reorder and to nest (or Move up, Move down, Move under the category above, Move out one level in the row menu); each move saves at once. Shows visibility, featured flag and game count (the published games the public sees: a disabled game is not counted, BE-0014). Actions: edit, hide, feature, merge, delete. The tree, show/hide, feature and the moves are built (P2-AD-05); Edit in the row menu and a **New category** button (also in the empty state) are built (P2-AD-06). **Merge into another category…** and **Delete…** close the row menu in the danger colour (P2-AD-07): delete asks which category receives the games when there are some; merge shows how many games move and needs the name typed; a category with subcategories says to move or delete them first and offers no confirm. After either, focus goes to the page heading. A note under the heading (P3-AD-07) says the website's sidebar lists the visible top-level categories in this order, and featured categories fill the homepage's Popular categories section and the chips under Trending. | `categories.manage` | `SortableTree`, `CategoryRow`, `MergeCategoryDialog`, `DeleteCategoryDialog` | 2, 3 |
| `/categories/new`, `/categories/[categoryId]` | Category form: name, slug (follows the name until edited, `/category/` before it), parent (a list of the categories it may go under, shown as "Action / Shooter": never itself or one of its subcategories, and only where it and its subcategories still fit in three levels), icon and banner (`MediaFormField`), description (`RichTextField`), shown on the website, featured. A slug another category uses shows on the slug field. A new category goes last under its parent; a changed parent moves it to the end of the new parent's list. The edit page shows the slug and a Visible or Hidden badge in its header; a category that does not exist says so. Built in P2-AD-06. Phase 4 adds SEO fields and category FAQs. P3-AD-08: the edit header has **View on site** while the category is visible, and its save says the website follows. | `categories.manage` | `CategoryForm`, `MediaFormField`, `RichTextField`, `SeoFieldsCard`, `FaqEditor` | 2, 3, 4 |
| `/tags` | Tags table: name (opens the edit dialog) with its `/tag/<slug>` address, shown or hidden on the website, published games (those the public sees: a disabled game is not counted, BE-0014), created; searched by name or slug and sorted by name, games or date on the server. Create and edit in a dialog (name, slug that follows the name until edited, description, shown on the website). Merge a duplicate into another tag, found by a search in the dialog, with its name typed to confirm. Delete, after a confirm. All of this is built (P2-AD-08); after a merge or delete, focus goes to the page heading. Phase 4 adds SEO fields and an index/noindex switch. | `tags.manage` | `DataTable`, `TagDialog`, `MergeTagDialog` | 2, 4 |
| `/collections` | Curated collections table. Built (P3-AD-04): title with its `/collection/<slug>` address, visibility, number of games, last change; search by title or slug, a Visibility filter, paging on the server; Edit and Delete… (asked first); New collection. | `collections.manage` | `DataTable` | 3 |
| `/collections/new`, `/collections/[collectionId]` | Collection form: title, slug, description, cover image, ordered list of games (pick and drag), visibility. Built (P3-AD-05): the form saves the details with `PATCH`; the games list under it saves the whole order with `PUT …/games` on each reorder, remove or pick (at most 200), always with the newest `updatedAt`. A game players cannot see is marked "Not visible to players". A taken slug shows on the slug field. Delete asks first. P3-AD-08: **View on site** in the header while published. | `collections.manage` | `CollectionForm`, `GamePicker`, `SortableList` | 3 |
| `/media` | Media library: grid of images with search and type and status filters (in the URL). Upload, edit the title and alt text, see where an image is used, delete unused. Built in P2-AD-03. | `media.manage` | `MediaBrowser` (`MediaGrid`), `ImageUpload`, `MediaDetailsPanel` | 2 |

The media **picker** dialog (choose an existing image inside a form) needs only the permission of the form it
is used in. Managing the library itself needs `media.manage`.

The **game picker** dialog (`GamePickerDialog`, P3-AD-01) chooses one or many games for a hand-picked homepage
section or a collection: a search by title, slug or game key, a category filter, published games unless
"Include games that are not published" is ticked, a tick box per game (the 20 first matches by title), and
the most games the list may hold. It keeps the order games were chosen in: the list's games first, each new
one at the end. It reads `GET /v1/admin/games`, so it needs `games.view` (every built-in role with
`collections.manage` or `homepage.manage` has it); without it the dialog says so. Games in the bin are never
offered.

## Submissions

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/submissions` | Queue of developer submissions with status filter, search and age of each item. Default view: needs review. | `submissions.view` | `DataTable` | 6 |
| `/submissions/[submissionId]` | Review screen: developer details, game details, files and scan results, private preview, internal notes, status history, emails sent. Actions: request changes, approve, reject with reason, convert an approved submission into a draft game. | `submissions.view` (actions: `submissions.review`; convert also needs `games.create`) | `SubmissionSummary`, `ScanResultCard`, `GamePreviewFrame`, `ReviewNotes`, `ReviewActions`, `StatusTimeline` | 6 |

## Website

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/homepage` | Homepage sections: reorder, show or hide, rename, choose what each shows (automatic source or hand-picked games), set limits. Built (P3-AD-02): the sections in public order in a `SortableList` (drag, or Move up and Move down in the row menu; the whole order saves at once with `PUT …/sections/order` and snaps back if refused); each row has its title as the edit button, a summary line ("Trending · automatic · 28 games", "Featured · hand-picked · 1 of 5 games", "Continue playing · each visitor’s own · up to 10 games"), a show/hide switch saved with `PATCH` and the `updatedAt` read, and Delete… with a confirm. New section is off at 40 sections. Built (P3-AD-03): `HomepageSectionDialog` with title, section type (the API's list, named in `features/homepage/lib/section-types.ts`, an unknown type by its own name), "Shown on the homepage", and the settings fields of the chosen type, read from `HOMEPAGE_SECTION_SETTINGS` (where the games come from, how many, the hero line, the large tiles, the category chips, the category or collection of a row, the banner's headline, text, link and colour, the intro rich text, the ad placement key, the developer block's heading and link). A new type starts from the API's `defaultSettings`. A hand-picked section lists its games (order by dragging, Remove, Choose games… opens the game picker, at most 48) and needs at least one. Saving sends only the changed fields, then the games with the newest `updatedAt`; settings errors from the API land on their fields. The collection select needs `collections.manage` and says so without it. Toasts end "The website updates within a few seconds." | `homepage.manage` | `SortableList`, `HomepageSectionDialog`, `GamePickerDialog` | 3 |
| `/navigation` | Menus: header, sidebar and footer sections. Add internal links, external links and social links. Reorder and show or hide. | `navigation.manage` | `MenuTabs`, `SortableTree`, `NavigationItemDialog` | 4 |
| `/pages` | CMS pages table (About, Privacy Policy, Terms, …) with status. | `pages.manage` | `DataTable` | 4 |
| `/pages/new`, `/pages/[pageId]` | Page editor: title, slug, rich text (headings, images, links, tables), SEO fields, header and footer visibility, save draft, preview, publish, unpublish, schedule. | `pages.manage` | `PageForm`, `RichTextField`, `SeoFieldsCard`, `ScheduleDialog` | 4 |
| `/pages/[pageId]/revisions` | Revision history. View a revision, compare with current, restore. | `pages.manage` | `RevisionList`, `RevisionCompare` | 4 |
| `/blog/posts` | Blog posts table with status, author, category. | `blog.manage` | `DataTable` | 4 |
| `/blog/posts/new`, `/blog/posts/[postId]` | Post editor: title, slug, excerpt, rich text, featured image, author, categories, tags, related articles, internal links to games and categories, SEO fields, draft, preview, publish, schedule. Reading time and table of contents are shown as calculated. | `blog.manage` | `PostForm`, `RichTextField`, `InternalLinkPicker`, `SeoFieldsCard` | 4 |
| `/blog/posts/[postId]/revisions` | Revision history for a post. | `blog.manage` | `RevisionList`, `RevisionCompare` | 4 |
| `/blog/categories`, `/blog/tags`, `/blog/authors` | Small tables with dialog editors. Authors have a name, bio and photo. | `blog.manage` | `DataTable`, dialogs | 4 |
| `/faqs` | FAQ groups (global, developer, and others) and their questions. Reorder, show or hide. Game and category FAQs are edited inside the game and category editors. | `faqs.manage` | `FaqGroupList`, `SortableList`, `FaqItemDialog` | 4 |

### Homepage section types (P3-AD-03, as built)

The type list comes from the API; the admin names are in `apps/admin/features/homepage/lib/section-types.ts`.
"Hand-picked" means the section can list games an admin chooses (at most 48), in their order.

| Type | Admin name | Shows | Hand-picked |
|---|---|---|---|
| `FEATURED` | Featured | The hero and the large tiles beside it | When its source is hand-picked |
| `TRENDING` | Trending | The trending games, with large tiles and the featured categories as chips | When its source is hand-picked |
| `NEW` | New games | The games published most recently | When its source is hand-picked |
| `MOST_PLAYED` | Most played | The games played most | When its source is hand-picked |
| `RECOMMENDED` | Recommended | Suggested games | When its source is hand-picked |
| `RECENTLY_PLAYED` | Continue playing | Each visitor's own recently played games (hidden when empty) | No |
| `FAVORITES` | Favorites | Each visitor's own favorites (hidden when empty) | No |
| `CATEGORIES` | Popular categories | The featured categories as cards | No |
| `CATEGORY` | Category row | The most popular games of one category | No |
| `COLLECTION` | Collection row | The games of one collection | No |
| `MANUAL` | Custom list | Games chosen by hand | Always (at least one) |
| `PROMO_BANNER` | Promotional banner | A headline, text, link and colour | No |
| `SEO_TEXT` | Intro text | A rich-text block | No |
| `AD_SLOT` | Ad space | An ad placement by key (an empty reserved slot until Phase 5 serves ads) | No |
| `DEVELOPER_CTA` | For game developers | A heading and a link for developers | No |

## SEO

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/seo/settings` | Default title template, default meta description, default social image, canonical domain, Search Console verification, analytics integration id. | `seo.manage` | `SeoSettingsForm` | 4 |
| `/seo/redirects` | Redirects table: from, to, type, hits, created automatically or by hand. Add, edit, delete. Warns about loops and chains. | `redirects.manage` | `DataTable`, `RedirectDialog` | 4 |
| `/seo/robots` | Robots rules editor with validation and preview, indexing rules for page types, sitemap status (last built, number of URLs) and a "Rebuild now" action. | `seo.manage` | `RobotsEditor`, `IndexingRulesForm`, `SitemapStatusCard` | 4 |
| `/seo/missing-metadata` | Report of published games, categories, pages and posts with missing or too-long titles, descriptions or images. Each row links to the editor. | `seo.manage` | `DataTable` | 4 |
| `/seo/broken-links` | Report of internal links that point to missing or unpublished pages. | `seo.manage` | `DataTable` | 4 |

## Advertising

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/ads` | Overview: which providers are on, test mode, emergency switch, consent status. The **emergency "Turn all ads off"** switch lives here. | `ads.view` (switches: `ads.manage`) | `AdsOverview`, `EmergencySwitch` | 5 |
| `/ads/providers` | Provider list: AdSense, H5 Games Ads, Ad Manager, direct sponsors, internal promos. Enable or disable, connection status. | `ads.view` | `ProviderCardList` | 5 |
| `/ads/providers/[providerId]` | Provider settings: publisher id and other validated fields, test mode. Secret values can be replaced but are never shown again. | `ads.manage` | `ProviderForm`, `SecretField` | 5 |
| `/ads/placements` | Named placements table: name, page type, device, reserved size, enabled, which unit fills it. | `ads.view` (edit: `ads.manage`) | `DataTable`, `PlacementDialog` | 5 |
| `/ads/units` | Ad units table: provider, unit id, format, linked placements. | `ads.view` (edit: `ads.manage`) | `DataTable`, `AdUnitDialog` | 5 |
| `/ads/campaigns` | Direct sponsorships and internal promotional banners: image, link, placements, start and end dates, status. | `ads.view` (edit: `ads.manage`) | `DataTable`, `CampaignForm` | 5 |
| `/ads/ads-txt` | Edit and validate the `ads.txt` content. Shows what is live. | `ads.manage` | `AdsTxtEditor` | 5 |
| `/ads/consent` | Consent settings: which consent tool, regions where consent is required, behaviour without consent, child-directed content rules. | `ads.manage` | `ConsentSettingsForm` | 5 |
| `/ads/settings` | Global ad rules: interstitial frequency limits, pre-game and mid-game ad switches, default per-game behaviour. | `ads.manage` | `AdRulesForm` | 5 |
| `/ads/reports` | Provider-reported numbers (impressions, requests, fill rate, clicks, CTR, CPM, RPM, earnings; by date, placement, game, device, country where available). Clearly separated from Zappyo's own counts. **Blocked until the providers approve the site.** | `ads.view` | `DateRangePicker`, `LineChartCard`, `DataTable` | 5 (blocked) |

## Insights

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/analytics` | Overview: page views, game launches, successful and failed loads, sessions, top games, top categories, devices, traffic sources. Filters: date range, game, category, device, country where permitted, traffic source, game type. | `analytics.view` | `AnalyticsFilters`, `StatCard`, chart cards | 7 |
| `/analytics/games` | Per-game table: launches, load success rate, load time, sessions, favourites, ratings, error rate. | `analytics.view` | `DataTable` | 7 |
| `/analytics/search` | What visitors search for, including searches with no results. | `analytics.view` | `DataTable` | 7 |
| `/analytics/errors` | Games with the highest load-failure rates and the failure reasons. | `analytics.view` | `DataTable`, `BarChartCard` | 7 |

## Inbox

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/inbox/contact` | Contact form messages: inquiry type, status, priority. Open one in a drawer: message, internal notes, resolution history. | `contact.manage` | `DataTable`, `MessageDrawer`, `NotesThread` | 6 |
| `/inbox/game-reports` | Reports from players about a game (not loading, broken controls, inappropriate, copyright, misleading, ads, other). Status, priority, notes, link to the game, quick "Hide game" for emergencies (needs `games.publish`). | `reports.manage` | `DataTable`, `ReportDrawer`, `NotesThread` | 6 |

## System

| Route | Purpose | Permission | Main components | Phase |
|---|---|---|---|---|
| `/system/admin-users` | Admin users table: name, email, roles, two-factor state, last sign-in, active or disabled. | `admin-users.manage` | `DataTable` | 1 |
| `/system/admin-users/new`, `/system/admin-users/[adminUserId]` | Invite or edit an admin: name, email (fixed after the invite), roles. Actions: send a new invite, send a password reset link, sign out everywhere, reset two-factor, disable, enable. None on your own account. | `admin-users.manage` | `AdminUserForm`, `AdminUserActions`, `ConfirmDialog` | 1 |
| `/system/roles` | Roles list with permission and admin counts. Built-in roles are marked; custom roles can be deleted when nobody holds them. | `admin-users.manage` | `DataTable` | 1 |
| `/system/roles/new`, `/system/roles/[roleId]` | Role editor: name, description and a permission matrix grouped by area. Permissions the editor does not hold are locked. The Super Admin role is shown, not edited. | `admin-users.manage` | `RoleForm`, `PermissionMatrix` | 1 |
| `/system/audit-log` | Who did what and when. Filters: admin, action, resource type, date. Open an entry to see before and after values. Read-only. | `audit-logs.view` | `DataTable`, `AuditEntryDrawer` | 7 |
| `/system/settings/[group]` | Global settings in groups: General and branding (name, logo, favicon), Contact and social, Theme, Email, Game uploads (size, extracted size, file-count limits, compression ratio, forbidden file types, allowed game types), Game player defaults, Submissions (open or closed), Registration, Maintenance mode, Storage retention, Analytics, Consent. The **Games** group (trusted external domains, one per line; inactive versions kept and their minimum age) is built, at `/system/settings/games` (P2-AD-26); `/system/settings` opens it. The **Players** section (P3-AD-10, `/system/settings/players`) holds two forms: Registration ("Visitors can create accounts", group `registration`) and Ratings and saved games ("Show a game’s rating from this many votes", 0–10,000; "Largest saved game progress, in bytes", 1,024–16,384; group `player`). Each form loads and fails on its own, sends its whole group with the `updatedAt` it read, shows a `409` in the stale dialog, and puts the API's `values.<field>` errors on its fields (`withFormFieldNames`, also used by Games). | `settings.manage` | `SettingsNav`, one form per group, `SecretField` | 7 (Games: 2, Players: 3, built) |
| `/system/feature-flags` | Switch features on and off. Each flag has a description of what it controls. | `settings.manage` | `FlagList`, `ConfirmDialog` | 7 |
| `/system/jobs` | Background jobs: queues and their counts, running, waiting and failed jobs, failed uploads with their error, Retry. | `games.view` (retry: `builds.upload`) | `QueueCards`, `DataTable`, `JobLogDrawer` | 7 |
| `/system/storage` | Storage usage: total, by bucket, biggest games, inactive builds that can be cleaned, temporary files. | `settings.manage` | `StatCard`, `BarChartCard`, `DataTable` | 7 |

## Screens that change in more than one phase

| Screen | Phase that creates it | Later additions |
|---|---|---|
| Dashboard `/` | 1 (welcome page) | 2: game counts and recent builds (built, P2-AD-23) · 6: pending submissions · 7: full dashboard |
| Game editor | 2 (Basic, Media, Game configuration, Content, Publication, Builds) | 3: featured and homepage placement · 4: SEO tab and FAQs · 5: Advertising tab · 7: Analytics tab |
| Category editor | 2 | 3: View on site · 4: SEO fields and FAQs |
| Tags | 2 | 4: SEO fields and index switch |
| Games list `/games` | 2 | 3: the Featured filter and Feature or Unfeature (P3-AD-06) |
| Settings `/system/settings` | 2 (Games) | 3: Players (registration, ratings and saved games) · 7: the other groups |
| Sidebar | 1 | Each phase adds its items (3: Collections under Catalogue and the Website group with Homepage) |
