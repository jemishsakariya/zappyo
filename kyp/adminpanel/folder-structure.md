# Admin Panel — Folder Structure

The inside of `apps/admin`. The top-level repository layout is in
[../folder-structure.md](../folder-structure.md).

> **Status:** as built, Phases 1 to 8 (checked against `apps/admin` on 2026-12-17: every folder of `app/`,
> `features/`, `components/`, `hooks/`, `services/` and `lib/` below exists).
> Update this file when a folder or a standard file changes.

## The app

```text
apps/admin/
├── app/                            Routes only. Pages are thin: they pick a feature screen and render it.
│   ├── layout.tsx                  Root layout: fonts, theme, providers, noindex meta
│   ├── global-error.tsx            Last-resort error screen
│   ├── not-found.tsx               404 inside the panel
│   ├── robots.ts                   `robots.txt`: disallow everything
│   ├── internal/health/route.ts    `GET /internal/health` for Docker and the proxy
│   │
│   ├── (auth)/                     Screens for people who are NOT signed in
│   │   ├── layout.tsx              Centered card layout
│   │   ├── login/page.tsx
│   │   ├── login/two-factor/page.tsx
│   │   ├── forgot-password/page.tsx
│   │   └── reset-password/page.tsx
│   │
│   └── (panel)/                    Everything behind login
│       ├── layout.tsx              Guard: loads the admin session on the server, redirects if missing,
│       │                           then renders the shell (sidebar, top bar)
│       ├── page.tsx                Dashboard
│       ├── account/page.tsx        My account: name, password, two-factor and sessions
│       ├── account/two-factor/page.tsx  Turn two-factor on, or move it to a new phone
│       ├── games/                  /games, /games/new, /games/trash (the bin), /games/[gameId]/<tab>, builds, preview
│       ├── categories/
│       ├── tags/
│       ├── collections/
│       ├── media/
│       ├── submissions/
│       ├── homepage/
│       ├── navigation/
│       ├── pages/                  /pages, /pages/new, /pages/trash (the bin, P8-AD-11), /pages/[pageId], revisions
│       ├── blog/                   /blog/posts (with /blog/posts/trash, the bin, P8-AD-11), categories, tags, authors
│       ├── faqs/
│       ├── seo/
│       ├── ads/                    overview, providers (and [providerId]), placements, units, campaigns,
│       │                           settings (ad rules), ads-txt, consent, reports (Phase 5)
│       ├── analytics/              overview, games, errors, categories, search, devices, traffic-sources
│       │                           (P7-AD-03, 04); the game editor's analytics/ tab (P7-AD-05)
│       ├── inbox/                  contact messages and game reports (contact/, game-reports/, P6-AD-06, 07)
│       ├── submissions/            the queue, [submissionId] and [submissionId]/preview (P6-AD-02, 03)
│       ├── developers/             the developers list and [developerId] (P6-AD-11)
│       ├── system/                 admin users, roles, audit log, settings, feature flags, jobs, storage
│       ├── no-access/page.tsx      Shown when the user lacks the permission for a route
│       └── internal/gallery/       Building-blocks gallery (404 unless ADMIN_ENABLE_GALLERY=true)
│
├── features/                       One folder per feature. This is where the real work lives.
│   ├── auth/                       Sign-in screens, safe `next`, messages, the session, the user menu,
│   │                               sign-out and My account (api/, components/, hooks/, lib/); the session
│   │                               reload after a refused change (permission-change-reload.tsx, P8-AD-12)
│   ├── dashboard/                  The welcome page and its shortcuts; the full dashboard (P7-AD-02:
│   │                               full-dashboard.tsx with one query for the range in `?days=`, the
│   │                               games and builds numbers of P2-AD-23 in dashboard-numbers.tsx,
│   │                               dashboard-activity.tsx, dashboard-operations.tsx, dashboard-card.tsx,
│   │                               lib/dashboard-range.ts, lib/dashboard-parts.ts); the "Waiting for you"
│   │                               card (P6-AD-08: waiting-for-you.tsx)
│   ├── games/                      The game table, create form, editor shell and tabs; the Publication tab
│   │                               (P2-AD-21: publish-checklist, status-actions, lib/publication.ts;
│   │                               the schedule dialog moved to components/feedback/ in P4-AD-09);
│   │                               duplicate and the bin (P2-AD-22: games-bin-screen,
│   │                               copy-and-bin-actions, hooks/use-move-to-bin.ts, lib/game-bin.ts); bulk
│   │                               Set category (P2-AD-25: set-category-dialog); the Advertising tab
│   │                               (P5-AD-07: game-ads-form); the SEO tab (P4-AD-02: game-seo-tab)
│   ├── game-builds/                A build's status panel, log, detail page (P2-AD-17), version history (P2-AD-18)
│   │                               and private preview (P2-AD-19: BuildPreview, GamePreviewFrame);
│   │                               activate, roll back, delete (P2-AD-20: lib/build-actions.ts)
│   ├── categories/
│   ├── tags/
│   ├── collections/                The collections list and editor (P3-AD-04, P3-AD-05): collections.api.ts
│   │                               and collections.queries.ts, the screen and columns, CollectionForm,
│   │                               CollectionGamesPanel (the ordered games) and the screens that hold them
│   ├── media/                      The media library screen and its details panel (P2-AD-03)
│   ├── submissions/                The submissions queue, review screen, decisions and convert (P6-AD-02
│   │                               to 05): submissions api and queries, the queue and its columns,
│   │                               SubmissionScreen with submission-files, ReviewActions, DecisionDialog
│   │                               (email preview, stale 409), ConvertAction, SubmissionPreview;
│   │                               lib/submissions-queue.ts, submission-review.ts (actions per status,
│   │                               preview problems, notes and timeline), decisions.ts, submission-preview.ts
│   ├── developers/                 Developers list and detail with internal notes (P6-AD-11): api and
│   │                               queries, the two screens, columns, lib/developers.ts (filter, notes form)
│   ├── homepage/                   The homepage sections (P3-AD-02, P3-AD-03): homepage.api.ts and
│   │                               homepage.queries.ts, lib/section-types.ts (type names, the summary
│   │                               line, starting settings, the form schema), the screen, the row,
│   │                               HomepageSectionDialog and the per-type settings fields
│   ├── navigation/                 The website's menus (P4-AD-16): navigation api and queries, the
│   │                               screen with the place tabs, MenuCard, MenuItemDialog, MenuDialog,
│   │                               lib/menu-items.ts (places, fixed site pages, item form) and
│   │                               lib/menu-form.ts
│   ├── pages/                      CMS pages (P4-AD-08 to 10): pages.api.ts and pages.queries.ts, the
│   │                               table, the editor (PageForm, PageStatusCard, lib/page-form.ts), the
│   │                               revisions screen; the bin (P8-AD-11: pages-bin-screen.tsx,
│   │                               hooks/use-move-page-to-bin.ts)
│   ├── blog/                       The blog (P4-AD-11 on): blog-posts and blog-taxonomy api and queries
│   │                               (posts; categories, tags and authors), the posts table, the post editor
│   │                               (PostForm, RelatedPostsField, PostStatusCard, PostFactsCard,
│   │                               lib/post-form.ts) and its revisions screen; the categories, tags and
│   │                               authors screens on one frame (taxonomy-screen.tsx, lib/taxonomy.ts,
│   │                               P4-AD-13); the posts bin (P8-AD-11: blog-posts-bin-screen.tsx,
│   │                               hooks/use-move-post-to-bin.ts)
│   ├── faqs/                       FAQ groups (P4-AD-14): faqs api and queries, the /faqs screen, the
│   │                               group card (FaqGroupCard) and dialog, the shared group dialogs
│   │                               (use-faq-group-dialogs.tsx), the FAQs card of the game and category
│   │                               editors (OwnerFaqsSection, P4-AD-15), lib/faq-scopes.ts and
│   │                               lib/group-form.ts
│   ├── seo/                        SEO fields card, settings, redirects, robots and sitemap, the reports
│   │                               (P4-AD-01 to 07: seo, redirects and reports api and queries, lib/)
│   ├── ads/                        Advertising (P5-AD-01 to 10): ads api and queries, the screens, the
│   │                               emergency switch and top-bar chips, the placement, unit and campaign
│   │                               dialogs, the write-only secret field; lib/ has a form file per screen,
│   │                               labels, report formatting and whole-list paging
│   ├── analytics/                  Analytics reports (P7-AD-03 to 05): api and queries, AnalyticsFrame
│   │                               (tabs, filters in the URL), the overview, games and errors, breakdown
│   │                               screens, the game tab; lib/ has the report query and the formatting
│   ├── contact/                    The contact inbox (P6-AD-06): api and queries, the screen, columns,
│   │                               the message drawer, lib/contact-inbox.ts (list query, inquiry labels)
│   ├── game-reports/               The game reports inbox (P6-AD-07): api and queries, the screen, columns,
│   │                               the report drawer, Hide game (hide-game-action.tsx), lib/
│   ├── admin-users/                Admin accounts; roles/ inside it has the same file set for roles
│   ├── audit-logs/                 The audit log viewer (P7-AD-06): api and queries, the screen, columns,
│   │                               the entry drawer and the before/after table; lib/ (URL, labels, diff)
│   ├── settings/                   The settings sections: Games (P2-AD-26) and Players (P3-AD-10,
│   │                               lib/player-settings.ts), one form per group; Submissions, Email
│   │                               (with the test send) and Contact form (P6-AD-10: lib/submission-,
│   │                               email- and contact-settings.ts, inquiry-types-editor.tsx), all on
│   │                               settings-group-body.tsx (loading, error, stale update, field errors);
│   │                               P7-AD-07: General (with the "Set on other screens" links), Branding
│   │                               (media ids), Maintenance (typed confirmation, maintenance-chip.tsx
│   │                               for the top bar from GET /v1/settings, api/public-settings.*), Game
│   │                               uploads, Player defaults (games.playerDefaults) and Analytics, each
│   │                               lib/<group>-settings.ts, settings-page.tsx and settings-form.ts;
│   │                               P7-AD-08: feature-flags-screen.tsx and lib/feature-flags.ts;
│   │                               P7-AD-10: storage-screen.tsx and api/storage-usage.*
│   ├── jobs/                       Jobs (P7-AD-09): api and queries (queues, jobs, failed builds, Retry
│   │                               through features/game-builds' retryBuild), lib/jobs.ts (URL filters,
│   │                               labels, which failures offer Retry), the jobs and Failed uploads
│   │                               screens, queue cards, columns and the job drawer
│   └── theme/                      Theme script (before paint), storage and the top-bar toggle
│
├── components/                     Building blocks used by MANY features (admin only)
│   ├── providers/                  App-wide providers: the server-state cache (QueryProvider), the
│   │                               signed-in admin (SessionProvider, useAdminSession), the panel's
│   │                               public settings from the server (PanelConfigProvider: the media base
│   │                               URL, for the rich-text image rule); ErrorMonitoring (starts Sentry's
│   │                               browser SDK once when `SENTRY_DSN` is set, BE-0040)
│   ├── permissions/                <Can permission="…">
│   ├── layout/                     Shell, sidebar (state, saved choice, before-paint script), top bar,
│   │                               breadcrumbs, page header, the sign-in card, View on site link
│   │                               (view-on-site-link.tsx, P3-AD-08), focus after a screen change
│   │                               (focus-after-navigation.tsx, P8-AD-03)
│   ├── data-table/                 The one table: columns, toolbar, pagination, bulk bar, URL state
│   ├── form/                       AppForm and useAppForm, the fields, sections, action bar, error banner
│   ├── feedback/                   Toasts (toast store + Toaster), skeletons, load-error and no-access
│   │                               states, confirm dialog, stale-update dialog, schedule dialog (P4-AD-09),
│   │                               the website preview button (preview-button.tsx, P4-AD-12), the phone
│   │                               note (desktop-recommended-note.tsx, P8-AD-13)
│   ├── status-badge/               One badge that knows every status value
│   ├── rich-text/                  RichTextField (loads the TipTap editor lazily), the editor, its toolbar
│   │                               and link dialog, the extensions (rich-text-extensions.ts), and the one
│   │                               sanitised viewer, RichTextViewer (DOMPurify: sanitize-rich-text.ts),
│   │                               AD-0010
│   ├── revisions/                  The revision history of pages and posts (P4-AD-10): RevisionHistory
│   │                               (the list, the chosen revision, restore with the stale-update dialog),
│   │                               RevisionCompare and text-diff.ts (word-by-word Myers diff of the text)
│   ├── upload/                     Image upload (P2-AD-02) and game build upload widgets, and their calls
│   │                               (image-upload.api.ts: the upload limits, the upload, the wait until
│   │                               processed; image-upload.queries.ts: the limits; P2-AD-16:
│   │                               game-build-upload.tsx, game-build-upload.api.ts (send, resume,
│   │                               delete a session) and build-upload-rules.ts (the checks before
│   │                               sending, the OS leftovers, the limits line))
│   ├── media/                      The media calls and cache keys (media.api.ts, media.queries.ts:
│   │                               mediaKeys, list, asset, update, delete), MediaGrid and MediaBrowser
│   │                               (toolbar, four states, grid, pagination); shared by the library screen,
│   │                               the upload widget and the media picker
│   ├── pickers/                    Media picker (media-picker.tsx: MediaPickerDialog and MediaField,
│   │                               P2-AD-03, with a too-small warning from image-size.ts, P2-AD-13);
│   │                               category picker and tag input with their own calls
│   │                               (category-picker.tsx, tag-input.tsx, catalogue.ts, P2-AD-12);
│   │                               game picker (game-picker.tsx: GamePickerDialog, P3-AD-01);
│   │                               the published collections for a select (P3-AD-03);
│   │                               a chosen game's row (picked-game-row.tsx, P3-AD-03, P3-AD-05);
│   │                               the internal link picker of the link dialog (internal-link-picker.tsx,
│   │                               P4-AD-12);
│   │                               the date-range picker (date-range-picker.tsx, P7-AD-01)
│   ├── sortable/                   SortableList and SortableTree (AD-0008): the pure ordering rules
│   │                               (sortable-order.ts), the save with snap back (use-saved-order.ts),
│   │                               the grip and the row; screens never import dnd-kit directly
│   ├── charts/                     ChartCard (four states, hidden summary and table, View as table),
│   │                               ChartView (Recharts, loaded lazily), StatCard, chart-data.ts (P7-AD-01)
│   ├── faq-editor/                 FaqEditor (P4-AD-14): the ordered questions of one FAQ group with
│   │                               show/hide, reorder and the question dialog (faq-item-dialog.tsx,
│   │                               faq-form.ts: an empty question or answer is refused)
│   ├── notes-thread/               NotesThread (P6-AD-01): the internal notes of a submission, contact
│   │                               message or game report, oldest first, as plain text, and the box to
│   │                               add one (pending, refused and failed states); note-rules.ts (trim,
│   │                               empty or too long refused)
│   ├── status-timeline/            StatusTimeline (P6-AD-01): the history of changes, newest first, with
│   │                               who, when, from → to and the reason; the screen draws the values
│   ├── inbox/                      What the two inboxes share (P6-AD-06, 07): inbox-list.ts (the open-by-
│   │                               default status filter, priority filter, events to notes and history),
│   │                               InboxDrawer (the drawer named by ?open=) and InboxTriage (status,
│   │                               priority, reason and resolution in one PATCH)
│   └── inbox-counts/               The sidebar and dashboard counts (P6-AD-08): useInboxCounts
│                                   (GET /inbox-counts), CountBadge, counted-lists.ts (which lists are
│                                   counted, hasCountedList; no 'use client', so server pages can call it)
│
├── hooks/                          Hooks used by many features (useCan, useUrlTableState, useUnsavedGuard,
│                                   useLocalTableState: the same list state kept in a component, for
│                                   lists inside dialogs such as the media picker; useFullPageLoad: a page
│                                   with its own security policy loads itself in full, AD-0011;
│                                   useOpenItem: the item a drawer shows, from ?open= in the URL, P6-AD-06;
│                                   useUrlDateRange: the report dates in ?from&to, P7-AD-01;
│                                   useFocusKeptIn: focus stays in a group whose buttons change, P8-AD-03;
│                                   useMoveToBinWithUndo: a page or post to the bin, Undo in the toast,
│                                   P8-AD-11)
│
├── services/                       Talking to the outside world
│   ├── api-client.ts               The one typed fetch wrapper (base URL, cookies, CSRF, errors)
│   ├── api-error.ts                ApiError class with code, message, details, requestId
│   ├── upload-client.ts            The admin API's upload session calls for `@zappyo/upload-client`
│   │                               (AD-0009, decision 0028): `uploadFile` and `resumeFile` of one file
│   ├── folder-upload-client.ts     Sends a game's folder file by file through a folder session (P2-AD-16),
│   │                               with the package's retry loop
│   ├── query-client.ts             Server-state cache setup
│   └── session.server.ts           Server-only: the admin session from the API (once per request) and
│                                   requireAdminSession(), the panel guard
│
├── lib/                            Small pure helpers and configuration
│   ├── env.ts                      Validated environment variables (the only place that reads process.env)
│   ├── fonts.ts                    The self-hosted fonts (next/font/local)
│   ├── security-headers.ts         The CSP builder, the nonce, and the headers that never change
│   ├── session-cookie.ts           The session cookie's name (`__Host-` over https, like the API)
│   ├── public-paths.ts             The pages that open without a session (sign-in screens, robots.txt, the health check)
│   ├── request-path.ts             The asked-for page, passed from proxy.ts to the guards as x-admin-path
│   ├── browser-navigation.ts       A full page load (sign-out)
│   ├── routes.ts                   Every admin route as a typed function: routes.game(id), routes.gameTab(id, tab);
│   │                               publicSite: the website's addresses of games, categories and
│   │                               collections (P3-AD-08)
│   ├── navigation.ts               The sidebar definition: groups, items, icon, route, permission
│   ├── permissions.ts              can(granted, rule): one permission, allOf or anyOf (names from
│   │                               @zappyo/validation); used by the browser and the server
│   ├── permissions.server.ts       requirePermission(rule) for page files (server-only)
│   ├── url-table-state.ts          A list page's URL query: parse (each key on its own) and write back
│   ├── transfer-rate.ts            An upload's speed and time left from its recent progress
│   ├── game-type-labels.ts         The engine names, shared by the games and game-builds features
│   ├── content-bin.ts              The words of the pages and posts bin: the confirms, toasts and
│   │                               the failed-restore message (P8-AD-11)
│   ├── public-site.ts              What admins are told about the website ("The website updates within a
│   │                               few seconds.", P3-AD-02; savedMessageFor, P3-AD-08)
│   └── format.ts                   Admin-only formatting (file sizes; the waiting time of a submission
│                                   or message, formatWaitingTime, P6-AD-01)
│
├── styles/
│   └── globals.css                 Tailwind entry; imports the shared tokens from packages/ui
│
├── instrumentation.ts              Reads lib/env.ts at server start, so a bad variable stops the app;
│                                   starts the server's error monitor and reports request errors
├── instrumentation-client.ts       Browser start-up: Zod in jitless mode (the CSP forbids eval)
├── scripts/run-next.mjs            Runs the Next.js CLI with the root .env loaded and telemetry off
├── proxy.ts                        Next.js request proxy (called "middleware" before Next.js 16): the
│                                   per-request CSP nonce, and a fast redirect to /login when the session
│                                   cookie is missing
├── next.config.ts                  Security headers, /api rewrite for development
├── tests/                          Playwright browser tests (*.spec.ts) and their support helpers;
│                                   support/test-servers.ts fixes the ports (admin 3101, API 4101, worker 4102),
│                                   support/game-hosts.ts names the game hosts (GAME_DOMAIN),
│                                   support/gallery.ts says whether the gallery is reachable (decision 0036),
│                                   support/panel-routes.ts is the route and permission table (P8-AD-01);
│                                   __screenshots__/ holds the approved images, admin-guide.guide.ts draws
│                                   the admin guide's pictures (never a test run); support/keyboard.ts
│                                   drives a screen by Tab alone and checks each focus ring, and
│                                   support/seeded-items.ts writes the items the route table names
│                                   (P8-AD-03); large-catalogue.perf.ts times the lists on the large
│                                   catalogue (P8-AD-07, by hand with its own config below)
├── test/                           Vitest support: setup.ts, sample-session.ts, memory-router.ts (a
│                                   stand-in for next/navigation), empty-module.ts, sample data for the
│                                   feature tests (one <feature>-samples.ts or .tsx per feature: games,
│                                   builds, media, submissions, ads, analytics and the rest), and
│                                   dom-text.ts (an element's text or attribute for assertions: the tests
│                                   use no DOM matcher library)
├── playwright.config.ts            Production build on port 3101 + the real API (4101) and the worker (4102)
├── playwright.large-catalogue.config.ts  The same build and API on the scratch database of
│                                   `pnpm db:seed:large` (`test:large-catalogue`, P8-AD-07)
├── vitest.config.ts
├── tsconfig.json                   Extends packages/config; "@/…" points at apps/admin
└── package.json
```

