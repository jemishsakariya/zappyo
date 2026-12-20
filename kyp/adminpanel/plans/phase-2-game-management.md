# Phase 2 — Universal Game Management · Admin panel

| | |
|---|---|
| **Status** | Done (2026-12-19): every step ticked (P2-AD-24 last, 2026-12-15) and the definition of done checked in the phase review (P2-PL-07). The phase as a whole is done with the owner's exceptions: Construct and Unity's decompression fallback are not verified ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14) |
| **Area** | Admin panel |
| **Depends on** | Admin Phase 1 done. Backend Phase 2 (games, builds, upload sessions, processing pipeline, preview tokens, categories, tags, media). `packages/game-adapters` with the hosted HTML5, Unity WebGL and external iframe adapters (frontend Phase 2). |
| **Last updated** | 2026-12-19 |

## Goal

A non-technical admin can create a game, upload a ZIP or folder (or set an external URL), watch it being
processed, preview it privately, fill in its details, publish it, upload a new version, roll back, and hide
it — all without touching code. Categories, tags and the media library are managed from the panel.

## Read first

- [../game-management-flow.md](../game-management-flow.md) — the journey this plan builds, including failure cases
- [../screens.md](../screens.md) — the Catalogue section
- [../conventions.md](../conventions.md), [../ui-ux.md](../ui-ux.md), [../security.md](../security.md)
- [../decisions/AD-0005-uploads-go-from-browser-to-storage.md](../decisions/AD-0005-uploads-go-from-browser-to-storage.md),
  [../decisions/AD-0006-untrusted-game-preview-on-the-game-domain.md](../decisions/AD-0006-untrusted-game-preview-on-the-game-domain.md)
- [../../backend/game-pipeline.md](../../backend/game-pipeline.md), [../../backend/api-design.md](../../backend/api-design.md)
- [../../frontend/game-player.md](../../frontend/game-player.md)
- [../../plans/phase-2-game-management.md](../../plans/phase-2-game-management.md) — the phase overview

## In scope / Out of scope

- **In:** categories, tags, media library and media picker, rich-text editor, upload widgets, sortable
  wrappers, games list, create game, editor tabs Basic / Media / Game configuration / Content / Publication /
  Builds, build detail, preview, activate and rollback, delete builds, trash, duplicate.
- **Out:** SEO tab and game FAQs (Phase 4). Advertising tab (Phase 5). Featured toggle, homepage placement
  and collections (Phase 3). Analytics tab, jobs and storage screens (Phase 7).

## Steps

### Shared building blocks needed in this phase

- [x] **P2-AD-01 — Sortable list and tree wrappers** — Built (2026-12-06)
  - **Do:** Wrap dnd-kit into `SortableList` and `SortableTree` with grip handles, drop indicator, keyboard
    support and "Move up / Move down" fallbacks. Auto-save order with snap-back on failure.
  - **Where:** `components/sortable/`
  - **Depends on:** Phase 1 building blocks.
  - **Done when:** a list and a two-level tree can be reordered with mouse and keyboard.
  - **Tests:** component — keyboard pick up, move and drop; failed save restores the old order; screen-reader
    announcements exist.
  - **Built (2026-12-06):** `components/sortable`: `SortableList` (`onReorder(orderedIds)`) and
    `SortableTree` (`onMove({ id, fromParentId, parentId, orderedIds })`, `maxLevels`), the pure rules in
    `sortable-order.ts`, the save with snap back in `use-saved-order.ts`, the grip and the row. dnd-kit core
    6.3.1, sortable 10.0.0 and utilities 3.2.2 handle the mouse and touch; the keyboard is our own
    ([../decisions/AD-0008-sortable-list-and-tree-on-dnd-kit-core.md](../decisions/AD-0008-sortable-list-and-tree-on-dnd-kit-core.md)).
    The tree takes any number of levels, not two: categories nest three deep (`CATEGORY_MAX_DEPTH`). The
    gallery shows both under "Drag and drop", with a "Fail the next save" switch.
  - **Tests (built):** 37 unit and component tests — the rules 21 (moves within, into and out of parents at
    two and three levels, families kept together, orphans and loops drawn at the top level in their given
    order, the row-menu moves), the list 9 (pick up, move and drop with each announcement and the toast;
    Escape and leaving the grip cancel; dropping in place saves nothing; a failed save snaps back with
    grips `aria-disabled` while saving; Move up and Move down; a reload from the parent; no permission),
    the tree 7 (nest and un-nest with the arrows, a parent moves with its children, the third level and no
    deeper, the row-menu moves, snap back, no permission). Playwright `tests/sortable.spec.ts`, 8 tests
    (mouse drag in the list; keyboard; tree drags right, left and to the third level; a parent dragged up
    and down with its children hidden while dragged; failed save; axe in both themes with a row picked
    up): 96 of 96 passed, four times each in Chromium, Firefox and WebKit. Mutation check: 26 mutations at
    first, 22 caught; of the other four, three are caught now (one target had been mistyped, two by tests
    added since) and one showed that our focus-restoring effect did nothing, because React already puts the
    focus back, so it was removed. The guard against a late drag move: caught on WebKit. The three-level
    change: 8 more, all caught (one after adding the orphan-order test).

- [x] **P2-AD-02 — Image upload widget** — Built (2026-12-06)
  - **Do:** Build the Uppy-based image upload: drop area, required size and format shown first, preview,
    progress, alt-text field. Uses an upload session from the API and a signed URL.
  - **Where:** `components/upload/image-upload.tsx`
  - **Depends on:** backend media upload-session endpoints.
  - **Done when:** an image uploads straight to storage and comes back as a media item with a URL.
  - **Tests:** component — wrong type or too-large file refused before upload with the limit shown; progress
    and failure states; alt text required where the field says so.
  - **Plan change (P2-BE-28):** the limits come from `GET /v1/admin/upload-limits` (`maxMediaBytes` here;
    the archive and folder limits for P2-AD-16), readable with `media.manage` or `builds.upload`. The
    `uploads` settings group itself needs `settings.manage`.
  - **Plan change (P2-AD-02 review):** no Uppy. Uppy 6's S3 plugin creates and completes the multipart
    upload from the browser, while our API creates it and completes it only after checking every part
    and the size (AD-0005, P2-BE-05); Uppy 5 still had hooks for that but has had no release for a year.
    A small upload client of our own (`services/upload-client.ts`) opens the session, signs the parts in
    batches, sends each part to its signed URL with progress, retries a failed part, signs again when a URL
    has expired, completes the session and deletes it on cancel. Decision AD-0009. The widget then waits
    for the media asset to be `READY` (`GET /v1/admin/media/{id}`) and saves the alt text with
    `PATCH /v1/admin/media/{id}`. Also needed: the admin's CSP allows the storage upload origin
    (`STORAGE_PUBLIC_ENDPOINT`, or `STORAGE_ENDPOINT` when empty) in `connect-src` and the media host
    (`STORAGE_MEDIA_PUBLIC_BASE_URL`) in `img-src`; the admin browser tests start the worker, and the
    local and CI storage CORS rule also allows the browser-test origins (`STORAGE_UPLOAD_TEST_ORIGINS`).
    **Tests, added:** unit — the upload client (parts by the session's part size, batches of signed URLs,
    progress, ETags completed in order, retries then failure, re-signing an expired URL, cancel deletes the
    session, API errors passed on); the env and the CSP. Script — the CORS rule with the test origins.
    Browser — a real PNG uploaded through the API to storage, processed by the worker and shown from the
    media host, with axe.
  - **Built (2026-12-06):** `services/upload-client.ts` (AD-0009) and `components/upload/` —
    `image-upload.tsx` (`ImageUpload`: `label`, `minSize`, `shapeHint`, `altTextRequired`, `value`,
    `onChange` with `{ mediaAssetId, url, altText }` or `null`), `image-upload.api.ts` (the upload limits,
    the media asset, its alt text, delete, `uploadImage` with a `MEDIA` session, `waitUntilProcessed`: every
    second, for at most two minutes) and `image-upload.queries.ts` (`mediaKeys`, `useUploadLimits` kept five
    minutes, `useMediaAsset`, `useSaveMediaAltText`). The rules line comes first: "PNG, JPEG, WebP, AVIF
    or GIF, up to 50 MB. At least … px." A wrong type, an empty file, a file over `maxMediaBytes` or more
    than one dropped file is refused with the reason before anything is sent. While sending: a blob preview,
    a progress bar and Cancel; then "Processing the image…". A file the worker cannot read, or an image
    smaller than `minSize`, is refused and deleted from the library; a failed send offers Try again with the
    same file. Leaving the page during an upload asks first (`useUnsavedGuard` now takes its own question)
    and leaving the screen cancels it. The alt text is saved with `PATCH /media/{id}` and the loaded
    `updatedAt` when the field is left; a refused save shows the API's message and reloads the asset.
    Also: `lib/format.ts` (`formatFileSize`, in 1024s like the settings), the admin CSP's media and upload
    origins, `STORAGE_UPLOAD_TEST_ORIGINS` in the storage bootstrap, the worker in the admin Playwright
    servers (status port 4102), a gallery demo that uploads for real, and `@zappyo/test-fixtures` (its
    PNG maker) in the admin tests. The conventions allow this one wait loop (a step of a flow the admin
    can cancel) beside the query-hook polling rule.
    *Later (P2-AD-03):* the media calls and keys moved to `components/media` (`media.api.ts`,
    `media.queries.ts`; the alt text is saved with `useUpdateMediaAsset`).
    *Later (2026-12-16, decision 0028 section 8):* the client's core moved to the shared package
    `@zappyo/upload-client`; `services/upload-client.ts` is now the admin API's adapter for it (AD-0009
    update).
  - **Tests (built):** unit — `services/upload-client.test.ts` 12, `components/upload/image-upload.api.test.ts`
    6, `lib/format.test.ts` 3, `lib/env.test.ts` 14, `lib/security-headers.test.ts` 8,
    `hooks/use-unsaved-guard.test.tsx` 6 (one new), `scripts/src/garage/upload-cors.test.ts` 7. Component —
    `components/upload/image-upload.test.tsx` 29 (rules first; limits loading and Retry; refusals of a
    wrong type, an SVG, a file over the limit, an empty file, two dropped files, with a file exactly at the
    limit taken; progress, processing and the value; Try again with the same file and preview; API and
    unexpected errors; Cancel; leaving the screen; the tab-close question; unreadable, too small and too
    narrow images refused and deleted, exactly the required size taken; slow processing; the alt text
    required on leaving the field, not required unless asked, saved with `updatedAt`, not saved unchanged,
    a refused save; a value the form swaps in; Remove; Replace). The gallery page test lists the new
    section. Playwright `tests/image-upload.spec.ts`, 4 tests (a real PNG through the API to storage,
    processed by the worker, shown from the media host at its real size, alt text saved on the asset, no
    CSP violation; refused files send no session; a 32 px image refused once processed; axe in both
    themes, empty and with an image): 36 of 36 passed, three times each in Chromium, Firefox and WebKit.
    The whole admin browser suite in Chromium: 106 of 106. Mutation check: 31 mutations, 26 caught at
    first; tests added for a too-narrow image, the processed asset kept in the cache, a swapped value and a
    changed guard question, then 30 of 31. The survivor clears the file input so the same file can be
    chosen again: browsers skip the change event for the same file, but test tools always fire it.