Notes:

- **Admin components that the public site also needs** do not go here. They go in `packages/ui`.
- **Request and response shapes** are never defined here. They come from `@zappyo/validation`.
- The request proxy file is `proxy.ts`, the Next.js 16 name (it was `middleware.ts` before), checked in
  Phase 1.

## The standard file set of one feature

Every feature folder has the same shape. If a feature is small it may have fewer files, never different ones.
The tree below is the pattern; the real `features/categories/` has a tree (`category-row.tsx`) instead of a
table and columns, and a `lib/` with `category-choices.ts`.

```text
features/categories/
├── api/
│   ├── categories.api.ts           Plain typed functions that call the API client
│   └── categories.queries.ts       Query keys and hooks: useCategories, useCategory, useSaveCategory
├── components/
│   ├── categories-screen.tsx       The list screen (what the page renders)
│   ├── categories-table.tsx        Table wiring for this feature
│   ├── categories.columns.tsx      Column definitions
│   ├── category-form.tsx           Create and edit form
│   ├── category-form-screen.tsx    The create/edit screen
│   └── merge-category-dialog.tsx   Feature-specific dialogs
├── hooks/                          Feature-only hooks (optional)
├── lib/                            Feature-only pure helpers, tested on their own (optional)
├── categories.constants.ts         Feature-only constants (optional)
├── index.ts                        The public surface: exports the screens only
└── *.test.ts / *.test.tsx          Tests sit next to the file they test
```

| File | Its one job |
|---|---|
| `*.api.ts` | Call one endpoint and return typed data. No React, no state. |
| `*.queries.ts` | Wrap API functions in hooks with cache keys and invalidation. |
| `*-screen.tsx` | Compose a full screen: page header, permission checks, the table or form, the four states. |
| `*-table.tsx`, `*.columns.tsx` | Describe the table. No fetching logic beyond calling the query hook. |
| `*-form.tsx` | Fields and layout of the form. Validation comes from the shared Zod schema. |
| `index.ts` | Export only what `app/` needs. Other features must not reach inside. |

**Features do not import from each other's insides.** If two features need the same component, move it to
`components/`. If they need another feature's data, they use that feature's exported query hook.

## How a page file looks

A page is a few lines. All the work is in the feature.

```tsx
// apps/admin/app/(panel)/categories/page.tsx
import { CategoriesScreen } from '@/features/categories';
import { requirePermission } from '@/lib/permissions.server';

/** Categories list. Needs `categories.manage`. */
export default async function CategoriesPage() {
  await requirePermission('categories.manage');
  return <CategoriesScreen />;
}
```

## How to add a new admin screen

Follow these steps in order. Example: adding a "Collections" list and editor.

1. **Plan.** Find the plan step for the screen in [plans/](./plans/README.md). If there is none, add it first.
2. **Contract.** Check that the request and response schemas exist in `@zappyo/validation` and the endpoint is
   listed in [../backend/api-design.md](../backend/api-design.md). If not, that backend step comes first.