- [x] **P2-AD-03 — Media library and media picker** — Built (2026-12-06)
  - **Plan change (P2-AD-02):** `components/upload` already has the media calls and cache keys
    (`mediaKeys`, `useMediaAsset`, `useSaveMediaAltText`, `deleteMediaAsset`) and the `ImageUpload` widget
    for the library's upload button; `features/media` uses them through `components/upload/index.ts` and
    invalidates `mediaKeys.all` after a change.
  - **Do:** Build `/media` (grid, search, type filter, details drawer with alt text and "used in", delete
    unused) and the `MediaField` + picker dialog used inside forms.
  - **Where:** `features/media/`, `components/pickers/media-picker.tsx`, `app/(panel)/media/`
  - **Depends on:** P2-AD-02; backend media endpoints.
  - **Done when:** an uploaded image can be picked in a form; an image in use cannot be deleted and says where
    it is used.
  - **Tests:** component — four states; picker returns the chosen item; delete blocked message for used media;
    picker works with only the host form's permission.
  - **Built (2026-12-06):** the media calls and cache keys moved from `components/upload` to
    `components/media` (`media.api.ts`: list, get, update title and alt text, delete; `media.queries.ts`:
    `mediaKeys`, `useMediaList` keeping the shown page while the next loads, `useMediaAsset`,
    `useUpdateMediaAsset` putting the saved asset in the cache, `useDeleteMediaAsset`; both mark the lists
    stale), because the library, the upload widget and the picker share them and components never import
    features. `components/upload` keeps the upload limits, the upload and the wait. Also in
    `components/media`: `MediaGrid` (a card per file with the thumbnail from the narrowest WebP, the name,
    size and dimensions, the status while not ready; one button per card whose `::after` covers the card,
    so its visible text stays part of its name) and `MediaBrowser` (toolbar with search and the type and
    status filters, the four states, the grid, pagination). `features/media`: `MediaScreen` at `/media`
    (`media.manage`; Catalogue group in the sidebar) with the upload widget, the browser with its state in
    the URL, and `MediaDetailsPanel`, a side panel with the image, a link to the file, the facts, a form
    for the title and alt text (`PATCH` with `updatedAt`, stale-update dialog), where the file is used, and
    Delete with a confirmation only while nothing uses it; a `MEDIA_IN_USE` refusal shows the API's message
    and reloads where it is used. `components/pickers/media-picker.tsx`: `MediaPickerDialog` (ready files
    only, optional `kind`, its own search and filters through the new `useLocalTableState`, "Upload a new
    image" only with `media.manage`, the new upload chosen at once, Cancel and "Use this file") and
    `MediaField` (thumbnail or "No image chosen.", Choose or Change and Remove named after the field, hint
    and error tied to the group, read-only mode; focus goes back to its button when the picker closes).
    `useUrlTableState` now builds on `tableStateOf`, which `useLocalTableState` shares. The status badge
    knows the media statuses. The gallery has a media field demo that lists the real library. The browser
    tests gained `clickUntil` (testing.md) and the role matrix the `/media` rows. The list endpoint takes
    `media.manage`, `games.edit` or `categories.manage` (P2-BE-07), which the roles doc now says.
  - **Tests (built):** unit and component — `components/media/media.api.test.ts` 3,
    `components/media/media.queries.test.tsx` 4, `components/media/media-grid.test.tsx` 4,
    `features/media/components/media-screen.test.tsx` 7 (loading then files, empty, filtered empty with
    Clear filters, error with Try again, filters in the URL, details open and close, an upload opens its
    details and reloads the list), `features/media/components/media-details-panel.test.tsx` 8 (facts and
    link, save with `updatedAt`, load the latest after a stale save, a used file lists its places and has
    no Delete, delete after confirming, a `MEDIA_IN_USE` refusal, a load error),
    `components/pickers/media-picker.test.tsx` 11 (the summary; Choose with its hint; ready files of the
    kind asked, chosen with `aria-pressed`, returned, focus back on Change; Cancel keeps the value; a fresh
    picker each opening; no upload without `media.manage`; a new upload chosen; the empty library; Remove;
    read only; the form error), `hooks/use-local-table-state.test.tsx` 3, the status badge 13, the
    navigation 5 (Media for `media.manage`), the gallery page 2. Admin total: 464. Playwright
    `tests/media.spec.ts`, 5 tests (upload in the library opens the details, title and alt text saved and
    shown in the grid and the URL search, the type filter and Clear filters, no CSP violation; an unused
    image deleted after the confirmation and gone from the API; an image a category uses lists the
    category and offers no Delete; the gallery's media field chooses an image through the picker, focus
    back on Change; axe on the library, the details panel and the picker in both themes) with
    `tests/image-upload.spec.ts`: 81 of 81 passed, three times each in Chromium, Firefox and WebKit. The
    dashboard and role matrix specs (Media shortcut, `/media` and the media list per role): 36 of 36 in
    the three browsers. The whole admin browser suite in Chromium: 111 of 111. Two Firefox flakes found on
    the way were fixed in the tests: a click dropped right after load (`clickUntil`), and a second file
    chooser on the same page (the upload test reloads first). Mutation check: 41 mutations, 34 caught at
    first, one mistyped; two survivors were checks with no effect (the grid's ready check, the picker's
    open check: Radix already unmounts a closed dialog) and were removed; four in the cache code are
    caught by the new queries test, as is the mistyped one: 6 of 6 on the rerun.

- [x] **P2-AD-04 — Rich-text editor and viewer** — Built (2026-12-07)
  - **Do:** Build `RichTextField` on TipTap with the fixed toolbar (headings, bold, italic, lists, link,
    image from the media library, table as an option) and the single sanitised viewer. No raw HTML mode. The
    ESLint rule that forbids `dangerouslySetInnerHTML` already exists (`packages/config/eslint/react.js`):
    add the viewer file to its allowed list and nothing else. Load TipTap lazily.
  - **Where:** `components/rich-text/`
  - **Depends on:** P2-AD-03
  - **Done when:** content written in the editor round-trips through the API and renders in the viewer.
  - **Tests:** component — pasted script tags and event-handler attributes never reach the DOM; link dialog
    refuses non-http(s) addresses; toolbar is keyboard reachable.
  - **Plan change (P2-AD-03):** the toolbar's image button opens `MediaPickerDialog` from
    `components/pickers/media-picker.tsx` with `kind="IMAGE"`; its `onPick` gives a `MediaAssetSummary`
    (`id`, `url`, `altText`, size). Pass `returnFocusTo` so focus goes back to the toolbar button.
  - **Plan change (while building):** the link dialog accepts what the server keeps, not only http(s): a
    web address, a `mailto:` link or a path on our site (`/games/…`); `javascript:`, `data:`, `ftp:`, `//host`
    and the like are refused. The rules now live once in `@zappyo/validation` for the server, the editor and
    the viewer (AD-0010). Tab moves between list items and table cells, so Escape moves from the text to
    the toolbar (no keyboard trap).
  - **Built (2026-12-07):** the rich-text rules moved into `packages/validation/src/rich-text/rich-text-rules.ts`
    (allowed tags and attributes, tags removed with their content, `parseRichTextLink`,
    `isRichTextImageSource`, `isRichTextNumber`; `URL` is declared for that file, as the package is built
    without DOM or Node types); the API sanitiser (`apps/api/src/common/html/sanitize.ts`) imports them
    with no change of behaviour. `apps/admin/components/rich-text/`: `RichTextField` (label, hint or error,
    `required`, `readOnly`, `tables`; the editor loads with `next/dynamic`, `ssr: false`, behind a
    skeleton), `RichTextEditor` (TipTap 3.35 with `injectCSS: false` for the CSP and `immediatelyRender:
    false`; a named multi-line text box with the field's state; the value is the HTML without trailing
    empty paragraphs, '' when empty; a value set by the form shows without a change event; Escape moves
    to the toolbar, with a hidden hint), `rich-text-extensions.ts` (StarterKit with headings 2–4 and its
    link off; our link keeps only `href`, cleaned by the shared rule, and `title`, with no `target` or
    `rel`; our image is read from pasted HTML only when it is a media library file; `TableKit` only with
    `tables`), `RichTextToolbar` (one tab stop, arrow keys, Home and End; `aria-pressed` on the toggles),
    `LinkDialog` (refuses with a message, Remove link, focus back to the Link button), and the image button
    on `MediaPickerDialog` with `kind="IMAGE"` (alt text, width and height from the file).
    `RichTextViewer` cleans with DOMPurify 3.5 (`sanitize-rich-text.ts`: the shared rules, a per-tag hook,
    `rel="noopener noreferrer"` on web links, images that fail the rule removed) and renders nothing on the
    server, where `sanitizeRichText` throws. It gets the media base URL from the new
    `components/providers/panel-config.tsx`, filled from `STORAGE_MEDIA_PUBLIC_BASE_URL` in the panel
    layout (`AdminEnv.mediaBaseUrl`). The ESLint `dangerouslySetInnerHTML` rule allows
    `rich-text-viewer.tsx`, and its test helper now fails on a parse error. `styles/globals.css` styles
    `.rich-text` and holds the ProseMirror rules TipTap no longer injects. The gallery shows the editor, a
    live preview in the viewer and the HTML as text. Catalogue: `@tiptap/react`, `@tiptap/pm`,
    `@tiptap/starter-kit`, `@tiptap/extension-image`, `@tiptap/extension-link`, `@tiptap/extension-table`
    3.35.1 and `dompurify` 3.5.1 (`pnpm audit --prod`: no known vulnerabilities). Decision
    [AD-0010](../decisions/AD-0010-tiptap-editor-and-dompurify-viewer-on-shared-rules.md). The browser
    tests' `AxeBuilder` now waits for the streamed `<title>`, and the media upload helpers moved to
    `tests/support/media-library.ts`.
  - **Tests (built):** unit — `packages/validation/src/rich-text/rich-text-rules.test.ts` 30; the API
    sanitiser's 36 pass unchanged; `lib/env.test.ts` 14 (the media base URL); ESLint config 29 (the viewer
    may use `dangerouslySetInnerHTML`). Component — `components/rich-text/sanitize-rich-text.test.ts` 24
    (attacks: scripts, event attributes, styles, frames, forms, SVG, `javascript:`, `data:` and `//host`
    links, foreign and `data:` images, `..`, attributes of other tags, form fields with their text; allowed
    content kept; refuses to run without a browser), `rich-text-editor.test.tsx` 22 (the value and ''
    when empty; pasted scripts, event attributes, frames, styles, foreign images and `target` never reach
    the page or the value; one tab stop with arrows, Home and End, the clicked button becomes the stop;
    Escape from a table cell to the toolbar; formatting with `aria-pressed`; no table button or pasted
    table without `tables`; six refused link addresses, the message cleared on typing; three saved ones
    with focus back on Link; edit and remove a link; a pasted link keeps its title; the picked image with
    alt text and size; a value from the form without a change event; read only; lock and unlock without a
    change), `rich-text-field.test.tsx` 5 (named by the label, described by the hint and the Escape hint;
    no hint paragraph without a hint; the HTML saved through `AppForm`; the schema error tied to the text
    box; read only), `rich-text-viewer.test.tsx` 3 (allowed HTML shown; attacks cleaned, web links get
    `rel`; nothing on the server), the gallery page 2. Admin total: 518 (`pnpm check`: 55 of 55 tasks).
    Playwright `tests/rich-text.spec.ts`, 4 tests: text written with the toolbar and keyboard (heading,
    bold, list, a web link and a site link through the dialog, a library image through the picker) is
    saved as a category description through the API and comes back the same, apart from the `rel` the
    server adds and `<img … />`; the viewer shows it with the image loaded and no CSP violation; pasted
    attacks never run (no dialog) or reach the value, and the browser reports only its refusal of the
    pasted handlers and style; the toolbar's keyboard use and Escape from a table; axe on the editor, the
    viewer and the link dialog with its error in both themes. With the gallery spec: 99 of 99, three times
    each in Chromium, Firefox and WebKit. The media, gallery, accessibility, security-header and upload
    specs: 107 of 108 in the three browsers, the one failure a Firefox `document-title` report before the
    streamed title, fixed in `AxeBuilder` (media spec 15 of 15 in Firefox after it). The whole admin browser
    suite in Chromium: 115 of 115. Mutation check: 57 mutations; the first run was misleading because one
    editor test depended on the order of the tests (TipTap focuses a frame later), which was fixed. Rerun:
    47 of 56 caught; four survivors were code with no effect and were removed (the link's `target` and
    `rel` overrides, the empty check before trimming, a second trim in the link dialog, the field's error
    check before the hint), and new tests catch the rest (pasted tables without `tables`, locking, the
    message cleared on typing, attributes of other tags, form fields, no browser, a link's title, no hint):
    the final set of 53 is caught in full.

### Categories and tags

- [x] **P2-AD-05 — Categories tree** — Built (2026-12-07)
  - **Do:** Build `/categories` as a tree with drag to reorder and to nest, showing visibility, featured flag
    and game count. Row actions: edit, show/hide, feature, merge, delete.
  - **Where:** `features/categories/`, `app/(panel)/categories/`
  - **Depends on:** P2-AD-01; backend categories endpoints.
  - **Done when:** order and nesting changes are saved and survive a reload.
  - **Tests:** component — four states; reorder calls the API with the new order; hide/show toggles; gated by
    `categories.manage`.
  - **Plan change (P2-AD-01):** use `SortableTree` with `maxLevels={CATEGORY_MAX_DEPTH}` (three). Its
    `onMove` gives `{ id, fromParentId, parentId, orderedIds }`: when `parentId !== fromParentId`, first
    `PATCH /v1/admin/categories/{id}` with `{ parentId, updatedAt }`, then `PUT /v1/admin/categories/order`
    with `{ parentId, orderedIds }` (the complete list of that parent's children). Return the promise so a
    failure snaps the tree back; after a failed `PUT` that followed a `PATCH`, reload the tree, because the
    parent change was saved. Put `moveUp`, `moveDown`, `moveInto` and `moveOut` in the row menu.
  - **Plan change (while building):** the row actions that need a form or a dialog — edit (and a **New
    category** button), merge and delete — are added with the steps that build them (P2-AD-06, P2-AD-07),
    so the menu never offers an action that goes nowhere. After any failed move or change the tree loads
    again, not only after a `PUT` that followed a `PATCH`: an order is refused when the tree on the screen
    is out of date ("List every subcategory of this parent exactly once"), and the reload brings it up to
    date.
  - **Built (2026-12-07):** `features/categories/` with `api/categories.api.ts` (`listCategories`,
    `updateCategory`, `reorderCategories`; the tree is read and returned as a list of `AdminCategory` in
    tree order), `api/categories.queries.ts` (`categoryKeys`, `useCategoryTree`, `useUpdateCategory` — the
    saved category replaces its row, a failure reloads the tree — and `useMoveCategory` — `PATCH` the new
    parent with the loaded `updatedAt` only when the parent changes, then `PUT` the order, put the returned
    tree in the cache; on any failure reload the tree and reject so the tree snaps back with the error),
    `components/categories-screen.tsx` (page header, loading skeleton, load error with Try again, empty
    state, and `SortableTree` with `maxLevels={CATEGORY_MAX_DEPTH}`, locked while a change saves; success
    and error toasts for show, hide, feature and stop featuring) and `components/category-row.tsx` (name and
    `/slug`, a Featured mark, a Visible or Hidden badge, "12 games, 9 published", and the row menu: Hide or
    Show, Feature or Stop featuring, then the moves the tree allows from that row). The page
    `app/(panel)/categories/page.tsx` asks for `categories.manage`. `routes.categories()`; a **Categories**
    item in the sidebar's Catalogue group and on the dashboard; `visibility` looks (Visible, Hidden) in the
    status badge map (ui-ux.md section 6). The categories screen sits in the role matrix.
  - **Tests (built):** unit — `api/categories.api.test.ts` 3 (paths, methods and the tree schema);
    `lib/navigation.test.ts` (Categories for `categories.manage`). Component —
    `components/categories-screen.test.tsx` 12: loading, then the tree with visibility, the featured mark,
    game counts and slugs; empty; load error and Try again; a sibling reorder is one `PUT` with the new
    order and the returned tree is shown; a new parent is `PATCH` (with the loaded `updatedAt`) then `PUT`;
    a failed `PUT` after a `PATCH` snaps back and reloads; a refused `PATCH` sends no order, snaps back and
    reloads; the menu offers only the moves the row can make and **Move under the category above** saves;
    hide and show; feature and stop featuring; a refused change reports the error and reloads; the game
    count text. `app/(panel)/categories/page.test.tsx` 2: gated by `categories.manage` before anything is
    drawn. Admin total: 535 (`pnpm check`: 55 of 55 tasks); the new files pass three shuffled runs.
    Playwright `tests/categories.spec.ts`, 3 tests, each on its own categories made through the API:
    a keyboard reorder and a keyboard nest to the third level are still there after a reload; the row menu
    moves a category out of its group, hides it and features it, all still there after a reload; axe on the
    tree. 27 of 27, three times each in Chromium, Firefox and WebKit. A first Firefox run failed when the
    test moved a category to the top level while other tests were adding top-level categories: the API
    rightly refused the out-of-date order and the screen snapped back and reloaded, so the test now moves
    only inside its own group. The role matrix (with `/categories` and `GET /v1/admin/categories`) and the
    dashboard spec (five shortcuts) pass in the three browsers; the whole admin browser suite in Chromium
    116 of 118 before the dashboard spec was updated, then that spec 9 of 9. Mutation check: 37 mutations;
    36 caught at first, the survivor (the returned tree not put in the cache) caught by the reorder test
    once its returned tree holds a category added meanwhile: 37 of 37.

- [x] **P2-AD-06 — Category form** — Built (2026-12-07)
  - **Do:** Build the create/edit form: name, slug, parent, icon, banner, description, visibility, featured.
    Slug follows the name until edited.
  - **Where:** `features/categories/components/category-form.tsx`, `app/(panel)/categories/[categoryId]/`
  - **Depends on:** P2-AD-03, P2-AD-05
  - **Done when:** a category can be created, edited and placed under a parent; a duplicate slug shows a field error.
  - **Tests:** component — schema errors, duplicate slug from the server, a category cannot be its own parent
    or child of its descendant.
  - **Plan change (P2-AD-03):** icon and banner use `MediaField` (`kind="IMAGE"`), which shows and returns
    a `MediaAssetSummary`. The admin category resource has only `iconMediaId` and `bannerMediaId`, and
    `GET /v1/admin/media/{id}` needs `media.manage`, which a category editor may not have. So this step
    also adds `icon` and `banner` (`MediaAssetSummary` or `null`) to the admin category resource, as games
    already have for their media, with an API test; the form sends the ids.
  - **Plan change (P2-AD-04):** the description is a `RichTextField` (no tables) from `components/rich-text`;
    it gives '' when empty, which the schema's default already allows. Show it elsewhere only with
    `RichTextViewer`.
  - **Plan change (P2-AD-05):** add **Edit** to the row menu of `components/category-row.tsx` (a link to
    a new `routes.category(id)`) and a **New category** button in the page header of `categories-screen.tsx`, and
    give the empty state that button. Add the `useCategory` and `useSaveCategory` hooks to
    `api/categories.queries.ts` next to `categoryKeys`; after saving, invalidate `categoryKeys.tree()`.
  - **Plan change (while building):** one save hook was not enough: `useCreateCategory` (the new
    category goes in its detail cache, the tree loads again) and the existing `useUpdateCategory` (the
    detail cache gets the saved category; the tree row is replaced in place, or the tree loads again when
    the parent changed). An edit sends `parentId` only when it changed, because a sent parent moves the
    category to the end of that parent's list. Images go through a new shared `MediaFormField`, and
    `conflictAsFieldError` takes the conflict code (`SLUG_TAKEN` here). The browser tests share one
    database and never deleted their categories, so locally they reached the API's 500-category limit and
    every create failed with `422`: `tests/support/categories.ts` now creates test categories and deletes
    them after each test, and the specs that make categories use it (tree, form, media, rich text).
  - **Built (2026-12-07):** API — the admin category resource gains `icon` and `banner` media summaries
    (backend P2-BE-03 note). Shared — `components/form/media-form-field.tsx` (`MediaFormField`: `MediaField`
    in a form, the value a `MediaAssetSummary` or `null`; choosing or removing marks the field touched);
    `readableValue` shows a chosen image as "Image: <alt text>" in the stale-update dialog;
    `conflictAsFieldError(error, field, code)`. `routes.newCategory()` and `routes.category(id)`.
    Feature — `api/categories.api.ts` `getCategory` and `createCategory`; `api/categories.queries.ts`
    `categoryKeys.detail`, `useCategory`, `useFetchLatestCategory`, `useCreateCategory`;
    `lib/parent-options.ts` (renamed `lib/category-choices.ts` in P2-AD-07) (`subtreeIds`, `subtreeLevels`, `categoryPath`, `parentOptions`: never the
    category or its subcategories, and only where it and its subcategories fit in three levels, each shown
    as "Action / Shooter"); `components/category-form.tsx` (`CategoryFormSchema` from the shared create
    schema; sections Details — name, slug following the name with `/category/` before it, parent,
    description — Images — icon, banner — and On the website — shown, featured; create opens the new
    category, edit saves with the loaded `updatedAt` and offers Reload latest after a stale update);
    `components/category-form-screen.tsx` (`NewCategoryScreen`; `EditCategoryScreen` with loading, a
    "does not exist" header for a missing or malformed id, load error with Try again, and the name, slug
    and a Visible or Hidden badge in the header). The tree's row menu starts with **Edit**, and the page
    header and the empty state have a **New category** link. Pages `app/(panel)/categories/new/page.tsx`
    and `app/(panel)/categories/[categoryId]/page.tsx` ask for `categories.manage`, with breadcrumbs.
  - **Tests (built):** API integration — the icon and banner summaries on create, read, the tree and a change,
    `null` without them (categories 20, media 7: 27 of 27). Unit — `lib/parent-options.test.ts` 6 (the
    subtree, its levels, the path, no self or subcategory as parent, nothing that would go past three
    levels, every category above the last level for a new one); `components/form/form-helpers.test.ts`
    3 more (an image as "Image: <alt>" or "An image"; another conflict code); `api/categories.api.test.ts`
    4 (one more: read one, create one). Component — `components/form/media-form-field.test.tsx` 1 (the
    chosen file shows; removing it shows the schema error at once and marks the form changed);
    `components/category-form-screen.test.tsx` 13: the slug follows the name, field errors, create sends
    the body and opens the new category; a slug that is not a slug is refused before sending; a slug
    another category uses shows on the slug field (create and edit); parents by path; the parents fail to
    load and Try again; the edit form never offers the category or its subcategories; a save sends the
    loaded `updatedAt` and the parent only when it changed; a removed icon is sent as `null`; a missing
    category; a load error with Try again, then a Hidden badge; after a stale update **Load the latest
    version** refills the form; a newer version arriving in the background does not change the
    `updatedAt` the save sends. `categories-screen.test.tsx` 12 (the menu with Edit, two New
    category links in the empty state); page tests 6 (both new pages gated by `categories.manage` before
    anything is drawn). Admin total: 564 (`pnpm check`: 55 of 55 tasks); the new and changed
    test files pass three shuffled runs. Playwright `tests/category-form.spec.ts`, 3 tests: a
    category made under a parent with an icon from the library, a description and Featured shows under
    its parent in the tree, is edited from the row menu, and keeps the change, icon, description and
    parent after a reload; a taken slug shows on the slug field; axe on the empty and the filled form.
    Three times each in Chromium, Firefox and WebKit with the rich-text spec: 63 of 63; the tree spec
    three times in each: 27 of 27; tree, form, media, rich text and the role matrix once in each: 71 of 72,
    the one failure a key Firefox lost while the rich-text spec typed into the editor at full speed
    (P2-AD-04's test, twice in a row), now typed with `typeInEditor` (testing.md); the whole admin browser
    suite in Chromium: 121 of 121, with no category left behind. `/categories/new` joined the role matrix:
    it and the form spec in the three browsers, 36 of 36. Mutation check: 31 mutations (form, screen,
    parent options, `MediaFormField`, helpers, API calls, the API mapper); 25 caught at first. The six
    survivors (a later save sending the cached instead of the loaded `updatedAt`, Reload latest not
    refilling the form, the header badge always Visible, `MediaFormField` without its touch or its error,
    create sent with the wrong method) are caught by the tests added for them: 31 of 31.

- [x] **P2-AD-07 — Delete and merge categories** — Built (2026-12-07)
  - **Do:** Delete with confirm. If the category has games or children, show the reason and offer "Move games
    to…" or Merge. Merge dialog: pick the target, show what will move, typed confirmation.
  - **Where:** `features/categories/components/`
  - **Depends on:** P2-AD-05; backend merge endpoint.
  - **Done when:** merging A into B moves A's games to B and removes A; deleting a category with games is
    refused with a helpful path forward.
  - **Tests:** component — blocked-delete message; merge requires typed confirmation; end-to-end — merge keeps
    every game reachable under the target.
  - **Plan change (P2-AD-05):** add **Merge…** and **Delete…** (destructive) to the row menu of
    `components/category-row.tsx`, and reload `categoryKeys.tree()` after either. The row already shows
    `allGamesCount`, which tells the admin when a delete will need a target.
  - **Plan change (P2-AD-06):** the row menu now starts with **Edit**; put **Merge…** and **Delete…** last.
    `categories.api.ts` has `getCategory` and `createCategory`, and `categories.queries.ts` has
    `categoryKeys.detail(id)`; after a merge or delete, remove the source's detail from the cache too. The
    form's `parentOptions(tree, editedId)` (`lib/parent-options.ts`, with `categoryPath` for "Action /
    Shooter") gives a merge or move target list; a merge target is any other category (the API refuses
    the source's own subcategories with `CATEGORY_CYCLE`). Browser tests make their categories with
    `createTestCategory` from `tests/support/categories.ts` and delete them after each test.
  - **Plan change (while building):** shared pieces grew for this. `ConfirmDialog` takes `children` (the
    fields the action needs) and `confirmDisabled`, and `fallbackFocusTo` for when the button that opened it
    is gone; `RowAction.onSelect` receives that button (`opener`), so a row's own dialog can give focus back
    to it; `PageHeader` takes `headingRef`, which makes the `h1` focusable. Only the merge asks for the
    name typed, as conventions.md section 4 asks for merges; a delete is soft, and its games go to a
    category the admin picks. `lib/parent-options.ts` became `lib/category-choices.ts`, with
    `childCount` and `receivingOptions` beside the parent choices.
  - **Built (2026-12-07):** `api/categories.api.ts` `deleteCategory(id, targetCategoryId)` (the target as the
    query parameter, left out when `null`) and `mergeCategory(id, { targetCategoryId })`;
    `api/categories.queries.ts` `useDeleteCategory` and `useMergeCategory` (the source's detail leaves the
    cache, a merge puts the returned target there, and the tree loads again after success or refusal);
    `components/receiving-category-select.tsx` (every other category by path, never the source or its
    subcategories); `components/delete-category-dialog.tsx` (no games: a plain confirm; games: "Move its
    games to" must be chosen; subcategories: the reason, no field and no confirm) and
    `components/merge-category-dialog.tsx` (the target, then "3 games move to 'Shooter' (a game already
    there is kept once). 'Puzzle' is deleted.", and the category's name typed). **Merge into another
    category…** and **Delete…** close the row menu after a divider in the danger colour. The dialog reads
    the category from the tree as loaded, so after a refusal (`CATEGORY_HAS_GAMES`,
    `CATEGORY_HAS_CHILDREN`) the reason shows and the dialog follows the reloaded counts. Success toasts:
    "Puzzle deleted; its games moved to Racing", "Puzzle merged into Shooter". Focus goes back to the row's
    menu button on Cancel and to the page heading after a delete or merge.
  - **Tests (built):** unit — `lib/category-choices.test.ts` 8 (2 more: direct subcategories counted; the
    receiving categories never hold the source or its subcategories); `api/categories.api.test.ts` 6 (delete
    with and without a target, merge). Component — `components/category-removal.test.tsx` 13: a plain delete
    asks first, deletes, reloads the tree and toasts; a delete with games lists every other category by path
    and confirms only once one is chosen, sending it; even one game asks; subcategories block the delete
    (with and without games: no field, confirm off); the deleted category leaves the cache and focus goes to
    the heading; a refused delete shows the API reason and the dialog follows the reloaded tree (now with
    games, it asks where they go); Cancel gives focus back to the row menu; a merge shows what moves, needs
    the target and the typed name, and merges; the target goes in the cache and the source leaves it; a
    merge refused because of a new subcategory turns blocked; no games to move says so; subcategories block
    a merge. `categories-screen.test.tsx` 12 (merge and delete last, in the danger colour);
    `confirm-dialog.test.tsx` 10 (2 more: fields with `confirmDisabled`, also against a submitted form; the
    fallback takes focus when the opener is gone); `data-table.test.tsx` (an action gets the menu button
    it was chosen from). Admin total: 583 (`pnpm check`: 55 of 55 tasks); the changed test files pass three
    shuffled runs. Playwright `tests/category-removal.spec.ts`, 3 tests on their own categories and games
    made through the API (`tests/support/games.ts`): a merge with a game only in the source and one in both
    leaves each game in the target once, as its primary category, and the source gone after a reload; a
    delete with a game moves it to the chosen category; axe on the filled merge dialog. Three times each in
    Chromium, Firefox and WebKit with the tree spec: 54 of 54 before the focus fallback; after it, the
    removal spec three times in each: 27 of 27; the whole admin browser suite in Chromium: 124 of 124, with no
    category or game left behind. Mutation check: 36 mutations (dialogs, select, row, screen, choices,
    hooks, API calls, `ConfirmDialog`, `DataTable`, `PageHeader`); 25 of the first 33 caught at first. The
    survivors (a single game not asking, the subcategory rule hidden behind the games rule in both
    dialogs, merge not in the danger group, the cache left alone after delete and merge, a gone opener,
    the opener not passed by `DataTable`) and one more (the receiving field shown despite subcategories)
    are caught by the tests added for them: 36 of 36.

- [x] **P2-AD-08 — Tags** — Built (2026-12-07)
  - **Do:** Build `/tags`: table with game counts, create and edit in a dialog, merge duplicates, delete.
  - **Where:** `features/tags/`, `app/(panel)/tags/`
  - **Depends on:** Phase 1 building blocks; backend tags endpoints.
  - **Done when:** tags can be created, renamed, merged and deleted.
  - **Tests:** component — four states, duplicate name error, merge confirmation.
  - **Plan change (P2-AD-07):** the merge dialog can follow `components/merge-category-dialog.tsx`:
    `ConfirmDialog` with the target select as `children`, `confirmDisabled` until one is chosen, typed
    confirmation, `returnFocusTo` from `RowAction.onSelect(opener)` and `fallbackFocusTo` on the page
    heading (`PageHeader` `headingRef`). Browser tests that need games make them with
    `tests/support/games.ts`.
  - **Built (2026-12-07):** `/tags` (`app/(panel)/tags/page.tsx`, gated by `tags.manage`) shows
    `features/tags/components/tags-screen.tsx`: a `DataTable` with the URL state of `ListTagsQuerySchema`
    (search by name or slug; sort by name, published games or created date), the name a button that opens
    the edit dialog, its `/tag/<slug>` address, a Visible/Hidden badge, the published games and the created
    date. `tag-dialog.tsx` creates and edits in a dialog with the usual form (name, slug that follows the name
    until edited, description, shown on the website); a taken slug lands on the slug field; the save sends
    the `updatedAt` of the version the dialog opened with, and a stale save reloads the page of tags and opens
    the dialog afresh on the latest version. Closing with unsaved changes asks first. `merge-tag-dialog.tsx`
    finds the target with a search in the dialog (debounced by `SEARCH_DEBOUNCE_MS`, `pageSize` 11, never the
    tag itself, "More tags match" from `meta.total`), keeps the confirm off until a tag is chosen and the name
    typed, and says what happens to the games. Delete is a row action with `DataTable`'s confirm. Focus goes
    back to the opener, or to the page heading when its row is gone: `DataTable` gained `fallbackFocusTo`
    for its confirm dialogs, and the columns are built once (`useMemo`) so the name button keeps focus.
    `routes.tags()`; a Tags item under Catalogue (after Categories) and its dashboard shortcut;
    `tests/support/tags.ts`; `createTestGame` takes `tagIds`.
  - **Tests (built):** component — `tags-screen.test.tsx` (20): the four states (loading, error with the
    request id, empty with New tag, rows) plus no-match search and sort; create with a slug from the name,
    focus back to New tag; a taken slug on the slug field with the dialog open; edit from the name with the
    loaded `updatedAt` and focus back; focus to the heading when the saved tag left the page; the stale
    reload; a background refetch not changing the version saved against; asking before closing a changed
    dialog; merge (search, the source never offered, typed name and choice both needed, the call, toast and
    focus to the heading), "no other tag matches", ten shown of more, a refused merge; the row menu order and
    danger style; delete with focus to the heading. `tags.api.test.ts` (3), the page test (2), the navigation
    test (Tags to `tags.manage`, its place after Categories), a `DataTable` test for `fallbackFocusTo`.
    `pnpm check` 55 of 55 (admin 606 tests); each new test file three times in shuffled order. Browser —
    `tests/tags.spec.ts` (4): create, a refused taken slug, rename and reload; merge giving each game the
    target once; delete taking the tag off its game, with focus on the heading; axe on the table, the edit
    dialog and the filled merge dialog. Three times each in Chromium, Firefox and WebKit: 36 of 36; again
    after the last change with the dashboard spec: 21 of 21; the whole admin browser suite in Chromium:
    128 of 128 (role matrix rows `/tags` and `GET /api/v1/admin/tags`, the dashboard's sixth shortcut), with
    no tag, category or game left behind. Mutation check: 43 mutations (screen, both dialogs, columns, query
    hooks, API calls, page gate, navigation, `DataTable`); 34 caught at first. The survivors (merge not in
    the danger group, a stale reload without fetching, the new-tag dialog not returning focus, "more match"
    and the ten-row limit when eleven others fill the page, the confirm on with only the name typed, saving
    against a newer background version, the description not sent) are caught by the tests added for them;
    one more was equivalent (`loadedAt === null` when `tag` is set), so the dialog now keeps the tag it
    opened with instead: 43 of 43.

### Games list and creation

- [x] **P2-AD-09 — Games list** — Built (2026-12-07)
  - **Do:** Build `/games` with columns: icon, title, type, categories, developer, active build version,
    processing status, publication status, plays, created, updated, row actions. Filters: status, type,
    category, processing status. Search. Bulk actions: publish, hide, archive, delete — each gated.
  - **Where:** `features/games/`, `app/(panel)/games/page.tsx`
  - **Depends on:** Phase 1 `DataTable`; backend games list endpoint.
  - **Done when:** the list filters, sorts and pages on the server with state in the URL.
  - **Tests:** component — four states, filter chips, bulk bar shows only allowed actions; end-to-end —
    filter, open a game, press Back, and the same filtered page returns.
  - **Plan change (P2-BE-24):** the bulk bar calls `POST /v1/admin/games/bulk` with `action` and up to 100
    `gameIds`. Gate each button by the permission of its one-game route: publish, hide (`UNPUBLISH`) and
    archive need `games.publish`, delete `games.delete`, set category (`SET_CATEGORY`, which adds the
    category and makes it primary) `games.edit`. The answer is `200` with a result per game; show how many
    succeeded and list each failed game with its error message (for `GAME_NOT_READY`, `error.details.missing`
    names what is missing), and refresh the list. The manual order is `PUT /v1/admin/games/order` with the
    whole ranked list (up to 500): the games it lists come first, every other game after them. So reorder on
    the list sorted by `sortOrder` (drag, plus Move up / Move down), sending the shown rows in their new
    order, not one game's position from the Publication tab.
  - **Plan change (P2-AD-01):** the manual-order view uses `SortableList` (drag, keyboard and its Move up /
    Move down controls), and `onReorder` sends the shown rows to `PUT /v1/admin/games/order`.
  - **Plan change (P2-AD-08):** pass the page heading (`PageHeader` `headingRef`) to `DataTable` as
    `fallbackFocusTo`, so focus has somewhere to go after a row's delete removes it. Build the columns once
    (`useMemo`) when a cell holds a button that opens a dialog, or the cell is drawn again and the button
    loses focus. Browser tests that need tagged games pass `tagIds` to `createTestGame`.
  - **Built (2026-12-07):** `/games` (`games.view`) with `GamesScreen`: the table (`GAME_COLUMNS`: icon,
    title with its address and a link to `routes.game(id)`, status with "Disabled", type, primary category,
    developer, active build, newest build, plays, created, updated; sorts by title, plays, created and
    updated), filters for status, type, category (each by its path, shown once the category tree loads) and
    newest build, and the search, all in the URL. The bulk bar offers publish, hide and archive
    (`games.publish`) and delete (`games.delete`), archive and delete in the danger colour; all done is a
    toast ("2 games hidden"), anything refused opens `BulkResultsDialog` ("1 of 3 games published", each
    refused game with its reason and, for `GAME_NOT_READY`, what is missing), and focus then goes to the page
    heading. "Change the order" (`games.edit`) swaps the table for `GameOrderEditor`: the first 100 games by
    `sortOrder` in a `SortableList` with Move up / Move down, each move sending the shown list to
    `PUT /games/order`. Plan changes: the category column shows the primary category (the list gives only
    that one); set category is left for P2-AD-12's category picker; the API category tree is read with
    `games.view` too (P2-BE-03 note), and list rows gain `createdAt` (P2-BE-09 note); `useUrlTableState`
    counts a filter as set only when it differs from its schema default (`deleted=exclude`). Games item first
    under Catalogue, and its dashboard shortcut for every role.
  - **Tests (built):** component — `games-screen.test.tsx` (17): loading then every column, the error state
    with the request id, the empty state; filters and chips from the URL, category paths and type and build
    labels, a new request per filter with the shown rows kept while it loads; sort by plays and title; no
    category filter while the tree fails; row Open; bulk buttons by permission (publish only, delete only,
    view only) with the danger colour; hide with a confirm, the toast and a reload; a partial publish listing
    each reason, focus to the heading after Done; delete with focus to the heading; the order (gated by
    `games.edit`, focus to its heading, the first 100 by `sortOrder`, a move saving the whole list and
    reloading, the error state and Try again, "the first 100 of 101", a failed save snapping back).
    `game-labels.test.ts` (4), `bulk-actions.test.ts` (3), `games.api.test.ts` (3), the page test (2), the
    routes, navigation and table-state hook tests, the welcome screen's Games shortcut. API — the category
    tree for a `games.view` admin and for a `categories.manage` admin (categories: 22 integration tests),
    `createdAt` in the list (games: 11). `pnpm check` 55 of 55 (admin 638 tests); the new and changed admin
    test files three times in shuffled order (146 of 146 each). Browser — `tests/games.spec.ts` (3): filter
    in the URL, open a game and Back to the same filtered page; a bulk publish of drafts not ready showing
    the results dialog with "Missing:", focus on the heading and the games still drafts; axe on the filtered
    table and the dialog. Three times each in Chromium, Firefox and WebKit: 27 of 27. The whole admin
    browser suite in Chromium: 131 of 131 (role matrix: `/games`, the game list and the category tree for
    every role; the dashboard's Games shortcut). No tag or category left behind. Mutation check: 82
    mutations (screen, columns, labels, bulk actions, results dialog, order editor, query hooks, API calls,
    page gate, navigation, routes, the filter-default rule, the API tree permission and route, the mapper's
    `createdAt`); 73 caught at first. The survivors (focus after a bulk delete, the danger colour, the icon's
    empty alt, the title sort, Try again in the order editor, keeping rows while loading, reloading after an
    order save, a cache key per filter, the tree route open to `categories.manage` alone) are caught by the
    tests added for them: 82 of 82.

- [x] **P2-AD-10 — Create game** — Built (2026-12-12)
  - **Do:** Build `/games/new`: title, slug, integration method with one line of help each. On success open
    the editor on the Builds tab (or Game configuration for an external URL).
  - **Where:** `features/games/components/create-game-form.tsx`, `app/(panel)/games/new/`
  - **Depends on:** P2-AD-09; backend create endpoint.
  - **Done when:** a draft game is created and the editor opens.
  - **Tests:** component — duplicate slug error with suggestion; method choice decides the landing tab.
  - **Plan change (P2-AD-09):** put a "New game" button (`games.create`) in the `/games` page header next to
    Change the order, and the empty state's action. The table's title links and row Open go to
    `routes.game(id)` (`/games/<id>`), which is a not-found page until P2-AD-11.
  - **Built (2026-12-12):** `NewGameScreen` in `create-game-form.tsx` at `/games/new` (`games.create`):
    title, slug (`SlugField`, following the title until edited, shown after `/games/`) and "How the game is
    added" as a new `RadioField` in `components/form` (each choice named by its label, its line of help as
    the description; ZIP upload chosen first). `CreateGameFormSchema` is the create body with the slug
    required. On `409 SLUG_TAKEN` the form reads the games whose slug holds the taken one
    (`findGameSlugs`: `GET /games?q=…&pageSize=100`, the bin left out) and puts "… Try "car-racing-3"." on
    the slug field (`suggestSlug`: the first free `-2`, `-3`…, cut to stay within 80 characters); if they
    cannot be read, the field says only that the slug is taken. The API sends no
    suggestion, so this is the admin's (plan change). A created game opens on
    `routes.gameTab(id, landingTab(method))`: `builds` for ZIP, folder and custom, `configuration` for an
    external URL (both not-found pages until P2-AD-11). New game (`games.create`) is in the `/games` header
    (hidden while the order is shown) and the empty state. `routes.newGame()`, `routes.gameTab()` and the
    `GameEditorTab` type; `sampleAdminGame` for tests; `trackTestGame` for browser tests that create games
    in the form.
  - **Tests (built):** component — `create-game-form.test.tsx` (10): the slug from the title after
    `/games/`, the required method group with ZIP upload chosen, and a ZIP game opening on Builds; an
    external game opening on Game configuration; each choice's help as its description; a taken slug with a
    suggestion past the taken numbers, a number added to a slug that ends in one, only the message when the
    other games cannot be read, another refusal in the banner without a lookup; the game lists marked out
    of date after a create; a title needed before sending; Cancel. `new-game.test.ts` (5): every method
    once with help, the landing tab, the first free number, a long slug cut to 80, no double hyphen at the
    cut. The API calls (2 more), the page gate (2), the routes test, the games screen's New game (with
    `games.create` only, in the empty state, hidden while ordering). `pnpm check` 55 of 55 (admin 659
    tests); the games, form, routes and page tests three times in shuffled order (191 of 191 each).
    Browser — `tests/create-game.spec.ts` (2): New game from the table, the slug following the title, an
    external game created as a draft and opening on `/configuration`, axe on the form; a taken slug refused
    on the slug field with "Try "taken-…-2"", axe with the error, the suggested slug then creating a ZIP
    game on `/builds`. Three times each in Chromium, Firefox and WebKit: 18 of 18; with `games.spec.ts`
    once more in each after the last change: 15 of 15. The whole admin browser suite in Chromium: 133 of
    133 (role matrix row `/games/new` for the four roles with `games.create`). No game, tag or category
    left behind. Mutation check: 30 mutations (form, method choice, suggestion, landing tab, API calls,
    query hook, New game link, `RadioField`, page gate, routes); 25 caught at first. One was equivalent
    (adding the typed slug to the taken set: a suggestion always ends in `-N`), so that code went; the
    others (the `/games/` prefix, the method group's "(required)", the slugs read from `slug` not `id`, the
    lists marked out of date) are caught by the tests added for them: 29 of 29.

### Game editor

- [x] **P2-AD-11 — Game editor shell** — Built (2026-12-12)
  - **Do:** Build the editor layout: header with title, status badge, "View on site" when published, tab bar
    with each tab as its own route, warning dot on tabs with missing required data, per-tab unsaved guard.
    Only tabs built so far are shown.
  - **Where:** `features/games/components/game-editor-shell.tsx`, `app/(panel)/games/[gameId]/layout.tsx`
  - **Depends on:** P2-AD-10
  - **Done when:** switching tabs with unsaved changes asks first; a missing game shows not-found.
  - **Tests:** component — warning dots follow the checklist data; guard on tab switch; read-only mode
    without `games.edit`.
  - **Plan change (P2-AD-09):** `routes.game(gameId)` gives `/games/<id>`; the shell opens there (or
    redirects to the first tab), as the game table links to it. Back from the editor returns to the table
    with its filters, which live in the URL.
  - **Plan change (P2-AD-10):** each tab is `routes.gameTab(gameId, tab)` with `GameEditorTab` in
    `lib/routes.ts` (`basic`, `media`, `configuration`, `content`, `publication`, `builds`). A new game
    opens on `builds` (or `configuration` for an external URL), so those two need a page, even a plain one,
    as soon as the shell exists. `sampleAdminGame` in `test/game-samples.ts` is a whole new draft for the
    editor's tests.
  - **Built (2026-12-12):** `GameEditorShell` (`features/games/components/game-editor-shell.tsx`) in
    `app/(panel)/games/[gameId]/layout.tsx` (`games.view`) reads the game (`useGame`, `GET /games/{id}`,
    also one in the bin) and gives each tab `useGameEditor()` = `{ game, canEdit }`. The header: title,
    `/games/<slug>`, status badge, "Disabled", and View on site (`${webOrigin}/games/<slug>`, a new tab) while
    published and not in the bin; the admin reads `WEB_ORIGIN` as `webOrigin` in `PanelConfig` (`lib/env.ts`,
    `.env.example`). The tab bar is a "Game sections" navigation of links (`routes.gameTab`), the open one
    `aria-current="page"`; a tab that misses something `GET …/publish-check` lists has a drawn dot and
    "(missing required information)" in its name (`usePublishCheck`; no dots while the check loads or if it
    fails). `features/games/lib/editor-tabs.ts`: `EDITOR_TABS`, `BUILT_TABS` (the tabs shown),
    `firstTab()`, `REQUIREMENT_TABS` and `requirementTab` (an external game's `activeBuild` line is on Game
    configuration), `tabsMissingData`, `tabOfPath`. Read only, with one line saying why, without
    `games.edit` or for a game in the bin. Breadcrumbs `Games / <title> / <tab>`. A missing or malformed id
    shows "This game does not exist"; another failure shows Try again. `/games/<id>` redirects to the first
    tab shown. **Plan change:** the shell shows Game configuration and Builds now, as read-only summaries
    (`game-tab-summaries.tsx`: method, engine, external address and check, devices; the active build's
    version), because a new game opens on one of them; P2-AD-14 and P2-AD-16 to P2-AD-18 replace them. The
    unsaved-changes question on a tab switch is `AppForm`'s guard, which asks on any panel link.
  - **Tests (built):** component — `game-editor-shell.test.tsx` (16): header, address, status, the built
    tabs with the open one marked and the trail; the open tab after a switch; only the game in the trail on
    an address without a tab; dots on the tabs the checklist names, an external game's build line on Game
    configuration, no dots when the check fails; a tab switch with unsaved changes asks first (and not
    without); read only without `games.edit` and for a game in the bin; View on site only while published
    and not in the bin (opens a new tab, `noopener noreferrer`), never for a draft; not-found for a missing
    and a malformed id; Try again; loading; a tab outside the shell refused. `game-tab-summaries.test.tsx`
    (6), `editor-tabs.test.ts` (5), the two API calls (1 more), the layout, redirect and tab page gates (8),
    `env.test.ts` (`WEB_ORIGIN` read as an origin, missing or not http refused). `pnpm check` 55 of 55
    (admin 697 tests); the games, routes, form, layout and env tests three times in shuffled order (240 of
    240 each). Browser — `tests/game-editor.spec.ts` (5): a game's address opens Game configuration with its
    header, both tabs dotted and the trail, Builds one click away, Back returns, axe on both; a published
    game's View on site at `WEB_ORIGIN` in a new tab (`markTestGamePublished` in `tests/support/games.ts`);
    read only for a game in the bin; not-found for an unknown and a malformed id; read only, with the
    reason, for an analytics viewer. Three times each in Chromium, Firefox and WebKit: 45 of 45.
    `games.spec.ts` (a game opens on `/configuration`, Back returns to the filtered table) and
    `create-game.spec.ts` (the new game shown in the editor) with the editor spec, three times in each: 81
    of 81. Role matrix rows for both tabs of an unknown game (every role has `games.view`), three times in
    each browser. The whole admin browser suite in Chromium: 137 of 137 (run before the published-game test
    was added). No game, tag or category left behind. Mutation check: 51 mutations (tabs, dots, read-only
    reasons, header, View on site, trail, not-found, summaries, labels, API calls, query hooks, page gates,
    `WEB_ORIGIN`); 49 caught at first. One is equivalent (an address on the only crumb: the last crumb is
    always plain text); the other (View on site for any game not in the bin) is caught by the draft check
    added for it: 50 of 50. The panel layout passing `mediaBaseUrl` as `webOrigin` fails the browser test.

- [x] **P2-AD-12 — Basic tab** — Built (2026-12-12)
  - **Do:** Form for title, slug, short and long description, developer name and website, publisher, release
    date, language, categories with a primary, tags, age classification, licensing information and the
    distribution-rights confirmation. Warn when changing the slug of a published game.
  - **Where:** `features/games/components/game-basic-form.tsx`, `components/pickers/category-picker.tsx`
  - **Depends on:** P2-AD-04, P2-AD-06, P2-AD-08, P2-AD-11
  - **Done when:** all fields save and reload correctly.
  - **Tests:** component — exactly one primary category; slug-change warning on published games; stale-update
    dialog on `409`.
  - **Plan change (P2-AD-04):** the long description is a `RichTextField`; the short description stays
    plain text.
  - **Plan change (P2-AD-08):** the tags field can grow out of the merge dialog's tag search
    (`TargetTagSearch` in `features/tags/components/merge-tag-dialog.tsx`: a search box debounced by
    `SEARCH_DEBOUNCE_MS`, `GET /tags?q=…&pageSize=11`, and "more match" from `meta.total`). Move it to
    `components/pickers/` with its own call to the tag list, as features do not import each other's insides.
  - **Plan change (P2-AD-09):** `GET /v1/admin/categories` (the tree) is read with `categories.manage` or
    `games.view`, so the category picker works for a game manager without `categories.manage`.
    `categoryFilterOptions` in `features/games/lib/game-labels.ts` already labels each category by its path
    ("Racing / Karts"). The game table's bulk "Set category" (`SET_CATEGORY`, `games.edit`) needs a category
    choice in the bulk bar: add it with this picker.
  - **Plan change (P2-AD-11):** add `basic` to `BUILT_TABS` in `features/games/lib/editor-tabs.ts` and a
    page at `app/(panel)/games/[gameId]/basic/page.tsx` (`games.view`). Basic then comes first, so
    `/games/<id>` and the title crumb open it: update the tests that expect `/configuration` there
    (`editor-tabs.test.ts`, `[gameId]/page.test.tsx`, `game-editor.spec.ts`, `games.spec.ts`). A new game
    still opens on Builds or Game configuration (`landingTab`). the tab reads its game with `useGameEditor()` (`{ game, canEdit }`; `canEdit` is false without `games.edit` and for a game in the bin: show the fields read only, with no Save). After a save, put the returned `AdminGame` in `gameKeys.detail(id)` and mark `gameKeys.publishCheck(id)` out of date, so the header and the warning dots follow. The unsaved-changes question on a tab switch comes with `AppForm`.
  - **Built (2026-12-12):** `/games/[gameId]/basic` (`games.view`) with `GameBasicTab` and `GameBasicForm`,
    now the first tab (`basic` in `BUILT_TABS`), so `/games/<id>` and the title crumb open it. Five
    sections: Title and address (title; `SlugField` following the title, with the published warning);
    Descriptions (short as a textarea, long as `RichTextField`); Categories and tags; Developer and release
    (developer, website, publisher, release date as a date input, language, age classification as a
    select: All ages, Made for children, Teen, Mature); Licensing (information and the distribution-rights
    checkbox). The schema takes each field from `UpdateGameBodySchema.shape`; an empty website or release
    date is sent as `null`, the language is trimmed first, and the categories must have their primary among
    them ("Choose the primary category."). The save sends every field of the tab with the loaded
    `updatedAt` (`updateGame`, `PATCH /games/{id}`); `useUpdateGame` puts the answer in
    `gameKeys.detail(id)` and marks the publish check and the game lists out of date; `SLUG_TAKEN` shows on
    the slug field; Load the latest version reads the game again with `useFetchLatestGame` (`staleTime: 0`).
    New shared pieces: `CategoryPicker` (`components/pickers/category-picker.tsx`: the chosen categories
    by path with a "Primary category" radio and Remove, an "Add a category" select; the first added is
    primary, and removing the primary promotes the next; names from the game until the tree loads),
    `TagInput` (`tag-input.tsx`: chosen tags as chips with Remove, a debounced "Find a tag to add" search
    showing ten matches and "More tags match"), their calls in `catalogue.ts` and `catalogue.queries.ts`
    (`categoryPathOptions` moved there from `game-labels.ts`), and `CategoryField` and `TagField` in
    `components/form/catalogue-fields.tsx`. `AppForm` gains `readOnly` (no Save bar, no `Ctrl/Cmd + S`)
    and `valueText` (the stale dialog names the categories by path, "Racing / Karts (primary)");
    `readableValue` names chosen items by `name`; `FieldMessage` and `messageIdOf` moved to
    `components/form/field-message.tsx`; `TextField` takes `type="date"`. Plan changes: the tag list API
    is read with `tags.manage` or `games.edit` (P2-BE-04 note), so a custom role with only `games.edit`
    can tag games; the `SlugField` warning says the old address stops working until redirects exist (note
    added to P4-AD-04); the game table's bulk Set category needs a choice the bulk bar cannot show yet, so
    it is a step of its own (P2-AD-25).
  - **Tests (built):** component — `game-basic-form.test.tsx` (13): every field shown; every field saved
    with the exact body, then the form, the header (from the cache) and the warning dots following, and
    the game lists marked out of date (this one fills the whole tab, so it has 15 s, not 5: on CI it ran
    past 5 s once); the next save made from the saved `updatedAt`; an http website and
    a broken language refused; categories with no primary refused until one is chosen; the slug warning
    on a published game only while the slug differs, never on a draft; `SLUG_TAKEN` on the slug field; the
    stale dialog on `409` listing the categories by path and the tags by name, Load the latest version
    reading the game again although it is fresh, then saving from it; read only without `games.edit`
    (every box read only, the select and checkbox off, no Save, no adding or removing, no tag request) and
    in the bin; the schema's primary rule; `categoriesText`. `category-picker.test.tsx` (10):
    `withCategory` and `withoutCategory`; adding by path with the first primary and each offered once;
    exactly one primary through switches and removals; full and nothing-left prompts; names from the game
    before the tree loads and "A category that no longer exists"; the load error with Try again; read
    only; hint and error. `tag-input.test.tsx` (9): debounced, trimmed search and adding; removing; ten
    matches and "More tags match"; the last matches kept while the next search loads; no match; the load
    error; full; read only with no request; the hint. `catalogue.test.ts` (3), `field-message.test.tsx`
    (2), the page (2), and one each in `app-form.test.tsx` (read only), `form-helpers.test.ts` and
    `games.api.test.ts` (`updateGame`); `editor-tabs.test.ts`, `[gameId]/page.test.tsx` and the shell test
    updated for Basic first. Admin unit tests 697 → 738; `pnpm check` 55 of 55. API: the tags integration
    test for `games.edit` (9 of 9). Browser — `tests/game-basic.spec.ts` (4): every field saved and the
    same after a reload (checked through the API too), the published slug warning, the stale dialog after
    a change made through the API, read only for an analytics viewer; axe on each. Three browsers ×3:
    36 of 36. `game-editor.spec.ts`, `games.spec.ts` and the role matrix (`/games/<unknown>/basic`)
    updated: editor, games and create specs 30 of 30 in three browsers; full Chromium suite 142 of 142.
    Mutation: 75 of 75 killed, after four tests added for the first survivors (the schema's primary rule,
    a game with no release date, `messageIdOf` with no hint, and `staleTime: 0` with a fresh cache).
    Shuffled runs of the touched tests 172 of 172, three times.

- [x] **P2-AD-13 — Media tab** — Built (2026-12-12)
  - **Do:** Fields for icon, thumbnail, featured image, banner, screenshots (multi, reorder), preview GIF or
    video. Show the required size for each.
  - **Where:** `features/games/components/game-media-form.tsx`
  - **Depends on:** P2-AD-01, P2-AD-03, P2-AD-11
  - **Done when:** media can be set, replaced, reordered and removed.
  - **Tests:** component — screenshot reorder saves; removing an image updates the checklist.
  - **Plan change (P2-AD-01):** order the screenshots with `SortableList`; `onReorder` saves the new order
    and its rejected promise snaps the list back.
  - **Plan change (P2-BE-07):** the API refuses video uploads until video processing is designed, so the
    preview field takes a GIF only for now.
  - **Plan change (P2-AD-03):** each single image is a `MediaField` (`label`, `hint` with the required
    size, `value` and `onChange` with a `MediaAssetSummary`, `readOnly` without `games.edit`, `error`).
    The game resource already gives a summary per media item. Screenshots add with `MediaPickerDialog`.
  - **Plan change (P2-AD-06):** inside an `AppForm`, use `MediaFormField` from `components/form` (built for
    the category form): its value is the `MediaAssetSummary` or `null`, choosing or removing a file marks
    the form changed, and the save sends `value?.id ?? null`.
  - **Plan change (P2-AD-11):** add `media` to `BUILT_TABS` with a page at `[gameId]/media/page.tsx`;
    the tab reads its game with `useGameEditor()` (`{ game, canEdit }`; `canEdit` is false without `games.edit` and for a game in the bin: show the fields read only, with no Save). After a save, put the returned `AdminGame` in `gameKeys.detail(id)` and mark `gameKeys.publishCheck(id)` out of date, so the header and the warning dots follow. The unsaved-changes question on a tab switch comes with `AppForm`.
  - **Plan change (P2-AD-12):** follow `GameBasicForm`: pass `readOnly={!canEdit}` to `AppForm` (it drops
    the Save bar) and to each field, save with `useUpdateGame` (or the tab's own route) and the loaded
    `updatedAt`, and reload with `useFetchLatestGame`. `MediaFormField` already takes `readOnly`.
  - **Built (2026-12-12):** `/games/[gameId]/media` (`games.view`) with `GameMediaTab` and `GameMediaForm`
    (`media` in `BUILT_TABS`). Three sections: Icon and thumbnail, Large images (featured image, banner),
    Screenshots and preview. Each single image is a `MediaFormField` whose hint gives its shape, its
    smallest advised size and its use, from `IMAGE_RULES` in `features/games/lib/game-media.ts` (icon
    square 512; thumbnail 4:3 800 × 600; featured 16:9 1280 × 720; banner 3:1 1920 × 640; preview a GIF in
    the thumbnail shape, 400 × 300; screenshots 1280 × 720 either way round). A smaller image is allowed
    with a warning under it ("This image is W × H pixels, smaller than advised: it may look blurred.",
    `components/pickers/image-size.ts`; `MediaField` and `MediaFormField` take `minSize`). The screenshots
    are the new `MediaListFormField` (`components/form/media-list-form-field.tsx`): rows in a
    `SortableList` with Move up, Move down and Remove buttons, "N of 20", Add screenshot through
    `MediaPickerDialog` (hidden once full), a notice when the chosen image is already in the list, focus on
    Add after a Remove, and a plain list when read only. The save sends every role with the loaded
    `updatedAt` (`putGameMedia`, `PUT /games/{id}/media`, `useSaveGameMedia` sharing `showSavedGame` with
    `useUpdateGame`); the social image, which the SEO tab will set, is sent back unchanged. Plan changes:
    the screenshot order saves with the form, not on each move as P2-AD-01's note said, so one Save covers
    every image and the stale dialog can name the change; the sizes are advice, not rules; the media `PUT`
    now checks `updatedAt` (`409 STALE_UPDATE`), moves the game's `updatedAt` and answers the whole game
    (P2-BE-09 note, api-design §11), so the tab works like the others; the social image is P4-AD-02's
    (note added there), and the public sizes are noted in P3-FE-12.
  - **Tests (built):** component — `game-media-form.test.tsx` (12): each image with its size hint and the
    screenshots in order; a new screenshot order saved with the exact body from the loaded version,
    keeping the social image, and the next save from the saved `updatedAt`; removing the icon saved and
    the checklist dot following; choosing from the library (images only, the preview GIFs only), the small
    image warning on a single image and on a screenshot row, a screenshot not added twice; Remove with
    focus on Add, which comes back once the list is below 20; the stale dialog on `409` naming the
    images and the screenshot count, then Load the latest version; the form showing the images as the API
    answered them; more than 20 screenshots refused as soon as the list changes; read only without
    `games.edit` and in the bin; the schema's limit and `screenshotsText`. `game-media.test.ts` (6),
    `image-size.test.ts` (4), the page (2), one each in `media-picker.test.tsx` (the warning) and
    `games.api.test.ts` (`putGameMedia`); `editor-tabs.test.ts` and the shell test updated for four tabs.
    Admin unit tests 738 → 764; `pnpm check` 55 of 55. API: the games routes integration test (11 of 11)
    now checks the stale `PUT`, the moved `updatedAt` and the game answer; validation 26 of 26 for the
    games schemas. Browser — `tests/game-media.spec.ts` (3): images chosen, screenshots added and reordered,
    all of it the same after a reload (and through the API), the warning dot off once icon and thumbnail
    are set and back when the icon goes; the stale dialog after a change made through the API; read only
    for an analytics viewer; axe on each. `game-editor.spec.ts` (the Media dot, four tabs) and the role
    matrix (`/games/<unknown>/media`) updated. Three browsers ×3 for the media and editor specs: 72 of 72,
    and Firefox ×9 for the media spec 27 of 27 once `chooseFile` clicks again when Firefox drops a click.
    Full Chromium suite 145 of 145. Mutation: 60 of 60 killed, after tests added for the four survivors
    (the form showing the API's answer, the list field marking itself touched, the warning in a screenshot
    row, the screenshot picker asking for images only). Shuffled runs of the touched tests 198 of 198,
    three times.

- [x] **P2-AD-14 — Game configuration tab** — Built (2026-12-12)
  - **Do:** Form for detected game type (with manual override), integration method, entry-point file (pick
    from the HTML files found in the active build), aspect ratio, supported devices, orientation, fullscreen,
    required browser permissions, runtime configuration, SDK capabilities, loading timeout. For external URL
    games: URL field with **Check URL** and the per-line results.
  - **Where:** `features/games/components/game-configuration-form.tsx`, `external-url-check.tsx`
  - **Depends on:** P2-AD-11; backend runtime-config and URL-validation endpoints.
  - **Done when:** an override of type and entry point is saved and used by the preview.
  - **Tests:** component — each URL check failure shows its message from
    [../game-management-flow.md](../game-management-flow.md); override survives reload; invalid aspect ratio rejected.
  - **Plan change (P2-BE-22):** **Check URL** is `PUT /v1/admin/games/{gameId}/external-source` with
    `{ externalUrl }`. It saves the address with its result and answers `{ externalUrl, externalCheckStatus,
    externalCheckReason, externalCheckedAt, failure }`; show the line for `failure` (the table in
    [../game-management-flow.md](../game-management-flow.md) section 2b). A published game answers
    `422 EXTERNAL_URL_INVALID` (`details` `{ externalCheckStatus, failure }`) for a new address that fails,
    and keeps its old one. The trusted domains list is the settings group `games`
    (`{ trustedExternalDomains: string[] }`, `GET`/`PUT /v1/admin/settings/games`, `settings.manage`): add
    a **Games** section to the settings screen with a list editor (one domain per row, no `https://`), and
    the "add it" link of `DOMAIN_NOT_ALLOWED` opens it. The list is empty by default, so every external URL
    fails until a domain is added.
  - **Plan change (P2-BE-23):** the `games` group also holds the build retention: `keptInactiveBuilds`
    (1–50, default 5) and `inactiveBuildMinAgeDays` (0–365, default 7). A `PUT` replaces the whole group, so
    the Games section sends every field it read, with two number inputs for these ("Inactive versions kept
    per game", "Only delete versions older than … days"). Saving the runtime configuration now rewrites the
    stored headers of every build in the background; next to the isolation switch say that the change
    reaches the game within a minute or two.
  - **Plan change (P2-FE-08):** the website lets its pages frame the trusted domains and their subdomains,
    reading the list from the public settings at most every five minutes
    ([../../frontend/decisions/FE-0016-external-frame-hosts-from-public-settings.md](../../frontend/decisions/FE-0016-external-frame-hosts-from-public-settings.md)).
    Under the list editor, say that an added domain can take up to five minutes to work on the website,
    and that a removed one stops being framed within five minutes.
  - **Plan change (P2-AD-11):** the tab exists as `GameConfigurationSummary` (method, engine, external
    address and its check, supported devices) in `features/games/components/game-tab-summaries.tsx`;
    replace it with the form on the same page. An external game's checked address is what its
    `activeBuild` publish line asks for, so its warning dot is on this tab (`requirementTab`).
    the tab reads its game with `useGameEditor()` (`{ game, canEdit }`; `canEdit` is false without `games.edit` and for a game in the bin: show the fields read only, with no Save). After a save, put the returned `AdminGame` in `gameKeys.detail(id)` and mark `gameKeys.publishCheck(id)` out of date, so the header and the warning dots follow. The unsaved-changes question on a tab switch comes with `AppForm`.
  - **Plan change (P2-AD-12):** follow `GameBasicForm`: its schema takes each field from
    `UpdateGameBodySchema.shape`, maps an empty optional box to `null` before the shared schema checks it,
    and sends every field of the tab with the loaded `updatedAt`; `AppForm`'s `readOnly` drops the Save bar
    for a viewer. A value the stale dialog cannot name by itself is named with `AppForm`'s `valueText`.
  - **Plan change (built):** the entry point is shown, not edited: the API changes a build's `entryPoint`
    only while it is `QUEUED` or `FAILED`, so a failed build's **Set entry point** moves to P2-AD-17 (note
    there), and a ready build keeps its start file (upload a new version for another). "Done when" becomes:
    the engine choice is saved, reaches the active build, and survives a reload. The engine goes through
    `PATCH /games` `gameType`, which the API now also writes to the active build's `gameTypeOverride`, so
    the preview and a later activation keep it (backend P2-BE-09 note). A published or scheduled game
    keeps its integration method (`409 INVALID_STATE_TRANSITION`; the choice is disabled with the reason).
    **Check URL** is a game edit with `updatedAt` (backend P2-BE-22 note), so the tab's two game forms
    share one version. The trusted domains and build retention editor is the new P2-AD-26 (the settings
    screen's first group), which also adds the `DOMAIN_NOT_ALLOWED` "add it" link.
  - **Built (2026-12-12):** `/games/[gameId]/configuration` (`games.view`) is `GameConfigurationTab`
    (`features/games/components/game-configuration-form.tsx`) in place of `GameConfigurationSummary`, with
    three `AppForm`s that save on their own. **Game setup** (`PATCH /games/{id}`): how the game is added
    (`RadioField`, read only for a published or scheduled game with the reason), supported devices and,
    for an uploaded game, the active version (version, entry point with "Chosen when the version was
    processed. To use another file, upload a new version.", engine found) and the **Engine** select whose
    empty choice is "The engine found in the version (Phaser)" (`gameType: null`); without an active
    version a line links to the Builds tab and no engine is sent. **Game address** (external games,
    `external-url-check.tsx`): **Check URL** saves through `putExternalSource` with the shared version and
    shows the four check lines (passed, failed with the message for the `failure` code from
    `EXTERNAL_FAILURE_MESSAGES`, not checked), "This game can be embedded." on a pass, the saved status
    with date and reason otherwise ("Not checked yet."), **Check again** for an `UNREACHABLE` address, and
    a published game's `422 EXTERNAL_URL_INVALID` on the field ("The game keeps its current address,
    because the new one failed: …"). **Player settings** (`PUT …/runtime-config` with its own
    `updatedAt`): Screen (aspect ratio, orientation, fullscreen, "Needs a keyboard (desktop only)"), Loading
    (time limit 5–600, memory), Permissions (browser features, extra frame permissions, SDK features,
    isolation with "reaches the game within a minute or two"), Network (four host lists) and Start
    parameters, one per line (`HostLinesSchema`, `ParameterLinesSchema` in
    `features/games/lib/game-configuration.ts`, naming the wrong line); "These are the defaults. Save them
    once…" until the first save, which also refreshes the publish checklist (the orientation dot). A load
    error offers Try again. The API calls `getRuntimeConfig`, `putRuntimeConfig`, `putExternalSource` and
    the hooks `useRuntimeConfig`, `useFetchLatestRuntimeConfig`, `useSaveRuntimeConfig`,
    `useCheckExternalUrl` (`gameKeys.runtimeConfig`).
  - **Tests (built):** component — `game-configuration-form.test.tsx` (29): the setup shown, saved (devices
    and engine, then back to the found engine, from the saved version) and the engine shown as chosen;
    no engine without an active version or for an external game; the method kept for a published or
    scheduled game; the stale dialog and a save from the latest version; the player settings saved from
    the defaults with the exact body, the dot gone and the next save from the saved version; a wrong aspect
    ratio, a host with `https://` and a time limit over 600 shown and not sent; saved settings shown, the
    stale dialog naming the browser features and a save after Load the latest version; Try again after a
    load error; the address shown with its last check, never checked, refused; a check with its four lines
    and a later setup save from the new version, and the reverse; one test per `failure` code (8); Check
    again only for `UNREACHABLE` and not read only; the `422` on the field; the stale dialog with a check
    from the latest version; read only without `games.edit`; `checkLinesOf` and
    `refusedAddressAsFieldError`. `game-configuration.test.ts` (10): lines, hosts (lowercased, the wrong or
    repeated line named, 20 at most), parameters (empty values and `=`, names, 200 characters, repeats, 20
    at most), the form values and body round trip, the aspect ratio, time and memory limits, the failure
    text. `games.api.test.ts` (3 new). The page test and `game-tab-summaries.test.tsx` updated. Admin unit
    tests 764 → 802; `pnpm check` 55 of 55; validation 317, API unit 349. API integration (games, 86 of
    86): the engine reaching the active build's override and back, a live game's method kept, the stale
    external-source check before the request, and a change made during the check refused under the lock.
    Browser — `tests/game-configuration.spec.ts` (5): setup and player settings saved and the same after a
    reload, the dot gone; wrong values shown on their fields with nothing saved; an external address
    checked line by line (the trusted list is empty in tests, so the domain line fails without a request)
    and a setup save after it; the player settings' stale dialog; read only for an analytics viewer; axe on
    each. `create-game.spec.ts` and `game-editor.spec.ts` now look at the forms. Three browsers ×3 for the
    configuration and create-game specs 63 of 63; full Chromium suite 150 of 150. Mutation: 72 changes to
    the new code (admin forms, helpers, calls and cache; API engine sync, method lock, both stale checks,
    mapper; schema): 71 fail a test after tests were added for the 12 first survivors; the one left (the
    address form taking the game's cached version instead of the shared one) is equivalent, because every
    save puts the new version in the cache before the next save can start. Shuffled runs of the touched
    tests 198 of 198, three times.

- [x] **P2-AD-15 — Content tab** — Built (2026-12-12)
  - **Do:** Rich text for how to play, features, tips and tricks, extra content; a controls editor (rows of
    key + action, reorderable).
  - **Where:** `features/games/components/game-content-form.tsx`, `controls-editor.tsx`
  - **Depends on:** P2-AD-01, P2-AD-04, P2-AD-11
  - **Done when:** content saves and renders in the viewer.
  - **Tests:** component — add, edit, reorder and remove control rows; empty rows are not saved.
  - **Plan change (P2-AD-01):** order the control rows with `SortableList`. They save with the form, so
    `onReorder` only updates the form's rows and resolves at once.
  - **Plan change (P2-AD-04):** each rich field is a `RichTextField` (`tables` for the extra content), and
    "renders in the viewer" means `RichTextViewer`. A form page needs no provider of its own: the panel
    layout already has `PanelConfigProvider`.
  - **Plan change (P2-AD-11):** add `content` to `BUILT_TABS` with a page at `[gameId]/content/page.tsx`;
    the tab reads its game with `useGameEditor()` (`{ game, canEdit }`; `canEdit` is false without `games.edit` and for a game in the bin: show the fields read only, with no Save). After a save, put the returned `AdminGame` in `gameKeys.detail(id)` and mark `gameKeys.publishCheck(id)` out of date, so the header and the warning dots follow. The unsaved-changes question on a tab switch comes with `AppForm`.
  - **Plan change (P2-AD-12):** follow `GameBasicForm` (schema from `UpdateGameBodySchema.shape`, every
    field of the tab saved with the loaded `updatedAt`, `readOnly={!canEdit}` on `AppForm` and each field,
    `useFetchLatestGame` for the stale reload). Name the controls rows for the stale dialog with
    `valueText` ("Space: Jump").
  - **Plan change (P2-AD-14):** a tab may hold more than one `AppForm`; when two of them edit the game,
    give them one `updatedAt` state, as `GameConfigurationTab` does.
  - **Plan change (P2-AD-13):** `MediaListFormField` (`components/form/media-list-form-field.tsx`) is a list
    that saves with its form: rows in a `SortableList` whose `onReorder` only changes the field, Move up,
    Move down and Remove buttons per row, focus on the add button after a Remove, and a plain list when
    read only. Build the controls editor the same way.
  - **Plan change (built):** "renders in the viewer" is checked by passing the saved HTML to
    `RichTextViewer` in the component test; the tab itself shows each section in its editor, read only
    without `games.edit`, as the Basic tab does. The sections are titled "Playing the game" and "About the
    game" so no section shares its name with a field. The read-only browser tests of the editor and this
    tab switch back to the super admin in a `finally`, so a failing assertion no longer leaves its game
    outside the bin.
  - **Built (2026-12-12):** `/games/[gameId]/content` (`games.view`) is `GameContentTab`
    (`features/games/components/game-content-form.tsx`), now in `BUILT_TABS` between Game configuration
    and Builds. **Playing the game**: How to play (`RichTextField`) and **Controls**
    (`components/controls-editor.tsx`): rows of a key and what it does, each box named "Control 2 key",
    added with **Add a control** (the new key box takes the focus), reordered with the grip (drag or
    keyboard) or Move up and Move down, removed (the focus goes to Add), "n of 30" with Add hidden at 30,
    and a plain list when read only. **About the game**: Features, Tips and tricks, and More about the
    game, the only one with tables. `features/games/lib/game-content.ts`: `ControlRowsSchema` leaves empty
    rows out, names a half-filled row's missing part on that box ("Enter the key, such as Space.", "Say
    what the key does.", 40 and 120 characters) and trims; `contentValuesOf`, `contentBody` (every field
    with the loaded `updatedAt`) and `controlsText` ("Space: Jump, Arrows: Move") for the stale dialog.
    A save keeps the returned game through `useUpdateGame`, so the header and the dots follow.
  - **Tests (built):** component — `game-content-form.test.tsx` (7): the saved sections and rows, tables
    only on the last section; rows added (focus on the new key box), edited, moved, removed (focus on
    Add), two empty rows left out of the exact body sent with the loaded `updatedAt`, then a save from the
    saved version; Add gone at 30 rows and back after a Remove; half-filled and too-long rows named on
    their boxes (`aria-invalid`, `aria-describedby`) and nothing sent; the stale dialog naming the
    controls and a save from the latest version; read only without `games.edit`; the saved HTML shown by
    `RichTextViewer` with a script removed. `game-content.test.ts` (7): rows trimmed and empty ones left
    out, each missing or long part at its path, 30 filled rows at most, the dialog text, row ids, the body
    round trip, 50,000 characters. The page test (2); `editor-tabs.test.ts` and
    `game-editor-shell.test.tsx` with the Content tab. Admin unit tests 821 → 837; `pnpm check` 55 of 55;
    three shuffled runs of the games, form and page tests (215) pass. Browser — `game-content.spec.ts`
    (4): the sections typed in the real editor (bold kept) and the controls added, moved with the grip's
    keyboard and a Move button, removed and an empty row left out, saved, cleaned by the API and the same
    after a reload, axe; a half-filled row named and nothing saved; the stale dialog after a save through
    the API, then both controls saved; read only without `games.edit`. `game-editor.spec.ts` counts five
    tabs. The Content and editor specs pass three times in Chromium, Firefox and WebKit (81 of 81); the
    full Chromium suite passes (157). Mutation testing: 39 changes to the schema, the editor, the form,
    the tab list and the page; 38 caught at first, and the one that lived (Add hidden at 30 rows) now has
    a test, so 39 of 39.

### Builds

- [x] **P2-AD-16 — Game build upload** — Built (2026-12-12)
  - **Do:** Build the build upload widget on Uppy multipart: ZIP file or whole folder (relative paths kept),
    limits shown first, progress with speed and time left, Pause, Resume, Cancel, leave-page guard, automatic
    resume after a dropped connection.
  - **Where:** `components/upload/game-build-upload.tsx`, `features/game-builds/`
  - **Depends on:** backend upload-session and multipart endpoints; storage CORS configured (P2-PL-03).
    The upload screens add `STORAGE_PUBLIC_ENDPOINT` to the CSP `connect-src`.
  - **Done when:** a large ZIP uploads straight to storage, can be paused and resumed, and creates a build.
  - **Tests:** component — non-ZIP and too-large files refused before upload; cancel calls the API; guard on
    leaving. End-to-end — upload a real test build with a simulated connection drop and resume.
  - **Plan change (P2-AD-02, AD-0009):** no Uppy. ZIP uploads use `uploadFile` of
    `services/upload-client.ts` (session, signed parts in batches, retries, re-signing, complete, delete on
    cancel); this step adds pause and resume from the parts the session holds (`GET …/{id}`), speed and
    time left, and a folder sender beside it. `useUnsavedGuard(busy, UPLOAD_IN_PROGRESS_MESSAGE)` is the
    leave-page guard. The CSP already allows the upload origin (P2-AD-02).
  - **Plan change (P2-BE-06):** a folder is sent file by file, not with Uppy multipart: open the session
    with the manifest (paths as the browser gives them, which start with the folder's name; the worker
    removes that wrapping folder), ask `…/parts` for up to 100 paths at a time, `PUT` each file with
    `Content-Type: application/octet-stream`, resume by skipping `uploadedFiles`, then complete with `{}`.
    Leave out OS leftovers (`.DS_Store`, `Thumbs.db`) before sending. A file over 64 MB cannot go in a
    folder upload: say so before starting and suggest a ZIP. Show the API's path and limit messages as
    they come.
  - **Plan change (P2-AD-11):** the Builds tab exists as `GameBuildsSummary` (the active build's version)
    in `features/games/components/game-tab-summaries.tsx`, at `[gameId]/builds/page.tsx`. Put the upload
    there; P2-AD-17 and P2-AD-18 add the status panel and history, and the summary goes. A tab reads its
    game with `useGameEditor()`; after a build is activated, refresh `gameKeys.detail(id)` and
    `gameKeys.publishCheck(id)`.
  - **Plan change (built):** the tab is `GameBuildsTab` in `features/games/components/game-builds-tab.tsx`
    (it needs `useGameEditor` and `gameKeys`, which belong to the games feature); `features/game-builds/`
    starts with P2-AD-17. `GameBuildsSummary` and `game-tab-summaries.tsx` are gone. The upload starts when
    a ZIP or a folder is chosen (no Start button). Cancel needs no confirm, like the image upload's: Pause
    is the way to stop for a while. A refused size names the limit but does not link the `uploads` setting
    yet (that screen does not exist). There is no `UPLOADING` badge: the build exists once the upload
    completes. A dropped connection carries on when the browser fires `online`, or every 10 seconds while
    `navigator.onLine` is true. Only a ZIP can be dropped on the area; a folder is chosen with Choose
    folder (a dropped folder needs the browser's entry API, which is not worth it yet).
  - **Built (2026-12-12):** `services/upload-client.ts` gained `resumable` (build uploads only), with
    `UploadPausedError` and `ConnectionLostError` keeping the session (every try of a part without an
    answer, or an API call that did not get through), `resumeFile` (reads `GET /upload-sessions/{id}`,
    refuses one not `OPEN`, sends the missing parts and completes with the held `ETag`s), an optional
    `contentType` for `sendPartWithXhr`, and `sendWithRetries`, shared with the new
    `services/folder-upload-client.ts` (`uploadFolder` and `resumeFolder`: manifest, 100 paths signed at a
    time, one octet-stream `PUT` per file, complete with `{}`, the files storage holds skipped).
    `components/upload/build-upload-rules.ts` checks before sending (`zipRefusal`, `folderRefusal`: empty,
    count, 64 MB per folder file with "upload the game as a ZIP file instead", the single-file and total
    limits), drops OS leftovers (`isOsLeftover`, `folderOf`) and writes the limits line (`rulesText`).
    `lib/transfer-rate.ts` gives the speed over the last five seconds and the time left.
    `components/upload/game-build-upload.tsx` (`GameBuildUpload`) has the stages idle, sending, paused,
    reconnecting, failed and done; `game-build-upload.api.ts` sends, resumes and deletes a session. The
    leave-page guard covers sending, paused and reconnecting; leaving the screen aborts a running upload or
    deletes a paused one's session. The full behaviour is in
    [../game-management-flow.md](../game-management-flow.md) Step 2a.
  - **Tests (built):** unit — `upload-client.test.ts` (22, 10 new: pause and a lost connection keep the
    session, an API call that cannot get through, without `resumable` the session is deleted and the
    message plain, a cancel still deletes, a part failing with an answer is a failure, resume sends only
    the missing parts with the held `ETag`s and starts the progress there, a closed session refused, a
    resume that cannot reach the API, the content type header); `folder-upload-client.test.ts` (12: the
    manifest, the octet-stream `PUT`s and `{}`, the exact signed URL, progress without progress events,
    100 paths at a time, retry and re-signing, a refused file deletes, pause and a drop keep, cancel
    deletes, resume skips held files, completes at once when all are there, closed and unreachable
    sessions); `build-upload-rules.test.ts` (23); `transfer-rate.test.ts` (14);
    `game-build-upload.api.test.ts` (4). Component — `game-build-upload.test.tsx` (22): the limits first
    and the buttons waiting for them, the limits failing with Retry, the pickers (folder picker with
    `webkitdirectory`), a non-ZIP, a too-large ZIP and two dropped files refused before sending, a dropped
    ZIP, progress with speed and time left, a folder without leftovers, a folder file over 64 MB, pause and
    resume, cancel while sending (the client deletes) and while paused (DELETE), carrying on after
    `online`, one resume for two `online` events, the 10-second retry and Resume, failures with Try again
    and Choose another build, the API's message, the guard while sending, paused and reconnecting, and
    leaving the screen. `game-builds-tab.test.tsx` (6): the active version, the upload and the game loaded
    again after it, and the three reasons for no upload. Admin unit tests 837 → 926; `pnpm check` 55 of
    55; three shuffled runs of the upload, services, lib, games and page tests (460) pass. Browser —
    `game-build-upload.spec.ts` (5): `html5-minimal.zip` with the browser offline after the first storage
    `PUT`, the "connection dropped" note, back online, one session read again and completed, no delete,
    and a `READY` version 1; a 20 MB two-part ZIP paused with part 2 on the way and resumed, the storage
    `PUT`s 1, 2, 2; a paused upload cancelled (DELETE 204, no build); the `folder-upload` fixture folder to
    a `READY` build; a `.rar` refused with no session call, axe on the tab. It passes three times in
    Chromium, Firefox and WebKit (45 of 45); the full Chromium suite passes (162). Mutation testing: 77
    changes to the widget, the rules, the rate, both clients, the calls and the tab; 67 caught at first.
    Of the ten that lived, eight now have tests (the guard while reconnecting, one resume at a time,
    percent rounded down, no speed while paused, `._` files only, a failure with an answer, the exact
    signed URL, progress without events), and two pointed at simpler code (a repeated line removed; the
    leftover-folder check looks at every part), so 75 of 75.

- [x] **P2-AD-17 — Build status panel and build detail** — Built (2026-12-12)
  - **Do:** Build the status panel (steps, current step text, progress, final cards for `READY`, `FAILED`,
    `REJECTED`) with polling that stops at a final status, and the build detail page (detection summary, scan
    result, file count and size, full log, Retry for `FAILED`).
  - **Where:** `features/game-builds/components/build-status-panel.tsx`, `build-log.tsx`,
    `app/(panel)/games/[gameId]/builds/[buildId]/`
  - **Depends on:** P2-AD-16; backend build status endpoint.
  - **Done when:** every failure case in [../game-management-flow.md](../game-management-flow.md) shows its
    message and the right buttons.
  - **Tests:** unit — final-status helper; component — one test per status and per failure message; `REJECTED`
    never offers Retry; polling stops at final statuses.
  - **Plan change (P2-AD-14):** the entry point is chosen here, not on the Game configuration tab: the API
    lets a build's `entryPoint` change only while it is `QUEUED` or `FAILED` (`PATCH …/builds/{buildId}`),
    so the "No HTML entry file found" card offers **Set entry point** (a choice among the HTML files found)
    and then Retry. The Game configuration tab only shows the active build's entry point, and links to the
    Builds tab while no version is active. The engine is chosen on that tab (`PATCH /games` `gameType`,
    which also sets the active build's `gameTypeOverride`); this page shows the detected engine and any
    override.
  - **Plan change (built):** `features/game-builds/` starts here (`api/`, `lib/build-status.ts`,
    `components/`), and the Builds tab (in `features/games`, which knows the game) shows the panel of the
    newest build from `GET …/builds`. The engine names moved to `lib/game-type-labels.ts`, as features
    may not import each other's insides. **Retry** is offered only for a failure that trying again can
    fix (the scanner, storage, the time limit, an unexpected error, a cancel); any other failure offers
    **Upload a different build**, like a rejected build. **Set the start file** sits in the failed card
    on the tab as well as on the build's page. **Stop processing** (`POST …/cancel`, `builds.upload`) was
    in no step, so it is added here: a queued or running build can be stopped, without a confirm, as a
    stopped build can be retried. **Preview** and **Activate** on the ready card come with P2-AD-19 and
    P2-AD-20. The build's page is inside the game editor, with the Builds tab marked and a
    `Build details` crumb. The API gives no queue position, so `QUEUED` says only "Waiting to be
    processed."
  - **Built (2026-12-12):** `api/builds.api.ts` (`listBuilds`, `getBuild`, `updateBuild`, `retryBuild`,
    `cancelBuild`) and `builds.queries.ts` (`buildKeys`, `useBuilds`, `useBuild` reading again every two
    seconds until the status is final, `useRetryBuild`, `useCancelBuild`, `useSetEntryPointAndRetry`:
    `PATCH` the entry point with the loaded `updatedAt`, then retry; each answer becomes the cached build
    and refreshes the history). `lib/build-status.ts`: the final statuses, the five steps and the step of
    each status and failed stage, the stage in words, the advice for each of the 15 error codes, and
    `canRetry` (never for `REJECTED`). `BuildStatusPanel` (steps, working text and progress bar, Stop
    processing, the `READY`, `FAILED` and `REJECTED` cards, `onFinished` once when a watched build ends,
    the heading level for its place), `BuildLog` and `BuildDetail` (About this build, Detection, Safety
    checks, Log at `#build-log`). `GameBuildsTab` shows the newest build's panel above the upload (in
    `#build-upload`) and loads the game again when it ends; `GameBuildDetailTab` and
    `app/(panel)/games/[gameId]/builds/[buildId]/page.tsx` (`games.view`). `routes.gameBuild`;
    `tabOfPath` reads the segment after the game id and `isPageInsideTab` tells a page inside a tab, for
    the tab bar (`aria-current="true"`) and the trail. Behaviour in
    [../game-management-flow.md](../game-management-flow.md) Step 3, "Built (P2-AD-17)".
  - **Tests (built):** unit — `build-status.test.ts` (7: final statuses, the step of each status and
    failed stage, the working text, advice for every code, Retry only for the codes that may pass and
    never for `REJECTED`), `builds.api.test.ts` (4), `routes.test.ts` (`gameBuild`), `editor-tabs.test.ts`
    (a page inside a tab). Component — `build-status-panel.test.tsx` (42: loading; queued, scanning
    and processing with their steps, text and progress; one test per failure code with its advice and the
    worker's reason; ready with the engine, by hand or unknown; polling stops at a final status and
    `onFinished` once, none for a build already ended; Retry and its pending and failed states; Upload a
    different build; `REJECTED` never offers Retry; Set the start file `PATCH` then retry, its failure,
    and no HTML file; no actions without `canChange`; Stop processing per status, not while uploading or
    once asked, its result, pending and failure; the load error with Try again), `build-log.test.tsx` (3),
    `build-detail.test.tsx` (11), `game-builds-tab.test.tsx` (13, 7 new: no panel before an upload, the newest build's panel and its link, following a new upload, the game loaded again when the build ends, a new build already ready not counted as one that ended on screen, no actions in the bin, the `#build-upload` anchor), `game-build-detail-tab.test.tsx`
    (3), the shell (a build's trail) and the page test (2). Admin unit tests 926 → 1007; `pnpm check` 55 of 55; three shuffled runs of the build, games, lib, page and upload tests (476) pass. Browser — `game-build-status.spec.ts`
    (3): `html5-minimal.zip` followed on the tab to "This version is ready." with every step done, its
    page (trail, Clean scan, the log) and back; `html5-no-index.zip` asks for the start file, `menu.html`
    is chosen and the build ends `READY` with it; `evil-path-traversal.zip` is rejected with no button, the
    new-upload link and Show log to `#build-log`; axe on the tab and the page. With the upload spec it
    passed three times in Chromium, Firefox and WebKit (72 of 72) before Stop processing was added; with
    it, the status spec passes three times in the three browsers again (27 of 27), and the full Chromium
    suite passes (165). Mutation testing: 88 changes to the helpers, the panel, the queries, the calls, the
    log, the detail page, the tabs, the shell, the route and the page; 82 caught at first. The six that
    lived now have tests (a queued build with a stage left over, an ended build read again, no new upload
    for any failure without the permission, the first HTML file sent when none is chosen, no HTML files
    row when none were found, a new build already ready not counted as one that ended on screen), so 88 of
    88.

- [x] **P2-AD-18 — Build history** — Built (2026-12-12)
  - **Do:** Build the version history table on the Builds tab: version, status, size, uploaded by, date,
    Active tag, actions (preview, activate, delete inactive).
  - **Where:** `features/game-builds/components/build-history-table.tsx`, `app/(panel)/games/[gameId]/builds/`
  - **Depends on:** P2-AD-17
  - **Done when:** the table reflects new uploads without a manual refresh.
  - **Tests:** component — actions shown only for allowed statuses and permissions; the active build has no
    Delete.
  - **Plan change (built):** the row actions are built with the steps that make them work: this step gives
    the table and its **Open** row action; **Preview** comes with P2-AD-19 and **Activate** and **Delete**
    with P2-AD-20, each with its rule of which builds and permissions get it, so the test "actions shown
    only for allowed statuses and permissions; the active build has no Delete" moves there. The table is
    `BuildHistoryTable` in `features/game-builds/components/build-history-table.tsx` (columns in
    `build-history.columns.tsx`), placed by the Builds tab in features/games; no route file changes. The
    status panel reads the newest build alone (`useNewestBuild`, a page of one), as the history's page is
    in the address. Step 8's note on a live game's upload is added here, as P2-AD-16 left it out.
  - **Built (2026-12-12):** `listBuilds(gameId, params)` takes the page; `buildKeys.list(gameId, params?)`
    (without `params`, every page, which the upload and the panel refresh); `useNewestBuild` and
    `useBuildHistory` (previous page kept while the next loads; read again every five seconds,
    `HISTORY_POLL_MS`, while a build on the page is not final). The columns: version (link to its page,
    Active tag, note), status (or "Files deleted"), size, uploaded by, uploaded; Open in the row menu;
    "No versions yet" when empty. The tab adds the **Version history** section and the live-game note.
  - **Tests (built):** unit `builds.api.test.ts` (4, the list sends the page); component
    `build-history-table.test.tsx` (10: rows and cells, "Files deleted", unknown values, the page from the
    address, the Open action, polling every five seconds that stops once every row is final, no polling
    when all are final, the empty state, a load error, the previous page kept while the next loads, the
    note only when present) and `game-builds-tab.test.tsx` (16, 4 new: the newest build read as a page of
    one, the history section, the live note, no note for an unpublished game). Admin unit tests
    1007 → 1020; `pnpm check` 55/55; the touched folders three times in shuffled order, 489 passed each
    time. Browser `tests/game-build-history.spec.ts` (two uploads become Version 1 and Version 2, newest
    first, the panel shows Version 2, axe, a version opens its page): 9/9 in Chromium, Firefox and WebKit
    three times each; full Chromium suite 166 passed. In Playwright's Firefox a second file chooser from
    the same input sometimes never opens (the input's click fires, no chooser event; 3 of 6 runs), so the
    second upload sets the input's files directly; a second ZIP pick in a real Firefox is checked by hand
    in P2-AD-24. Mutation: 22 changes, 20 caught at first; the kept previous page and the note condition
    got tests, then 22/22.

- [x] **P2-AD-19 — Private preview** — Built (2026-12-12)
  - **Do:** Build the preview screen: fetch a preview URL (the token is in its path, P2-BE-19), render the
    sandboxed frame on the preview address through the shared game player, device switcher, fullscreen, reload, token refresh, player event
    panel, "Private preview" banner. Allow the frame source in the CSP for this route only.
  - **Where:** `features/game-builds/components/game-preview-frame.tsx`,
    `app/(panel)/games/[gameId]/builds/[buildId]/preview/`
  - **Depends on:** P2-AD-17; backend preview-token endpoint and preview serving; `packages/game-adapters`.
  - **Done when:** a `READY` build plays in the preview; a build that is not `READY` cannot be previewed.
  - **Tests:** component — messages from an unexpected origin are ignored; token refresh before expiry.
    End-to-end — no admin cookie is sent to the game domain; a preview address without a token is refused;
    a `fetch` from the previewed game to the admin API, with the admin cookie attached, is refused with `403`.
  - **Plan change (P2-AD-18):** add **Preview** to the version history's row menu
    (`BuildHistoryTable` `rowActions`) and to the ready card of the status panel, for a `READY` build
    whose files are kept, with `games.preview`; test that it is shown only then.
  - **Plan change (P2-BE-19):**
    - `POST …/preview-token` (`games.preview`) returns `{ url, expiresAt }`. The URL is the build's entry
      page on `preview-{gameKey}.<GAME_DOMAIN>/{token}/{buildId}/…`. A build that is not `READY`, or whose
      files were deleted, gets `409`.
    - The game's documents may be framed only by `ADMIN_ORIGIN` (`frame-ancestors`), so the screen must
      run on that origin. Its CSP `frame-src` needs `{GAME_DOMAIN_PROTOCOL}://preview-*.{GAME_DOMAIN}`.
    - Once the token expires, every file of the preview answers `403`. Refresh the URL before
      `expiresAt`, and reload the frame with the new one.
    - `tests/e2e/scenarios/05-admin-previews-the-game.spec.ts` shows how to route the preview host to a test proxy
      in the browser tests.
  - **Plan change (P2-FE-14):** the player does the preview part
    ([FE-0021](../../frontend/decisions/FE-0021-admin-preview-source-and-debug-log.md)):
    - Render `GamePlayer` (or `useGamePlayer` with `GamePlayerStage`, for Reload and Fullscreen buttons) from
      `@zappyo/game-adapters` with `previewSource={url}`. The game is the build's runtime configuration
      as a `HostedPlayableGame` (`buildId` and `entryPoint` of this build); the player refuses a URL that is
      not this build's entry page on its preview host (`invalid-preview-source`).
    - `hosting` is `{ gameDomain, protocol, siteOrigin: ADMIN_ORIGIN }`: add `GAME_DOMAIN` and
      `GAME_DOMAIN_PROTOCOL` to the admin configuration, and `@zappyo/game-adapters` to its dependencies
      (its Tailwind already scans the player folder).
    - Token refresh: pass the new URL as `previewSource`. A running game keeps its frame; the next Restart
      or Retry uses the new URL. "Reload" is the player's Restart (or a new React `key` for a fresh player).
    - Player event panel: `usePlayerDebugLog()`; spread `log.events` into the player and draw
      `<PlayerDebugLogList entries={log.entries} />`, with `log.clear` for a Clear button.
  - **Plan change (built):**
    - The CSP source is `{GAME_DOMAIN_PROTOCOL}://*.{GAME_DOMAIN}`: CSP has no `preview-*` pattern (a
      wildcard stands only for whole labels). The game's own `frame-ancestors` keeps framing to the admin
      origin. `proxy.ts` gives it to the preview path only (`isBuildPreviewPath`).
    - A policy belongs to the loaded document, so the preview is always loaded in full: its links are plain
      `<a>` (`RowAction.fullPageLoad` for the row menu) and `useFullPageLoad` reloads a preview reached by a
      route change, showing "Opening the preview…" until then
      ([AD-0011](../decisions/AD-0011-build-preview-loaded-in-full.md)).
    - The player's settings come from `commonGamePlay` in `@zappyo/validation`, moved there from the API's
      public mapper so the preview and the website read them the same way (`engineOf` and
      `ENGINES_NEEDING_WEBGL` moved with it). The engine is the build's (the hand-chosen one first).
    - A draft with no devices chosen yet is previewed as playable on every device (publishing still needs
      one); without this a new game's first build could not be previewed.
    - Three widths (Desktop, Tablet 820 px, Phone 390 px); phone landscape is left out, as the frame keeps
      the game's own shape.
    - The screen sits under the editor's tabs (`GameBuildPreviewTab` in `features/games`; the trail ends
      "Preview"), like the build's detail page.
  - **Built (2026-12-12):** `lib/build-preview.ts` (`isPreviewable`, `previewRefreshDelay`: one minute
    before `expiresAt`, never under five seconds; `toPreviewGame`), `createPreviewToken` and
    `usePreviewAddress` (no retry, no refetch on focus, renewed on the timer even in a background tab),
    `GamePreviewFrame` (`useGamePlayer` + `GamePlayerStage`, Reload as a new key, Fullscreen, device
    radios, **Player events** with Clear), `BuildPreview` (back link, "Preview of version N", **Private
    preview** tag, untrusted note, each waiting and failure state, the renewal-failure alert), the page
    (`games.preview`, hosting from the server's configuration), **Preview** on the ready card and in the
    history's row menu (`games.preview`, ready, files kept, a start file), `GAME_DOMAIN` and
    `GAME_DOMAIN_PROTOCOL` in the admin configuration, `@zappyo/game-adapters` as a dependency.
  - **Tests (built):** unit and component: `commonGamePlay` 9; `build-preview` (previewable rules, refresh
    delay, the preview game); `GamePreviewFrame` 6 (wrong-origin messages dropped, `invalid-preview-source`
    refused, the renewed address used by the next frame, widths, Fullscreen, Clear); `BuildPreview` 10
    (each state, the renewal on the timer, the renewal failure); `useFullPageLoad` 3; the card, the row menu
    (`RowActionsMenu`: a full-page-load action is a plain link), the tabs, the trail, the page guard, env,
    routes and the frame policy. Admin 1020 → 1077, validation 317 → 326, API 349 (the moved test
    replaced); `pnpm check` 55/55; the touched admin folders three times in shuffled order, 516 passed each
    time, and 517 after the row-menu test. Browser `tests/game-build-preview.spec.ts` (Preview from the card: a full load, the preview's
    policy frames the game hosts and the build page's does not, Play, no cookie to the game host, sandbox,
    Phone width, axe on the panel, Reload, no CSP report; from the row menu, then the trail and Back: the
    page loads itself in full and plays): 6/6 in Chromium, Firefox and WebKit; full Chromium suite 168
    passed. End-to-end scenario 5 adds
    the panel's own screen through the real proxy (no cookie reaches the game host; the game's `POST` to
    the admin API with the admin cookie attached gets `403 CSRF_FAILED`, with the game's own policy switched
    off to reach the API): 30/30 on the five projects. The scenario now removes the games and files it seeds
    (it left them behind before). Mutation: 34 changes; 32 caught at first, the row
    menu's plain link got its test, and the `proxy.ts` path check is caught by the browser spec: 34/34.

- [x] **P2-AD-20 — Activate, roll back and delete builds** — Built (2026-12-12)
  - **Do:** Activate with confirm (worded as publish-version or rollback depending on the build's age);
    Delete inactive build with confirm; refresh history and header.
  - **Where:** `features/game-builds/`
  - **Depends on:** P2-AD-18; backend activate and delete endpoints.
  - **Done when:** the Active tag moves at once and the previous build stays in history.
  - **Tests:** component — confirm wording for forward and back; `409` when another admin activated first.
    End-to-end — spec scenarios 9 and 10.
  - **Plan change (P2-AD-18):** **Activate** and **Delete** go in the version history's row menu
    (`BuildHistoryTable` `rowActions`, after **Open**). Test there that each is shown only for the builds
    and permissions allowed (`builds.activate`, `builds.delete`) and that the active build has no Delete
    (moved from P2-AD-18).
  - **Plan change (P2-BE-20):** two activations are not refused. They run one after the other, and each
    answers `{ gameId, activeBuildId, previousBuildId }`. To spot another admin's activation, compare
    `previousBuildId` with the active build the screen showed. If they differ, say which build was
    replaced and refresh the history. Replace the `409` test with that. Activating the build that is
    already active answers `200` with `previousBuildId` equal to it and changes nothing. A build that is
    not `READY`, or whose files were deleted, gets `409 INVALID_STATE_TRANSITION`.
  - **Plan change (P2-BE-23):** `DELETE …/builds/{buildId}` (`builds.delete`) answers `204`. Offer it for
    any build that is not active and not `QUEUED`, `SCANNING` or `PROCESSING` (the API answers `409
    INVALID_STATE_TRANSITION` for those; show its message, which says to make another version live or to
    cancel first). The row stays: show it in the history as "Files deleted" (`filesDeletedAt` set), with
    preview, activate and retry hidden. A `503 SERVICE_UNAVAILABLE` means the build is deleted but its files
    are not queued for removal yet: say so and offer Delete again (the daily purge also retries it).
  - **Plan change (built):**
    - Activate is only in the version history's row menu (not on the ready card), as the P2-AD-18 change
      said; the flow doc's ready card points there.
    - "Refresh history and header": the Active tag moves on every cached page of the history at once
      (`setQueriesData`), then the history, the builds read on their own and the game (its "Active build"
      line) are read again, without the dialog waiting for them.
    - A version whose files are already marked deleted keeps **Delete**, worded "Remove the files of
      version N again?": that is how the admin queues the removal again after a `503`. The API's `503`
      message is shown in the dialog, which stays open to try again; the history is read again either way.
    - Neither action is offered for a game in the bin (the API answers `404` for it).
    - End-to-end: the scenarios' config now starts the worker, and scenarios 9 and 10 mark the game
      published in PostgreSQL (publishing through the API is scenario 7, with P2-AD-21) and check the build
      the public game resource plays.
  - **Built (2026-12-12):** `activateBuild` and `deleteBuild`, `useActivateBuild` and `useDeleteBuild`,
    `lib/build-actions.ts` (`canBeActivated`, `canBeDeleted`, `isRollback`, the confirm wording,
    `activatedMessage` naming a version another admin made live), **Activate** and **Delete** in
    `BuildHistoryTable`'s row menu (new props `gameTitle`, `activeBuild`, `canActivate`, `canDelete`,
    `onActiveBuildChanged`), and the Builds tab passing the permissions, the bin rule and the game refresh.
    `tests/e2e/fixtures/game-builds.ts`, scenarios 9 and 10.
  - **Tests (built):** unit `build-actions` 9; the API calls 2; history table 17 more (Activate and Delete
    shown only where allowed, the confirm wording forward and back, the tag moving before the history is
    read again, the replaced version named, a `409` in the dialog, delete and its toast, a `503` keeping the
    dialog with the row then "Files deleted", the again-wording); the Builds tab 4 (the "Active build" line
    follows an activation; the rollback wording from the game's live version; no actions without permission
    or in the bin). Admin 1077 → 1108; `pnpm check`
    55/55; the touched folders three times in shuffled order, 346 passed each time. End-to-end scenario 9
    (upload, make live, publish, a second upload leaves the live version and the public build alone, then
    made live) and 10 (roll back with axe on the dialog, the public build follows, the newer version's files
    deleted and no longer offered Activate, the live one never Delete): all 55 scenario runs pass on the
    five projects. Mutation: 23 of 23 caught (the one that dropped the game's live version from the history first survived;
    the rollback-wording test on the Builds tab now catches it).

### Publication

- [x] **P2-AD-21 — Publish checklist and status actions** — Built (2026-12-12)
  - **Do:** Build the Publication tab: checklist with links to the tab that fixes each line; actions Publish,
    Schedule (date-time in local time with zone shown), Cancel schedule, Send for review, Hide, Archive, each
    with the confirm text from [../game-management-flow.md](../game-management-flow.md). Handle
    `422 GAME_NOT_READY` by refreshing the checklist.
  - **Where:** `features/games/components/publish-checklist.tsx`, `status-actions.tsx`, `schedule-dialog.tsx`
  - **Depends on:** P2-AD-12 to P2-AD-15, P2-AD-20; backend publish, schedule, hide and archive endpoints.
  - **Done when:** Publish is impossible until every required line is green, in the UI and on the server.
  - **Tests:** unit — checklist lines from game data; component — Publish disabled while a line is missing;
    `422` highlights the missing lines; only allowed transitions are offered for each status.
  - **Plan change (P2-BE-02):** the backend has an emergency **Disable** and an **Enable** action
    (`POST …/disable`, `POST …/enable`, `games.publish`), each with a required reason. Offer both here, with a
    confirm dialog, and show a disabled game's state in the header.
  - **Plan change (P2-BE-21):** the endpoints are built.
    - **Cancel schedule** is `POST …/cancel-schedule` (`SCHEDULED` → `DRAFT`). **Schedule** on a scheduled
      game moves its time; it is refused for a published game ("Hide it first").
    - Offer only the actions of the status table in `kyp/backend/game-pipeline.md` section 11. **Send for
      review** needs `games.edit`; the others need `games.publish`. An archived game offers Publish and
      Schedule.
    - `GET …/publish-check` answers `{ isReady, missing }` with the requirement keys; the `422` of publish
      and schedule has the same object in `error.details`. The orientation line is green once the Game
      configuration has been saved.
    - A disabled game cannot be published or scheduled: `409` with "This game is disabled. Enable it before
      publishing it." `isReady` does not include the disable switch; read `isDisabled` from the game.
    - Every action answers the whole game (`AdminGame`); replace the cached game with it.
  - **Plan change (P2-AD-11):** add `publication` to `BUILT_TABS` with a page at
    `[gameId]/publication/page.tsx`. The header already shows the status badge, "Disabled" and View on site
    (published, not in the bin; `WEB_ORIGIN` as `webOrigin` in `PanelConfig`). Each checklist line links to
    `routes.gameTab(id, requirementTab(key, game.integrationMethod))`, and `usePublishCheck(id)` is the
    query to refresh. Every action answers the whole game: put it in `gameKeys.detail(id)`.
  - **Plan change (built):**
    - The tab opens with `games.view` (as every editor tab) and shows the checklist to every viewer; each
      action asks its own permission, and with none the tab says which is missing. The flow doc's
      "Needs: `games.publish`" for Step 6 now says so.
    - The recommended hints are how to play, controls and a screenshot; the meta title and description
      join them with the SEO tab (Phase 4), as the game has no meta fields yet.
    - A `422` or `409` closes the dialog and is said above the checklist (`role="alert"`): the `422`'s
      `details` go into the cached publish check and mark its lines until the next action that goes
      through; a `409` reads the game again and uses the API's words when the game was disabled
      meanwhile. Any other failure stays in the dialog.
    - Schedule checks for a future time before sending (the API checks again); on a scheduled game it is
      titled "Change when … is published?" and starts from the chosen time.
    - Featured toggle and homepage placement stay for Phase 3; duplicate and delete come with P2-AD-22. On
      the games list, Hide and Archive remain bulk actions (P2-AD-09) and the row menu stays Open.
    - End-to-end scenarios 7 (publish) and 11 (hide, the admin half) are built with this step, as 9 and 10
      were with P2-AD-20; the admin helper `makeTestGameReady` gives a game every requirement through the
      API, with an external address marked checked in PostgreSQL.
  - **Built (2026-12-12):** `changeGameStatus`, `scheduleGame`, `setGameDisabled` and `useGamePublication`;
    `lib/publication.ts` (`checklistLines`, `recommendedHints`, `offeredActions`, `permissionOf`,
    `goLiveBlockedReason`, the confirm texts, labels, toasts and `statusLine`); `PublishChecklist`,
    `StatusActions` (with the reason dialog for Disable and Enable), `ScheduleDialog` and
    `GamePublicationTab`; the page `[gameId]/publication/page.tsx` (`games.view`), `publication` in
    `BUILT_TABS`. Browser helpers `fillPublishRequirements`, `missingForPublish` and `makeTestGameReady`
    (`apps/admin/tests/support/games.ts`), `tests/e2e/fixtures/publication.ts`, scenarios 7 and 11; the
    Publication route in the role matrix.
  - **Tests (built):** unit `publication.test.ts` 18 (the seven lines and their tabs, an external game's
    line, refused lines, the hints, the actions from each status, Enable for a disabled game, nothing in the
    bin, Send for review with `games.edit` alone, the blocked reasons, the confirm texts, the status line);
    the API calls 6 (each status change, schedule, the switch both ways); the tab 24 (missing lines linked
    and Publish off with its reason, the hints, a failed checklist, the actions for four statuses and two permission sets and the bin, Publish updating
    the header, four more actions with their dialogs, a `422` marking its line with its link kept, then
    cleared by the next action, a `409` read again, a `409` for a disabled game, a `503` kept in the dialog,
    the future-time rule, Schedule sending the ISO time and its toast, moving a scheduled time, Disable with
    a required reason, Enable); the editor shell, tab and page tests updated. Admin 1108 → 1158; `pnpm
    check` 55/55; the games, app and feedback tests three times in shuffled order, 308 passed each time.
    Browser `game-publication.spec.ts` (3: a new game's checklist with axe and a link to the Media tab;
    a ready game through Publish, Hide, Schedule, Cancel schedule, Disable, Enable and Archive with axe on
    each kind of dialog; a game that stopped being ready refused by the server with the line marked) passes
    in Chromium, Firefox and WebKit (9 of 9); the role matrix passes; `game-editor.spec.ts` now counts six
    tabs, and the full Chromium suite passes (171). End-to-end scenarios 7 and 11 pass on
    the five projects (10 of 10), and the whole scenario suite passes (65 of 65). Mutation: 32 changes; 30 caught at first, and the two that lived (the
    mark kept after a later success, the Fix link hidden on a marked line) now have tests, so 32 of 32.

- [x] **P2-AD-22 — Duplicate, trash and restore** — Built (2026-12-12)
  - **Do:** Duplicate (new draft without builds). Soft delete with Undo toast. `/games/trash` with Restore and
    Delete forever (typed confirmation).
  - **Where:** `features/games/`, `app/(panel)/games/trash/`
  - **Depends on:** P2-AD-09; backend duplicate, delete and restore endpoints.
  - **Done when:** a deleted game can be restored with its builds; Delete forever removes it.
  - **Tests:** component — Undo restores; typed confirmation enforced; gated by `games.delete`.
  - **Plan change (P2-AD-11):** the editor opens a game in the bin read only ("This game is in the bin, so
    it cannot be changed. Restore it first."). Offer Restore there too, or link to `/games/trash`.
  - **Plan change (P2-BE-29):** Delete forever is `POST /v1/admin/games/{gameId}/delete-forever`
    (`games.delete`, `204`). It is refused with `409 INVALID_STATE_TRANSITION` while a build is uploading or
    being processed (show the API's message) and with `503` when the cleanup cannot be queued (nothing is
    deleted; try again).
  - **Plan change (built):** the panel says **bin**, as its other screens already do, so `/games/trash` is
    titled **Bin** and the toasts and dialogs say "moved to the bin". Duplicate and Move to bin are in the
    games list's row menu and in a last section of the Publication tab, **Copy or remove**; the games list's
    header links to the Bin for `games.delete`. Restore is offered in the editor's read-only line for a game
    in the bin (with `games.delete`) as well as in the Bin. Duplicate opens the copy at once rather than
    staying on the list. Move to bin is asked first ("It leaves the website at once."), as Step 12 of the
    flow already said.
  - **Built (2026-12-12):** `duplicateGame`, `moveGameToBin`, `restoreGame` and `deleteGameForever` with
    their hooks; `lib/game-bin.ts` (the two confirm texts, the toasts); `hooks/use-move-to-bin.ts` (moves the
    game, then the toast with Undo, which restores it); the games list's row menu (Open, Duplicate, Move to
    bin) and Bin link; `GamesBinScreen` on `/games/trash` (`requirePermission('games.delete')`, the list with
    `deleted: 'only'`, a "Moved to the bin" column, Open, Restore and Delete forever with the title typed, an
    empty state); `CopyAndBinActions` at the end of the Publication tab, hidden for a game in the bin or an
    admin with neither permission; Restore in the editor shell's read-only line. Also fixed: the build upload
    test "asks before the tab closes…" (P2-AD-16) checked the leave guard right after the screen changed,
    while the guard follows the upload's state in an effect a moment later; it now waits for it (it failed
    once in CI on the P2-BE-29 commit).
  - **Tests (built):** unit `game-bin.test.ts` (3), the API calls 2 more (19), `routes.test.ts` (the Bin
    route); component `games-screen.test.tsx` 5 more (24: the row menu by permission, Duplicate opens the copy,
    Move to bin asks, the row leaves and Undo brings it back, the Bin link only with `games.delete`),
    `games-bin-screen.test.tsx` (6: the list asks for the bin, Restore, Delete forever needs the exact title,
    a refusal stays in the dialog, the empty state, the actions by permission), `copy-and-bin-actions.test.tsx`
    (7), `game-editor-shell.test.tsx` 3 more (21: Restore in the read-only line, not without `games.delete`,
    an error toast when it fails), the Bin page (2). All admin unit and component tests pass (1186 in 143
    files) and `pnpm check` passes. Browser `game-bin.spec.ts` (4: Duplicate opens the draft copy; Move to bin
    and Undo; the Bin restores one game and deletes another forever with its title typed, with no axe
    findings; a game in the bin opens read only with Restore) passes in Chromium, Firefox and WebKit (12 of
    12); the role matrix has the Bin and passes (9 of 9), and the full Chromium suite passes (175).
    Mutation: 25 changes, 25 caught.

- [x] **P2-AD-23 — Dashboard additions** — Built (2026-12-12)
  - **Do:** Add real cards to the dashboard: games by status and the latest builds with their status.
  - **Where:** `features/dashboard/`
  - **Depends on:** P2-AD-09, P2-AD-17; backend counts endpoint.
  - **Done when:** the numbers match the games list filters.
  - **Tests:** component — four states; cards link to the filtered list.
  - **Plan change (P2-BE-25):** one call, `GET /v1/admin/dashboard` (`dashboard.view`), gives
    `gamesByStatus` (every status, games not in the bin, so each number matches the list filtered by that
    status), `buildsInProgress`, `buildsFailed` and `recentBuilds` (the five newest builds with game id,
    title, version and status). `recentBuilds` is `null` for an admin without `games.view`: hide that card
    then, rather than showing it empty. There is no list of builds across games to link the build numbers
    to yet; link each recent build to its game's Builds tab.
  - **Plan change (built):** the numbers sit on the welcome page, in a **Games and builds** section between
    the greeting and the shortcuts, and only with `dashboard.view` (the page itself stays open to every
    signed-in admin). Each recent build links to its own build page (inside the Builds tab, which stays
    marked) rather than to the tab, so the admin lands on that version's steps and log. The in-progress and
    failed numbers are not links, as the note above says. The four states are loading shapes, the failure
    with Try again, the cards, and "No games yet" (with New game for `games.create`) when there is no game
    and no build.
  - **Built (2026-12-12):** `getDashboard` and `useDashboard` (read again each time the page opens);
    `lib/dashboard-cards.ts` (every status in the workflow's order with its label, number and the games
    list filtered by it; the total; when there is nothing to count); `DashboardNumbers` with the three cards
    **Games by status** ("4 games outside the bin.", each line a link named by the status and its number),
    **Builds** (In progress, Failed in the danger colour when above 0) and **Latest builds** (game title,
    version, time and status badge; hidden when `recentBuilds` is `null`; "No builds yet."); the `/` page
    passes it to `WelcomeScreen` only with `dashboard.view`.
  - **Tests (built):** unit `dashboard-cards.test.ts` (3: the statuses in order with their links; each link
    is read by the games list as that status filter; the total and the empty check), the call (1); component
    `dashboard-numbers.test.tsx` (9: loading; the status lines and links; the build numbers; the latest builds
    linked to their pages; "No builds yet." and "1 game"; hidden without `games.view`; the empty state with
    and without New game; a failure with its request id, then Try again), `welcome-screen.test.tsx` 1 more
    (the numbers between the greeting and the shortcuts), the `/` page (2: the numbers only with
    `dashboard.view`). All admin unit and component tests pass (1202 in 147 files) and `pnpm check` passes.
    Browser `dashboard.spec.ts` 2 more (5): the Draft, Published and Archived numbers each match the total
    of the games list the link opens (read again until both agree, as other tests add games meanwhile); a
    new upload is listed among the latest builds and opens its build page, with no axe findings; the three
    earlier tests and the axe check in both themes still pass with the numbers shown. Chromium 5 of 5,
    Firefox and WebKit 10 of 10; the role matrix checks the section and `GET /dashboard` for every role
    (9 of 9), and the full Chromium suite passes (177). Mutation: 23 changes; 22 caught at first, and
    the one that lived ("1 games") now has a test, so 23 of 23.

- [x] **P2-AD-25 — Bulk Set category** — Built (2026-12-12)
  - **Do:** Add **Set category** (`games.edit`) to the game table's bulk bar: a dialog with the category
    choice (each category by its path, `categoryPathOptions` and `useCategoryTreeChoices` from
    `components/pickers/`) and a line saying the category becomes each game's primary category and is
    added to its categories; then `POST /v1/admin/games/bulk` with `{ action: 'SET_CATEGORY', gameIds,
    categoryId }`, the toast or `BulkResultsDialog` as for the other bulk actions.
  - **Where:** `features/games/components/set-category-dialog.tsx`, `games-screen.tsx`,
    `lib/bulk-actions.ts`; `DataTable` bulk actions gain a way to open a dialog of their own (today they
    only confirm).
  - **Depends on:** P2-AD-09, P2-AD-12.
  - **Done when:** an admin with `games.edit` sets the primary category of several games at once, and a
    game the API refuses is listed with its reason.
  - **Tests:** component — the action shows only with `games.edit`; the dialog needs a category before it
    sends; the body sent; all done is a toast, a refusal opens the results dialog. Browser — two games set
    to a new category, their category column changing.
  - **Note (P2-AD-12):** added because the game table's bulk bar (P2-AD-09) can only confirm, not ask for
    a value, and the Basic tab did not need it.
  - **Plan change (built):** the dialog is the panel's confirm dialog with the category select inside, so
    it has the same Cancel, busy state and failure line as every other question; a request that fails as a
    whole (`503`, a category deleted meanwhile) keeps its reason in the dialog. The `DataTable` change is
    small: a bulk action without `confirm` already ran at once, so Set category opens its dialog from
    `onAction` and resolves when the dialog closes; resolving `false` (Cancel) keeps the rows selected,
    anything else unselects them as before. The words are "2 games put in Action / Shooter" and "These games
    were not put in Action / Shooter:".
  - **Built (2026-12-12):** `SetCategoryDialog` (`features/games/components/set-category-dialog.tsx`):
    "Set the category of 2 games", the line about the primary category, a **Category** select with every
    category by its path (`useCategoryTreeChoices`, `categoryPathOptions`; a loading shape, or Try again if
    the tree fails), and **Set category**, off until a category is chosen; it sends `POST /games/bulk` with
    `{ action: 'SET_CATEGORY', gameIds, categoryId }`. In `games-screen.tsx` the action is in the bulk bar
    only with `games.edit`; the outcome goes to the same toast or `BulkResultsDialog` as the other actions
    (`showOutcome`). `lib/bulk-actions.ts`: `BulkOutcomeSpec` (only the words an outcome needs),
    `SET_CATEGORY_LABEL` and `setCategoryOutcomeSpec`. `DataTable`: `BulkAction.onAction` may resolve
    `false` to keep the selection. Also fixed: the build upload test "tries again now and then…"
    (P2-AD-16) checked the retry timer right after the message showed, while the timer starts in an effect
    a moment later; it now waits for it (it failed once in CI on the P2-AD-23 commit, like the leave-guard
    test fixed with P2-AD-22).
  - **Tests (built):** component `games-screen.test.tsx` 5 more (29): Set category only with `games.edit`
    and not in the danger colour; the dialog's line, the categories by path, and Set category off and
    sending nothing until one is chosen; the body sent, the toast, the selection cleared and focus on the
    heading; a refused game listed with the API's reason; a failed request's reason in the dialog, then
    Cancel keeping the game chosen and focus back on Set category. `data-table.test.tsx` 1 more (18): an
    action resolving `false` keeps the rows selected, then a done one clears them. All admin unit and
    component tests pass (1208 in 147 files) and `pnpm check` passes. Browser `games.spec.ts` 1 more (4): three
    games chosen, one moved to the bin through the API meanwhile, Set category off until a category is
    chosen, axe on the dialog, then "2 of 3 games put in …" listing the game in the bin, focus back on the
    heading, and the new category in the two games' category column; Chromium 4 of 4, Firefox and WebKit 8
    of 8, and the full Chromium suite passes (178). Mutation: 15 changes; 14 caught; the one that
    lived (focus moved to the heading after a set) was code the `DataTable` already does when the bulk bar
    goes, so it was removed: 14 of 14.

### Settings

- [x] **P2-AD-26 — Games settings: trusted external domains and build retention** — Built (2026-12-12)
  - **Do:** Build the first group of the settings screen, `/system/settings/games` (`settings.manage`): the
    trusted external domains as a list editor (one domain per row, no `https://`, lowercased, no repeats,
    at most 200) with a line saying an added domain can take up to five minutes to work on the website and a
    removed one stops being framed within five minutes; "Inactive versions kept per game"
    (`keptInactiveBuilds`, 1–50) and "Only delete versions older than … days"
    (`inactiveBuildMinAgeDays`, 0–365). `GET`/`PUT /v1/admin/settings/games`: a `PUT` replaces the whole
    group, so the form sends every field it read, with the group's `updatedAt` for the stale check. Add
    the System › Settings sidebar item and the route to the role matrix. The `DOMAIN_NOT_ALLOWED` line on
    the Game configuration tab gains "Add it to the trusted domains" for an admin with `settings.manage`,
    opening this screen.
  - **Where:** `features/settings/` (the group form and its schema), `app/(panel)/system/settings/games/`,
    `features/games/components/external-url-check.tsx` (the link).
  - **Depends on:** P2-AD-14; backend settings group `games` (P2-BE-22, P2-BE-23).
  - **Done when:** an admin adds a domain, and an external game on it then passes **Check URL**; the
    retention numbers save and come back after a reload.
  - **Tests:** component — a domain with `https://` or a path refused on its row; repeats refused; the
    numbers' limits; the body sends every field with `updatedAt`; stale dialog; read only without
    `settings.manage` (and the route hidden); the add-it link only with `settings.manage`. Browser — add a
    domain, check an address on it (the local HTTPS test site, as the API tests use, or the failure line
    changing from the domain to the next check), remove it again; axe; role matrix.
  - **Note (P2-AD-14):** added because P2-BE-22 asked for a Games settings section that the Game
    configuration tab cannot hold, and the settings screen (P7-AD-07) is Phase 7: this step builds its
    first group and the `SettingsNav` it will grow from. Phase 7 adds the other groups.
  - **Plan change (built):** the trusted domains are a text box, one domain per line, not a row per
    domain: the same as the host lists on the Game configuration tab (P2-AD-14), easy to paste 200 into,
    and each message names the wrong line. There is no read only form: the route and the sidebar item need
    `settings.manage`, so whoever sees the form may save it; the test "read only without
    `settings.manage`" became the page refusing and the item hidden (page test, role matrix).
    `/system/settings` opens the first group, so the role matrix lists `/system/settings/games`. The
    dashboard gains a Settings shortcut, as it has one per sidebar section. The browser test checks an
    address on a `.test` domain that does not resolve: refused at the domain first, then, once trusted,
    failing at the next line ("The page answers"), the second choice the step allowed.
  - **Built (2026-12-12):** `/system/settings/games` (`settings.manage`) is `GamesSettingsScreen`
    (`features/settings/components/games-settings-screen.tsx`) under the page header "Settings" and the
    exported `SettingsNav` (one link per group, the open one marked with `aria-current`). The form has two
    sections: **External games** with **Trusted external domains** (`DomainLinesSchema` in
    `features/settings/lib/games-settings.ts`: no `https://` or path, no repeats, at most 200, each wrong
    line named, the value lowercased) and the five-minute line; **Old versions** with **Inactive versions
    kept per game** (1–50) and **Only delete versions older than (days)** (0–365). A save sends the whole
    group with the `updatedAt` it loaded (`null` while never saved) and then the saved one; a `409` opens
    the stale dialog, whose **Load the latest version** reads the API again. A load error offers Try again.
    `/system/settings` redirects to it. `settings.api.ts` (`getGamesSettings`, `saveGamesSettings`) and
    `settings.queries.ts` (`settingsKeys`, `useGamesSettings`, `useFetchLatestGamesSettings`,
    `useSaveGamesSettings`, which keeps the saved group in the cache). `routes.settings()`,
    `routes.settingsGroup(group)`, the System › Settings sidebar item and its dashboard shortcut. On the
    Game configuration tab, a check refused with `DOMAIN_NOT_ALLOWED` adds "Add it to the trusted domains
    in the Games settings, then check the address again." for an admin with `settings.manage`.
  - **Tests (built):** component — `games-settings-screen.test.tsx` (5): the defaults under the marked
    section; the whole group saved from `updatedAt: null`, lowercased, kept in the cache, then saved from
    the saved version; a wrong line and both numbers over their limits shown and nothing sent; the stale
    dialog, Load the latest version past a cache that is still fresh, and a save from the latest version;
    Try again after a load error. `games-settings.test.ts` (6): lines trimmed and lowercased, `https://`, paths,
    addresses and repeats refused with the line named, 201 domains refused as a whole, the form values and body round trip, every number limit, the group answer.
    `settings.api.test.ts` (2), the two page tests (4), `routes.test.ts` and `navigation.test.ts`, and
    `game-configuration-form.test.tsx` (+1: the link only for `DOMAIN_NOT_ALLOWED` and only with
    `settings.manage`). Admin unit tests 802 → 821; `pnpm check` 55 of 55; three shuffled runs of the
    games, settings, form, page, lib and dashboard tests (332) pass. Browser — `games-settings.spec.ts`
    (3): a refused domain followed by its link from the Game configuration tab to the settings, axe, the
    domain and a retention number saved and kept after a reload, then the domain line passing on the next
    check, with no link; a wrong line shown and nothing saved; the stale dialog from a save made through the
    API, then the latest version loaded and saved with both domains. Each test holds the settings lock
    (`tests/support/settings.ts`) and writes the values it read back after it ends. `role-matrix.spec.ts`
    (the page and `GET /settings/games` for each role, the sidebar) and `dashboard.spec.ts` (8 shortcuts)
    updated. The settings and Game configuration specs pass three times in Chromium, Firefox and WebKit
    (72 of 72); the full Chromium suite passes (153). Mutation testing: 37 changes to the settings code,
    routes, sidebar and the link; 34 caught at first; the three that lived (whole days, the cache kept after
    a save, the reload past a fresh cache) now have tests, so 37 of 37.

### End-to-end

- [x] **P2-AD-24 — Phase 2 end-to-end suite**
  - **Do:** Add the admin-driven scenarios from [../testing.md](../testing.md): 2, 3, 4, 5, 6, 7, 9, 10,
    11–12 (admin half), 13, 14, 15, 21, 22. Extend the role matrix with the Phase 2 routes. Accessibility
    scan of every new screen.
  - **Where:** `tests/e2e/scenarios/` (one file per scenario), `tests/e2e/fixtures/`, `tests/fixtures/`;
    the role matrix in `apps/admin/tests/role-matrix.spec.ts`
  - **Depends on:** all steps above; real test builds in `tests/fixtures/`.
  - **Done when:** the suite passes in CI with real Unity WebGL, Phaser and HTML5 Canvas builds and an
    authorised external URL.
  - **Tests:** this step is the tests.
  - **Plan change (frontend P2-FE-15, 2026-12-06):** the frontend's real-build verification is built with
    this step, on the same harness (API, worker, game-host proxy, website): each real build uploaded,
    processed, published and played on the website's game page to `playing` on desktop and phone (see
    that step's test list). Record the results in [../../frontend/game-player.md](../../frontend/game-player.md)
    section 14.
  - **Manual check (added with P2-AD-18):** in a real Firefox, pick a second ZIP from the Builds tab's
    upload after a first one finished (Playwright's Firefox sometimes opens no second file chooser, so
    `game-build-history.spec.ts` sets the input's files for the second upload).
  - **Plan change (built in parts, 2026-12-12):** the step is built in three parts. **Part A** (built): the
    admin-driven scenarios that need no website (2, 4, 6, 13 and 14 admin halves, 21, 22) and the role
    matrix's Phase 2 rows. **Part B**: the website joins the harness and plays the uploaded real builds
    (frontend P2-FE-15), the website half of 13 and 14. **Part C** stays blocked on the owner: scenario 3
    (and the Unity variants of 4 and 5) need a real Unity WebGL build, and scenario 15 an authorised
    external game address the API's check can reach. Scenarios 5, 7, 9, 10 and 11 (admin half) were built
    with P2-BE-19, P2-AD-21, P2-AD-20 and P2-AD-21. The accessibility scans are each screen's own (axe in the
    browser tests of P2-AD-02 to P2-AD-26); the scenarios do not repeat them.
  - **Built, part A (2026-12-12):** `tests/e2e/scenarios/02-admin-creates-a-category.spec.ts` (made in the
    form from the tree's New category, shown in the tree, then chosen as a game's primary category on its
    Basic tab), `04-the-system-processes-the-game.spec.ts` (`game-header-samples.zip` followed through
    every stage to Ready; its page shows the start file, a clean scan and the log; storage holds exactly the
    build's file count under its own folder), `06-admin-adds-game-metadata.spec.ts` (the Basic, Media and
    Game configuration tabs fill every requirement but the build: the publish check and the checklist miss
    only "A ready active build"), `13-admin-integrates-a-phaser-game.spec.ts` and
    `14-admin-integrates-an-html5-canvas-game.spec.ts` (our example builds uploaded, detected as Phaser and
    HTML5, the SDK's loading events suggested only for the SDK build, made live and played in the private
    preview through the real game host), `21-draft-assets-are-protected.spec.ts` (a processed, live build of
    a draft game: `404` on the public host, `403` on the preview host without a token and straight from
    storage, `404` from the public resource; once published the live build is served and a newer version
    that is not live is not) and `22-malicious-archives-are-rejected.spec.ts` (path traversal, zip bomb, a
    PHP file and the EICAR test file: each rejected with its message and code, no Retry, nothing in the
    games bucket). New helpers: `tests/e2e/fixtures/game-host.ts` (the proxy container, `askProxy`,
    routing `*.games.localhost` to it, the preview screen's Play; moved out of scenario 5) and
    `fixtures/integrations.ts` (scenarios 13 and 14); `game-builds.ts` gains `makeLive` and `buildDetail`.
    The role matrix gains a seeded game, build and category (SQL, removed after the file) and the rows for
    the game's tabs, its build page and preview (`games.preview`), the category form, and the game, runtime
    configuration, publish check, builds, build, category and upload limits reads.
  - **Tests (built, part A):** the new and changed scenarios pass on all five projects (80 of 80: Desktop
    Chromium, Firefox and WebKit, Phone Chromium and WebKit); the role matrix passes in Chromium, Firefox and
    WebKit (27 of 27). Checked against real faults: serving a draft game's build (scenario 21), no SDK
    suggestion from the worker (13) and a long description no longer required (6) each fail their scenario,
    3 of 3.
  - **Built, part B (2026-12-12):** the website joins the harness: `tests/e2e/playwright.config.ts` builds
    and starts it on port 3102 after the admin panel (against the test API, which gets `WEB_ORIGIN`), and
    `tests/e2e/real-builds/game-page.spec.ts` with `fixtures/website.ts` plays the uploaded Canvas, Phaser
    and SDK example builds, a never-ready build and a desktop-only game on the real game page through the
    game host: the website half of scenarios 13 and 14 and the frontend's P2-FE-15, part 1 (its notes list
    the checks). `fixtures/game-host.ts` gains slow and never-answered paths.
  - **Changed (2026-12-12, for the phase exit criteria):** scenario 22 also uploads `evil-symlink.zip` (a
    symbolic link to `/etc/passwd`): rejected with "The archive contains unsafe content." and
    `UNSAFE_PATH`, nothing stored. Passes on the five projects; with the worker's symbolic-link check
    turned off it fails.
  - **Tests (built, part B):** the whole suite (scenarios and real builds) passes on all five projects
    (140 of 140 runs: 115 of the scenarios and 25 of the real builds, on Desktop Chromium, Firefox and WebKit, Phone Chromium and WebKit). They found a real fault: in WebKit an SDK game was shown before it was ready (fixed in the player, frontend [FE-0022](../../frontend/decisions/FE-0022-wait-for-a-late-sdk-hello-after-load.md)). Checked against real faults: 4 of 4 caught (listed in the frontend plan's P2-FE-15).
  - **Plan change (owner, 2026-12-14):** scenario 15 is no longer blocked: it uses a real game from one of
    the owner's sources (a MarketJS demo game, `marketjs.com`) and runs in CI only, where the site can be
    reached ([decision 0022](../../decisions/0022-third-party-game-test-runs-only-in-ci.md)). Scenario 3
    and the Unity variants of 4 and 5 still wait for a Unity WebGL build.
  - **Built, part C — scenario 15 (2026-12-14):**
    `tests/e2e/scenarios/15-admin-integrates-an-external-game.spec.ts`. A game with every other requirement
    filled is switched to the external method; the admin adds `marketjs.com` to Trusted external domains on
    the Games settings screen, enters the game's address on the Game configuration tab and presses Check
    URL: the API fetches the page for real, and all four checks must pass (HTTPS, trusted domain, the page
    answers, the page allows being embedded). The game is published from the Publication tab and played on
    the website's game page: the frame's address is the game's, loading ends, Restart works and the frame
    holds the game's own page (a frame the CSP blocks would be left on an error page). The test holds the
    Games settings lock and puts the settings back after. It is skipped unless `E2E_EXTERNAL_GAMES=true`,
    which the CI scenarios job sets; the end-to-end website reads the trusted domains every second
    (`WEB_TRUSTED_DOMAINS_MAX_AGE_SECONDS=1`, frontend P2-FE-15).
  - **Tests (part C, so far):** locally, without the flag, the test is skipped on all five projects; with the
    flag (Desktop Chromium) it saves the domain and checks the address, and stops at "The page answers:
    failed", as the sandbox cannot reach the site; the settings are back to empty afterwards. First CI run
    (2026-12-14): on all five projects the real check passed, the game was published and the frame held the
    MarketJS page; only the last check failed, because the game's `<body>` has no height of its own. The
    test then checked that the game's script sized its canvas. Second CI run (2026-12-14): the same steps
    passed on all five projects, and the canvas was there but never sized: inside a frame on our test site
    the game's own script does not start it (on its own page it does), which is the game site's choice. The
    test now checks what Zappyo is responsible for: the frame holds the game's own page (its title
    "Cool Pong" and its canvas). Third CI run (2026-12-14, commit 5bd7c28): scenario 15 passes on all five
    projects, with no retry.
  - **Built, part D — engine samples in the preview (2026-12-14):**
    `tests/e2e/real-builds/engine-samples-preview.spec.ts` runs the open-source Three.js, PlayCanvas and
    Godot samples ([decision 0023](../../decisions/0023-open-source-engine-samples-as-test-builds.md))
    through `fixtures/integrations.ts`, as scenarios 13 and 14 do: upload, processing, the engine shown on
    the build detail and the Game configuration tab, no SDK loading events suggested, made live and played in
    the private preview through the game host. `integrateEngineGame` now also takes a built archive (the
    Godot sample is made at test time). Tests: passes in Desktop Chromium and WebKit and Phone Chromium and
    WebKit, in the sandbox and in CI (2026-12-14); skipped in headless Desktop Firefox, which has no WebGL
    in either.
  - **Built, part E — scenario 3 and the Unity variants of 4 and 5 (2026-12-15, at the owner's request):**
    the open-source Unity sample (decision 0023, amended: a real Unity 6 WebGL 2 build with Brotli files)
    joins `engine-samples-preview.spec.ts`: the admin uploads the Unity ZIP, the worker processes it (ClamAV
    included) and the build detail and Game configuration tab show "Unity WebGL", it is made live, and in the
    private preview its page marks its loading screen finished once Unity has started.
    `integrateEngineGame` now returns the game's frame for that check. Tests: passes in the sandbox in
    Desktop Chromium and WebKit and Phone Chromium and WebKit; skipped in headless Desktop Firefox (no
    WebGL). The step is ticked once it passes in CI.
  - **Tests (part E, CI):** passes in CI (CI run 49459434323, commit cf021d3, 2026-12-15) on Desktop Chromium and WebKit and Phone Chromium and
    WebKit, skipped in Firefox (no WebGL); the scenarios job: 182 passed, 8 skipped. With it the suite passes
    in CI with real Unity WebGL, Phaser and HTML5 Canvas builds and an authorised external URL, so the step
    is ticked. Unity's other compression modes are recorded in the frontend's P2-FE-15 and the backend's
    P2-BE-26.
  - **Extended (2026-12-15):** `engine-samples-preview.spec.ts` also previews the Gzip and uncompressed
    Unity variants re-packed from the sample (decision 0023), each to the "Unity started" mark; they pass in
    Desktop Chromium and WebKit and Phone Chromium and WebKit (skipped in Firefox, no WebGL).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Publish checklist, build status helpers, slug handling, URL-check result mapping | Vitest |
| Integration | Upload sessions, processing status, preview tokens and activation against the real API, Redis, worker and Garage (through the end-to-end environment) | Playwright |
| End-to-end | Scenarios 2–7, 9–15, 21, 22; role matrix for Phase 2 routes; accessibility | Playwright |
| Manual checks | Upload a large real Unity build on a slow connection; preview on a real phone; both themes | — |

## Definition of done

- [x] All steps ticked. (P2-AD-24 last, 2026-12-15.)
- [x] All tests listed above pass in CI. (CI run 50470290464, commit 2d75caa, 2026-12-19: "Browser tests
  (admin, Chromium / Firefox / WebKit)" and "Browser tests (scenarios, all browsers)" green, with the unit
  tests in "Format, lint, type-check, unit tests, build". The manual checks are not done: no large Unity
  build exists, and real-device checks wait until after launch, [decision
  0038](../../decisions/0038-owner-launch-answers.md) points 14 and 15; both themes are scanned by axe in
  the browser tests.)
- [x] Lint and type-check pass. (The same CI run.)
- [x] Each supported engine is marked verified only after its real build passed. (2026-12-19: the panel
  claims no engine; the engine tables in [../../backend/game-pipeline.md](../../backend/game-pipeline.md)
  section 15 and [../../frontend/game-player.md](../../frontend/game-player.md) section 14 call Construct and
  Unity's decompression fallback not verified, decision 0038 point 14.)
- [x] kyp docs updated: [../screens.md](../screens.md), [../game-management-flow.md](../game-management-flow.md),
      [../roles-and-permissions.md](../roles-and-permissions.md), [../folder-structure.md](../folder-structure.md).
      (Checked against the code in P2-PL-07 part 1, 2026-12-14; nothing in them depends on the two builds.)

## Docs to update when this plan is finished

- [../game-management-flow.md](../game-management-flow.md) — replace "target design" with what was built; fix any message that changed.
- [../security.md](../security.md) — the final sandbox and frame rules used by the preview.
- [../decisions/README.md](../decisions/README.md) — status of AD-0006.
- [../README.md](../README.md), [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| — | Nothing: P2-AD-24's Unity scenarios passed in CI on 2026-12-15 with an open-source Unity 6 build (decision 0023). | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: AD-0006 accepted; only the production game domain is still open. |
| 2026-12-05 | Recorded the owner's answers of 2026-12-05: games are served under `play.zappyo.games` (decision 0016), so P2-AD-19 is no longer blocked and its test also covers a request from the previewed game to the admin API; embedding permission for the external sites is confirmed, so scenario 15 is no longer blocked. |
| 2026-12-05 | Reviewed against Phase 1 as built (P1-PL-11). The scenarios' folder is `tests/e2e/scenarios/` (P1-PL-10), and the role matrix lives in `apps/admin/tests/`. Test admins have two-factor off unless a test asks for it (decision 0019). The P2-PL-01 review still runs at phase start. |
| 2026-12-06 | Reviewed at phase start (P2-PL-01). The `dangerouslySetInnerHTML` lint rule already exists (`packages/config/eslint/react.js`): P2-AD-04 adds the viewer to its allowed files. The storage CORS rule is set in P2-PL-03; upload screens add `STORAGE_PUBLIC_ENDPOINT` to `connect-src`, and the preview route adds the preview hosts to `frame-src`, as `lib/security-headers.ts` already notes. The preview URL comes from the API with its token in the path (P2-BE-19). Phaser and HTML5 Canvas builds are made by us (P2-FE-12), so only the Unity scenarios wait for the owner. |
| 2026-12-06 | P2-AD-21 also offers the emergency Disable and Enable actions, each with a reason (P2-BE-02). |
| 2026-12-06 | P2-BE-07: the API refuses video uploads for now, so P2-AD-13 offers a preview GIF only. The media list (`GET /v1/admin/media`) also answers `games.edit` and `categories.manage`, so the picker works with the host form's permission. |
| 2026-12-06 | P2-BE-06: note added to P2-AD-16 on sending folders file by file (manifest first, exact-size `PUT`s, 64 MB per file). |
| 2026-12-06 | P2-BE-19: note added to P2-AD-19 (the preview-token answer, `frame-ancestors` on the admin origin, `frame-src` for the preview hosts, refreshing before expiry). |
| 2026-12-06 | P2-BE-20: note added to P2-AD-20 (activations are serialised, not refused; detect another admin's by `previousBuildId`). |
| 2026-12-06 | P2-BE-22: note added to P2-AD-14 (**Check URL** saves through `PUT …/external-source`, a message per `failure` code, `422 EXTERNAL_URL_INVALID` for a published game, and a **Games** settings section for the trusted domains list). The external URL failure table in game-management-flow.md section 2b now lists every code. |
| 2026-12-06 | P2-BE-23: notes added to P2-AD-14 (the `games` settings group gains the build retention fields; a `PUT` sends the whole group; saving the runtime configuration rewrites stored headers in the background) and P2-AD-20 (delete a build: which builds offer it, `filesDeletedAt` rows in the history, the `503` case). |
| 2026-12-06 | P2-BE-24: note added to P2-AD-09 (bulk bar: request, permission per action, per-game results; the manual order is saved as a ranked list from the list sorted by manual order). |
| 2026-12-06 | P2-BE-25: note added to P2-AD-23 (the dashboard response, `recentBuilds` is `null` without `games.view`, links). |
| 2026-12-06 | P2-FE-08: note added to P2-AD-14 (the website frames the trusted domains within five minutes of a change; say so under the list editor). |
| 2026-12-06 | P2-FE-14: note added to P2-AD-19 (the shared player takes the preview URL as `previewSource`; hosting, token refresh and the debug log). |
| 2026-12-06 | P2-AD-24 also builds the frontend's real-build verification (P2-FE-15) on the same harness. |
| 2026-12-06 | P2-AD-01 built: `SortableList` and `SortableTree` (AD-0008). The tree takes any number of levels, because categories nest three deep. Notes added to P2-AD-05 (the move is a `PATCH` of the parent, then the order), P2-AD-09, P2-AD-13 and P2-AD-15 (which use `SortableList`). |
| 2026-12-06 | P2-BE-28: note added to P2-AD-02 (the upload limits come from `GET /v1/admin/upload-limits`). |
| 2026-12-06 | P2-AD-02 built: the image upload widget on our own upload client instead of Uppy (AD-0009), the admin CSP's media and upload origins, the worker in the admin browser tests, the test origins in the storage CORS rule. Notes added to P2-AD-03 (reuse the media calls and keys) and P2-AD-16 (`uploadFile`, no Uppy). |
| 2026-12-06 | P2-AD-03 built: the media library at `/media`, the details panel, `MediaPickerDialog` and `MediaField`; the media calls moved to `components/media`; `useLocalTableState` for lists inside dialogs; `clickUntil` for Firefox in the browser tests; `/media` in the role matrix. Notes added to P2-AD-04 (the image button uses the picker), P2-AD-06 (the category resource gains `icon` and `banner` summaries) and P2-AD-13 (`MediaField` per image). |
| 2026-12-07 | P2-AD-04 built: `RichTextField` on TipTap with the fixed toolbar, the link dialog and the media picker for images, and `RichTextViewer` on DOMPurify, both on the rich-text rules now shared with the API sanitiser in `@zappyo/validation` (AD-0010); `PanelConfigProvider` for the media base URL; Escape leaves the text for the toolbar. The link dialog accepts web, `mailto:` and site-path addresses (plan change). Notes added to P2-AD-06, P2-AD-12 and P2-AD-15 (use `RichTextField` and `RichTextViewer`). |
| 2026-12-07 | P2-AD-05 built: the categories tree at `/categories` (`features/categories/`): reorder and nest by dragging, the keyboard or the row menu, each move saved at once (`PATCH` of the parent when it changes, then `PUT` of the order) and the tree reloaded after any failure; hide, show and feature from the row menu; Visible and Hidden looks in the status badge; Categories in the sidebar, the dashboard and the role matrix. Edit and New category moved to P2-AD-06, merge and delete to P2-AD-07 (plan change); notes added to both. |
| 2026-12-07 | P2-AD-06 built: the category form at `/categories/new` and `/categories/[categoryId]` (name, slug, parent limited to where it fits, icon and banner, description, shown, featured; a taken slug on the slug field); Edit in the row menu and New category on the tree; `MediaFormField` and the conflict code in `conflictAsFieldError`; the API's category resource gains `icon` and `banner`. Browser tests now delete the categories they make (`tests/support/categories.ts`) and type into the editor with `typeInEditor`. Notes added to P2-AD-07 and P2-AD-13. |
| 2026-12-07 | P2-AD-07 built: merge and delete from the categories tree's row menu, with the receiving category chosen in the dialog, typed confirmation for a merge, and the reason when subcategories block either; `ConfirmDialog` fields, `confirmDisabled` and `fallbackFocusTo`, the opener passed to `RowAction.onSelect`, `PageHeader` `headingRef`; `lib/category-choices.ts`; `tests/support/games.ts`. Note added to P2-AD-08. |
| 2026-12-07 | P2-AD-08 built: `/tags` with the tags table, create and edit in `TagDialog`, `MergeTagDialog` with a tag search, delete from the row menu; `DataTable` `fallbackFocusTo`; `routes.tags()`, the Tags sidebar item and dashboard shortcut; `tests/support/tags.ts` and `createTestGame` `tagIds`. Notes added to P2-AD-09 and P2-AD-12. |
| 2026-12-07 | P2-AD-09 built: `/games` with the game table (filters, search, sorts in the URL), the bulk bar gated per action with `BulkResultsDialog` for refused games, and `GameOrderEditor` for the manual order; `routes.games()` and `routes.game(id)`, the Games sidebar item and dashboard shortcut; the API category tree read with `games.view`, list rows with `createdAt`; `useUrlTableState` ignores filters at their default. Notes added to P2-AD-10, P2-AD-11 and P2-AD-12. |
| 2026-12-12 | P2-AD-10 built: `/games/new` with `NewGameScreen` (title, slug, integration method as the new `RadioField`), a taken slug shown with a free one to try (worked out in the admin, as the API sends none), the new draft opening on `routes.gameTab()` (Builds, or Game configuration for an external URL); New game on `/games`. Note added to P2-AD-11 (tab routes, `sampleAdminGame`). |
| 2026-12-12 | P2-AD-11 built: the game editor shell at `/games/[gameId]` (header with status and View on site from the new admin `WEB_ORIGIN`, a tab bar of routes with warning dots from `publish-check`, read only without `games.edit` or in the bin, not-found); Game configuration and Builds as read-only summaries until their steps (plan change). Notes added to P2-AD-12 to P2-AD-16, P2-AD-21 and P2-AD-22. |
| 2026-12-12 | P2-AD-12 built: the Basic tab, now the first tab of the game editor, with every Basic field, `CategoryPicker` (one primary, by path) and `TagInput` (debounced search) as form fields, the published slug warning, the stale dialog naming categories and tags, and read only without `games.edit` or in the bin; `AppForm` `readOnly` and `valueText`. The tag list API is read with `games.edit` too (P2-BE-04 note). P2-AD-25 (bulk Set category) added. Notes added to P2-AD-13 to P2-AD-15 and P4-AD-04. |
| 2026-12-12 | Admin unit and component tests may take 15 seconds each (`testTimeout` in `apps/admin/vitest.config.ts`), as CI ran the 101-game order test past the 5-second default; the one-off limit on the Basic save test is gone. `kyp/adminpanel/testing.md` says why and keeps tests fast. |
| 2026-12-12 | P2-AD-13 built: the Media tab, with each image's shape and advised size, a warning (not a refusal) for a smaller image, ordered screenshots in the new `MediaListFormField`, the preview GIF, and the social image kept for the SEO tab; the screenshot order saves with the form. The media `PUT` now checks `updatedAt` and answers the whole game (P2-BE-09 note). Notes added to P2-AD-15, P3-FE-12 and P4-AD-02. |
| 2026-12-12 | P2-AD-14 built: the Game configuration tab with Game setup (method, locked while published or scheduled; devices; active version and engine), Game address (Check URL with a line per check, Check again, the refused address on the field) and Player settings (the runtime configuration, hosts and parameters one per line); the engine is synced to the active build and the external-source `PUT` is stale-checked (backend P2-BE-09 and P2-BE-22 notes). The entry point stays read only (plan change); a failed build's Set entry point moves to P2-AD-17. P2-AD-26 (Games settings: trusted domains, build retention) added, starting the Phase 7 settings screen (P7-AD-07 note). Note added to P2-AD-15. |
| 2026-12-12 | P2-AD-26 built: `/system/settings/games` with `SettingsNav`, the trusted external domains one per line (named wrong lines, no repeats, 200 at most, lowercased) and the build retention numbers, saved as a whole group with its `updatedAt` and the stale dialog; `/system/settings` opens it; the System › Settings sidebar item and dashboard shortcut; the Game configuration tab links a refused domain to it for an admin with `settings.manage`. Plan change: a text box one per line instead of a row per domain, and no read-only form, as the route needs `settings.manage`. `tests/support/settings.ts` holds a lock so tests change the settings one at a time. |
| 2026-12-12 | P2-AD-15 built: the Content tab at `/games/[gameId]/content` with How to play, Features, Tips and tricks and More about the game (tables) in rich text and `ControlsEditor` (rows of a key and an action, added, reordered by grip or buttons, removed, empty rows left out, the missing part of a half-filled row named on its box, 30 at most); every field saved with the loaded `updatedAt`, the stale dialog naming the controls. The read-only browser tests switch back to the super admin in a `finally`. |
| 2026-12-12 | P2-AD-16 built: the Builds tab (`GameBuildsTab`) with the build upload (`GameBuildUpload`): the limits first, a ZIP (chosen or dropped) or a whole folder (without OS leftovers) checked before sending, straight to storage with progress, speed and time left, Pause and Resume from what storage holds, carrying on by itself after a dropped connection, Cancel deleting the session, the leave-page guard. The upload client gained resuming; the folder client sends file by file. Plan change: the tab lives in `features/games`; the upload starts on choosing; Cancel has no confirm. |
| 2026-12-12 | P2-AD-17 built: `features/game-builds` with the build status panel (steps, the stage in words, progress, Stop processing, the ready, failed and rejected cards with Retry only where it can help, Set the start file, Upload a different build, Show log), polling every two seconds until a final status; the newest build's panel on the Builds tab; the build's page `/games/[gameId]/builds/[buildId]` inside the game editor (About this build, Detection, Safety checks, Log). Stop processing added to the step (plan change); the engine names moved to `lib/game-type-labels.ts`. |
| 2026-12-12 | P2-AD-18 built: the version history on the Builds tab (`BuildHistoryTable`: version with the Active tag and note, status or Files deleted, size, uploaded by, date, Open; the page in the URL; read again while a build on it is on its way), the status panel reading the newest build alone, and the live-game note on the upload. Preview, Activate and Delete move to P2-AD-19 and P2-AD-20 with their tests (plan change). |
| 2026-12-12 | P2-AD-19 built: the private preview at `/games/[gameId]/builds/[buildId]/preview` (`BuildPreview`, `GamePreviewFrame` on the shared player, the address renewed a minute before it ends, three widths, Reload, Fullscreen, Player events), Preview on the ready card and in the row menu, the game hosts in `frame-src` on that route only, and the screen always loaded in full (AD-0011). Plan changes: `*.GAME_DOMAIN` as the CSP source, `commonGamePlay` moved to `@zappyo/validation`, a draft with no devices previewed on all, no phone-landscape width. Scenario 5 now covers the panel's own screen. |
| 2026-12-12 | P2-AD-20 built: Activate (a newer version or a rollback, worded as such) and Delete (files only) in the version history's row menu with confirm dialogs; the Active tag moves at once and the game's Active build line follows; an activation by another admin in the meantime is named; a `503` on delete keeps the dialog to try again. The end-to-end config starts the worker; scenarios 9 and 10 added. |
| 2026-12-12 | P2-AD-21 built: the Publication tab with the publish checklist (each missing line linked to its tab, recommended hints), only the status changes the status and permissions allow, Publish and Schedule off until ready and enabled, Schedule in the admin's time zone, the emergency Disable and Enable with a reason; a `422` marks the missing lines, a `409` reads the game again. End-to-end scenarios 7 and 11 added; `makeTestGameReady` for browser tests. |
| 2026-12-12 | P2-BE-29: note added to P2-AD-22 (the Delete forever endpoint and its refusals). |
| 2026-12-12 | P2-AD-22 built: Duplicate (opens the copy) and Move to bin (asked first, Undo in the toast) in the games list's row menu and the Publication tab's Copy or remove section; the Bin at `/games/trash` with Restore and Delete forever (title typed); Restore in the editor's read-only line (plan change: the panel's word is bin). The flaky build-upload leave-guard test now waits for the guard. |
| 2026-12-12 | P2-AD-23 built: the Games and builds section on `/` for `dashboard.view` (games by status linked to the filtered list, builds in progress and failed, the latest builds linked to their pages and hidden without `games.view`), with loading, failure and empty states (plan change: a recent build links to its own page). |
| 2026-12-12 | P2-AD-25 built: Set category in the game table's bulk bar (`games.edit`) with its own dialog (the categories by path, off until one is chosen), the toast or the results dialog for refused games; a `DataTable` bulk action may resolve `false` to keep the selection (plan change: the dialog is the confirm dialog with the select inside). |
| 2026-12-12 | P2-AD-24 part A built: scenarios 2, 4, 6, 13 and 14 (admin halves), 21 and 22, the game-host and integration helpers, and the role matrix's game, build and category rows. Part B (the website and P2-FE-15) is next; part C (Unity, the external address) waits for the owner. |
| 2026-12-12 | P2-AD-24 part B built: the website joins the end-to-end harness and plays the uploaded real builds (frontend P2-FE-15, part 1), which is also the website half of scenarios 13 and 14. Part C (Unity, the external address) waits for the owner. |
| 2026-12-12 | Scenario 22 gains the symbolic-link archive, the last malicious archive the phase exit criteria name. |
| 2026-12-14 | Owner: run the external game test in CI. P2-AD-24 part C, scenario 15, built against a real MarketJS game; it runs only where `E2E_EXTERNAL_GAMES=true` (CI, [decision 0022](../../decisions/0022-third-party-game-test-runs-only-in-ci.md)). |
| 2026-12-14 | P2-AD-24 part C: the second CI run showed the external game's own script does not start inside our frame; scenario 15 now checks the loaded page. Part D: the open-source engine samples are previewed in the admin panel (`real-builds/engine-samples-preview.spec.ts`, decision 0023). |
| 2026-12-14 | P2-AD-24 parts C and D: CI passed scenario 15 on all five projects and the sample previews in the four projects with WebGL. |
| 2026-12-14 | Blocked items: only the Unity scenarios wait. |
| 2026-12-14 | P2-PL-07 review, admin part: the preview token is now audit-logged as `game_builds.preview_issued` (AD-0006 required it; `createPreview` wrote nothing), with an integration test. game-management-flow, screens, roles-and-permissions, folder-structure, security.md, AD-0006 and getting-started now match the code. Status `Blocked`: P2-AD-24 waits for the Unity WebGL and Construct builds. |
| 2026-12-15 | P2-AD-24 part E: scenario 3 and the Unity variants of 4 and 5 run with the open-source Unity 6 Brotli build (decision 0023, amended), previewed until Unity has started; ticked once CI passes. |
| 2026-12-15 | P2-AD-24 ticked: part E passed in CI (CI run 49459434323, commit cf021d3, 2026-12-15). Status: every step ticked; no blocked items. |
| 2026-12-15 | P2-AD-24 extended: the preview test also runs the re-packed Gzip and uncompressed Unity variants. |
| 2026-12-16 | Decision 0028 section 8: the upload client's core moved to `@zappyo/upload-client`; `services/upload-client.ts` is the admin adapter (note under P2-AD-02, AD-0009 update). The unit tests and the upload browser tests (image upload, build upload, media, build status, history and preview) pass unchanged. |
| 2026-12-19 | Definition of done checked in the phase review (P2-PL-07), after the owner's answer that closes Phase 2 ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14). Evidence: CI run 50470290464 (commit 2d75caa), all 12 jobs green. Status `Done`. |