3. **Catalogue.** Add the screen to [screens.md](./screens.md): route, purpose, permission, phase.
4. **Route helper.** Add the route to `lib/routes.ts`.
5. **Feature folder.** Create `features/collections/` with the standard file set above.
6. **API functions and hooks.** Write `collections.api.ts`, then `collections.queries.ts`.
7. **Screen.** Build the list with the shared `DataTable` and the form with the shared form building blocks,
   following [conventions.md](./conventions.md) and [ui-ux.md](./ui-ux.md). Build all four states.
8. **Page.** Add `app/(panel)/collections/page.tsx` that calls `requirePermission` and renders the screen.
9. **Sidebar.** Add the item to `lib/navigation.ts` with its permission, so it only shows to allowed users.
10. **Tests.** Write the tests the plan step lists. See [testing.md](./testing.md).
11. **Update kyp.** Tick the plan step, and update [roles-and-permissions.md](./roles-and-permissions.md) if a
    permission now unlocks something new.

## Where does a new admin file go?

| You are adding… | Put it in… |
|---|---|
| A new URL | `app/(panel)/…/page.tsx` (thin) |
| The screen behind that URL | `features/<feature>/components/<name>-screen.tsx` |
| A call to the API | `features/<feature>/api/<feature>.api.ts` |
| A hook that loads or saves data | `features/<feature>/api/<feature>.queries.ts` |
| A component used by one feature | `features/<feature>/components/` |
| A component used by several admin features | `components/<group>/` |
| A component the public site also uses | `packages/ui` |
| A hook used by several features | `hooks/` |
| A sidebar entry | `lib/navigation.ts` |
| A route path | `lib/routes.ts` |
| An environment variable | `lib/env.ts` and the root `.env.example` |
