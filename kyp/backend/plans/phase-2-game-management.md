# Phase 2 — Universal Game Management · Backend

| | |
|---|---|
| **Status** | Done, with exceptions accepted by the owner (2026-12-19, [decision 0038](../../decisions/0038-owner-launch-answers.md) point 14): Construct and Unity's decompression fallback are not verified, because no build exists; every other engine passes the pipeline test with a real build |
| **Area** | Backend |
| **Depends on** | Backend Phase 1 done; platform steps P2-PL-01 to P2-PL-03 in [../../plans/phase-2-game-management.md](../../plans/phase-2-game-management.md) (plan review, fixtures, ClamAV and local game hosts) |
| **Last updated** | 2026-12-19 |

## Goal

An admin can create a game, upload a ZIP or folder, watch it being scanned and processed, preview it
privately on an isolated host, publish it, upload a new version without disturbing the live one, and roll
back. Categories, tags and media exist. The pipeline is proven with real builds, not only with samples.

## Read first

- [../game-pipeline.md](../game-pipeline.md) — the whole file
- [../storage.md](../storage.md), [../jobs-and-worker.md](../jobs-and-worker.md), [../database-design.md](../database-design.md) (sections 4, 5)
- [../security.md](../security.md) (sections 1, 4, 10), [../testing.md](../testing.md) (section 3)
- [../decisions/BE-0004-staged-resumable-build-processing.md](../decisions/BE-0004-staged-resumable-build-processing.md),
  [../decisions/BE-0005-atomic-active-build-pointer.md](../decisions/BE-0005-atomic-active-build-pointer.md),
  [../decisions/BE-0007-proxy-served-game-files-and-preview-token.md](../decisions/BE-0007-proxy-served-game-files-and-preview-token.md)

## In scope / Out of scope

- **In:** categories, tags, media library and image processing, games (create, edit, media, runtime config),
  upload sessions (ZIP and folder), the full processing pipeline, engine detection, build versions, private
  preview, activate and rollback, publication workflow and scheduling, external URL method, custom
  configuration, cleanup jobs, bulk actions, minimal dashboard counts.
- **Out:** public read endpoints and search (Phase 3), except the one published game the minimal game page
  needs (P2-BE-27); SEO fields and redirects on slug change (Phase 4);
  per-game ad settings beyond the on/off flag (Phase 5); developer submissions (Phase 6).

## Steps

### Schema and contracts

- [x] **P2-BE-01 — Tables for the catalogue and games**
  - **Do:** Migration for `categories`, `tags`, `media_assets`, `games`, `game_builds`,
    `game_runtime_configs`, `upload_sessions`, `game_media`, `game_categories`, `game_tags`, with the
    partial unique indexes, check constraints and indexes in [../database-design.md](../database-design.md).
  - **Where:** `packages/database/prisma/`.
  - **Depends on:** P1-BE-06.
  - **Done when:** the migration applies cleanly and the doc matches the schema.
  - **Tests:** integration — duplicate slug refused, allowed again after soft delete; a `PUBLISHED` game
    without an active build or external URL is refused by the check constraint; `(game_id, version_number)`
    is unique.
  - **Built (2026-12-06):** migration `20261206034057_add_games_and_catalogue` (Prisma's SQL plus hand-written
    check constraints); `prisma migrate dev` then finds no drift. `games.search_vector` waits for P3-BE-01
    and `games.developer_id` / `upload_sessions.submission_id` for P6-BE-01, as nullable additions. Chosen
    here: `age_classification` values `ALL_AGES` (default), `CHILD_DIRECTED`, `TEEN`, `MATURE` (glossary);
    `game_builds.upload_session_id` is `NO ACTION` so a game deleted for good takes its builds and uploads
    with it. `packages/database/src/games-schema.integration.test.ts` (17 tests): duplicate slugs on games,
    categories and tags refused and allowed again after soft delete; slug and game-key formats; `PUBLISHED`
    refused without a build or external URL and without `published_at`; `SCHEDULED` refused without a time;
    `(game_id, version_number)` unique; the active-build pointer cleared when its build row goes; one asset
    per single-image role but many screenshots; used media, used categories and parent categories cannot be
    deleted; deleting a game for good removes its child rows. Removing the publish check from the migration
    fails 2 tests. Details in [../database-design.md](../database-design.md) section 4.

- [x] **P2-BE-02 — Contracts for this phase**
  - **Do:** Zod schemas for categories, tags, media, games, runtime config, upload sessions, builds, job
    payloads, and the build error codes. Public and admin shapes kept separate.
  - **Where:** `packages/validation/src/{categories,tags,media,games,game-builds,uploads,jobs}/`.
  - **Depends on:** P1-BE-05.
  - **Done when:** every route in this plan has request and response schemas.
  - **Tests:** unit — each schema accepts a valid example and refuses unknown keys, over-long strings and
    bad enums; runtime config refuses sandbox flags and permissions outside the allowlists.
  - **Plan change (P2-BE-01):** the enum lists must equal the database enums of P2-BE-01 (including
    `age_classification` and `build_processing_stage`); add a unit test that compares them with the generated
    Prisma enums so the two cannot drift. The runtime config's loading timeout is 5 to 600 seconds, as the
    check constraint allows.
  - **Built (2026-12-06):** `packages/validation/src/` gains `categories/`, `tags/`, `media/`, `games/`
    (`game-enums.ts`, `games.schemas.ts`, `runtime-config.schemas.ts`), `game-builds/`, `uploads/`, the job
    specs in `jobs/game-processing.jobs.ts`, `jobs/media-processing.jobs.ts` and five more in
    `jobs/maintenance.jobs.ts`, and shared helpers in `common/` (`formats.ts`: SHA-256, host name, `https://`
    URL, date, relative file path, upload file name; `sort.ts`: `sortValues()` and `parseSort()`;
    `updates.ts`: `LoadedUpdatedAtSchema`, `atLeastOneChange`). Every request body is a strict object.
    Build error codes are `BUILD_ERROR_CODES`; the API codes `GAME_NOT_READY` and `CATEGORY_HAS_GAMES` are in
    `ERROR_CODES` (later steps add the codes they need). `@zappyo/test-fixtures` takes `BuildErrorCode` and
    the stage names from the contract. Tests: a table of 24 request contracts each accepts a valid example
    and refuses an unknown key, over-long text and a bad enum (`test/contract-checks.ts`); runtime config
    refuses sandbox flags, browser permissions, SDK capabilities and hosts outside the allowlists; upload
    manifests refuse paths that leave the folder; every Phase 2 schema converts to JSON Schema for the API
    docs; `packages/database/src/enums.test.ts` compares 14 enums with the generated Prisma enums. Choices
    made here are in the Plan change notes of P2-BE-03, P2-BE-05, P2-BE-09, P2-BE-12, P2-BE-21 and P2-BE-22.

### Catalogue

- [x] **P2-BE-03 — Categories module** — Built (2026-12-06)
  - **Do:** Admin CRUD, tree with a maximum depth of 3 and no cycles, reorder, visibility and featured
    flags, merge into another category, delete refused while games use it unless a target is given.
    Maintain `games_count`.
  - **Where:** `apps/api/src/modules/categories/`.
  - **Depends on:** P2-BE-01, P2-BE-02.
  - **Done when:** all admin category routes in [../api-design.md](../api-design.md) work with `categories.manage`.
  - **Tests:** unit — depth and cycle rules. Integration — CRUD; reorder; merge moves games and removes the
    source; delete with games gives `422 CATEGORY_HAS_GAMES`; audit entries written; permission refusals.
  - **Plan change (P2-BE-02):** the admin list returns every category flat, in tree order, with `parentId`
    and `depth` (`AdminCategoryTreeSchema`), so a create beyond `CATEGORY_MAX_COUNT` (500) is refused. The
    delete target is the query parameter `targetCategoryId`. `AdminCategorySchema` also has `allGamesCount`
    (games of any status), which decides whether a delete needs a target.
  - **Built (2026-12-06):** `categories.rules.ts` (tree order, depth and cycle checks, complete sibling
    list; 7 unit tests), repository, mapper, service, admin routes and `index.ts`, registered in `app.ts`.
    Every tree change takes one transaction-level advisory lock, so two moves at once cannot build a loop.
    New `422` codes `CATEGORY_HAS_CHILDREN` (merge or delete of a category with subcategories),
    `CATEGORY_TOO_DEEP` and `CATEGORY_CYCLE`. Merge and delete-with-target move every game link (each game
    keeps the target once), move primary categories to the target and recount the target's
    `games_count` (published games not in the bin); the source is soft-deleted, which frees its slug. The
    icon and banner must be images in the media library. 18 integration tests cover the list above plus
    slug `409`, stale `409`, moves, `404` and the `403` of all seven routes. Still open, by plan: the
    description is stored as sent until the sanitiser exists (P2-BE-08), and merge and delete add their
    redirect once redirects exist (P4-BE-03).
  - **Changed (2026-12-07, for P2-AD-06):** the admin category resource also has `icon` and `banner`, each a
    `MediaAssetSummary` (id, kind, status, public URL, size, alt text) or `null`, as games have for their
    media: the category form shows the chosen images, and a category editor may not have `media.manage`
    to read them one by one. The repository reads the two media rows with the category; the mapper builds
    the URLs with `publicUrls`. One more integration test: create, read, the tree and a change all give
    both summaries, and `null` without them (categories: 20 integration tests, all passing).
  - **Changed (P2-AD-09, 2026-12-07):** `GET /v1/admin/categories` (the tree) is read with
    `categories.manage` or `games.view` (`CATEGORY_TREE_PERMISSIONS`; the route is `authenticated` and
    `tree` checks), for the game table's category filter and the editor's category picker. The other routes
    still need `categories.manage`. Test added: a `games.view` admin reads the tree and is refused one
    category, create and delete (categories: 21 integration tests, all passing).

- [x] **P2-BE-04 — Tags module** — Built (2026-12-06)
  - **Do:** Admin CRUD, search, merge, delete. Maintain `games_count`.
  - **Where:** `apps/api/src/modules/tags/`.
  - **Depends on:** P2-BE-01, P2-BE-02.
  - **Done when:** all admin tag routes work with `tags.manage`.
  - **Tests:** integration — CRUD; merge keeps each game tagged once; slug conflict `409`.
  - **Built (2026-12-06):** repository, mapper, service, admin routes and `index.ts`, registered in
    `app.ts`. The list searches name and slug and sorts by `name`, `gamesCount` or `createdAt`. Merge moves
    every game link to the target (a game with both keeps the target once), soft-deletes the source and
    recounts the target. Delete takes the tag off every game and needs no target, because a game never
    needs a tag. 8 integration tests: the list above, plus search and sort, stale `409`, a merge into
    itself or a missing tag (`400`), the second delete (`404`) and the `403` of all five routes. The merge
    redirect waits for P4-BE-03.
  - **Changed (P2-AD-12, 2026-12-12):** `GET /v1/admin/tags` (list and search) is read with `tags.manage`
    or `games.edit` (`TAG_LIST_PERMISSIONS`; the route is `authenticated` and `list` checks), for the tag
    input of the game editor's Basic tab. Every other tag route still needs `tags.manage`. Test added: a
    `games.edit` admin lists and searches the tags and is refused create, edit, merge and delete, and a
    `games.view` admin is refused the list (tags: 9 integration tests, all passing).

### Uploads and media

- [x] **P2-BE-05 — Upload sessions (ZIP and single file)** — Built (2026-12-06)
  - **Do:** Create, status, sign parts, complete, abort. Limits read from the `uploads` settings group (add
    the group). Session bound to its owner and target. Size and checksum verified on complete. Signed URLs
    are made for the address browsers reach storage at, a new variable `STORAGE_PUBLIC_ENDPOINT` (locally
    `http://localhost:3900`; the API itself may use an internal `STORAGE_ENDPOINT`, as in Docker). Parts are
    at most 64 MB, under Cloudflare's request size limit.
  - **Where:** `apps/api/src/modules/uploads/`, `packages/validation/src/settings/settings.schemas.ts` (the
    `uploads` group), `packages/storage/src/` (signing with the public endpoint).
  - **Depends on:** P1-BE-22, P1-BE-21, P2-BE-02.
  - **Done when:** a browser client can upload a large file in parts straight to quarantine and resume it.
  - **Tests:** integration against Garage — full multipart round trip; resume lists uploaded parts; declared
    size above the limit refused before signing; another admin cannot sign or complete; wrong final size or
    checksum refused; abort removes parts; expired session refused.
  - **Plan change (P2-BE-02):** `checksumSha256` is optional in the create body. The API checks the size on
    complete; S3 multipart uploads give no whole-file SHA-256, so the worker's `DOWNLOAD` stage checks the
    checksum when one was given and fails the build with `CHECKSUM_MISMATCH`. Test that case in P2-BE-17
    instead of here. Media uploads declare a `mimeType` from `MEDIA_UPLOAD_MIME_TYPES` (no SVG).
  - **Built (2026-12-06):** the `uploads` settings group (`maxArchiveBytes` 1 GB, `maxExtractedBytes`
    2 GB, `maxFileCount` 20,000, `maxSingleFileBytes` 500 MB, `maxCompressionRatio` 100, `maxMediaBytes`
    50 MB, `sessionLifetimeHours` 24). `STORAGE_PUBLIC_ENDPOINT` is optional and defaults to
    `STORAGE_ENDPOINT`; `@zappyo/storage` signs every URL with a second S3 client on it. The module
    `apps/api/src/modules/uploads/`: the routes ask for a full session and the service checks
    `builds.upload` or `media.manage` by purpose; parts are whole MiB, 16 MiB unless a file needs bigger
    (`uploads.rules.ts`, 5 unit tests); complete compares the listed parts with what storage holds, then
    the stored size, then creates the `QUEUED` build with the next version number under a row lock on the
    game, audits `game_builds.uploaded` and adds `process-build` after commit. A storage outage answers
    `503 STORAGE_UNAVAILABLE`. New `422 UPLOAD_SIZE_MISMATCH`. `buildTestApp()` now captures jobs in
    `testApp.jobs`. 10 integration tests against Garage cover the list above, plus two uploads finished at
    once (versions 1 and 2), a missing part, and the permission refusal. This step only opens game ZIP
    sessions: folder sessions answer `422` until P2-BE-06 and media sessions until P2-BE-07.

- [x] **P2-BE-06 — Folder uploads** — Built (2026-12-06)
  - **Do:** Session kind `FOLDER` with a manifest. Validate every relative path with the shared path-safety
    function and the count and size limits before signing. Sign per-file URLs in batches.
  - **Where:** `apps/api/src/modules/uploads/`.
  - **Depends on:** P2-BE-05, P2-BE-10 (shared path rules).
  - **Done when:** a folder keeps its exact structure in quarantine.
  - **Tests:** integration — manifest with `../` refused; too many files refused; complete fails if a
    manifest file is missing or has the wrong size.
  - **Plan change (P2-BE-05):** remove the `422` refusal of `FOLDER` in `uploads.service.ts` `create`, and
    give folder sessions their own `signParts`, `get` (`uploadedFiles`) and `complete` branches; the
    completed upload creates the build the same way as a ZIP (`createQueuedBuild`).
  - **Plan change (P2-BE-10):** the shared path function is `normaliseBuildPath` in `@zappyo/validation`
    (`game-builds/build-paths.ts`); compare manifest paths with `buildPathKey`, so `a.js` and `A.js` are one
    path, as in a ZIP. `RelativeFilePathSchema` stays the first, simpler filter.
  - **Built (2026-12-06):** `checkFolderManifest` (`uploads.folder-rules.ts`, pure) checks the file count,
    each path with `normaliseBuildPath` (and that it is already in its plain form), case and Unicode
    duplicates and file/folder clashes with `buildPathKey`, each size against `maxSingleFileBytes` and
    64 MiB (`FOLDER_MAX_FILE_BYTES`: one `PUT` per file stays under Cloudflare's limit; bigger files go in a
    ZIP), and the total against `maxExtractedBytes`; path problems are `400`, limits `413
    UPLOAD_TOO_LARGE`. The session stores the manifest and the key `uploads/{id}/files/`
    (`storageKeys.uploadFilesPrefix`, new) and has no multipart upload. `…/parts` signs `signPutObject`
    URLs with the declared length for manifest paths only; `GET` lists `uploadedFiles` stored with the
    right size; `complete` (empty body) needs every file with its size (missing: `400`; wrong size: `422
    UPLOAD_SIZE_MISMATCH`, those files deleted, session still open) and then queues the build through the
    same `queueBuild` as a ZIP. Tests: 13 unit tests of the manifest rules; 6 integration tests against
    Garage (round trip with resume and the exact keys, unsafe and duplicate paths, too many files and a
    file over 64 MiB, only manifest paths signed and a longer body refused by storage, missing and
    wrong-size files, abort).

- [x] **P2-BE-07 — Media library and image processing** — Built (2026-12-06)
  - **Do:** Media endpoints; upload purpose `MEDIA`; `process-image` job (verify real image, strip metadata,
    WebP and AVIF variants at fixed widths, store, fill dimensions); usage check before delete;
    `delete-media-files` job.
  - **Where:** `apps/api/src/modules/media/`, `apps/worker/src/media-processing/`.
  - **Depends on:** P2-BE-05, P1-BE-19.
  - **Done when:** an uploaded image becomes `READY` with variant URLs on the assets host.
  - **Tests:** integration — variants exist with the right content types; a non-image with an image
    extension is `FAILED`; SVG refused; job twice is a no-op; in-use asset cannot be deleted.
  - **Plan change (P2-BE-05):** remove the `422` refusal of `MEDIA` in `uploads.service.ts` `create`; check
    the size against `maxMediaBytes` and store the declared content type; on complete create the
    `PROCESSING` media asset and add `process-image` (`mediaAssetId` in the `202`).
  - **Built (2026-12-06):** the worker has storage now (`STORAGE_*` variables, checked by
    `@zappyo/storage`; storage joins its readiness check) and `sharp` 0.35.6.
    `apps/worker/src/media-processing/`: `image-variants.ts` reads the real format (PNG, JPEG, WebP, AVIF,
    GIF; anything else, SVG included, is refused), caps the input at 40 megapixels, turns the image upright,
    drops all metadata and makes WebP and AVIF at 320, 640 and 1280 px, never wider than the original
    (animated GIFs: animated WebP only). `process-image` stores the variants with a one-year immutable
    `Cache-Control` and marks the asset `READY` with its size, variants and SHA-256, or `FAILED`; an asset
    that is not `PROCESSING` is left alone. `delete-media-files` deletes the asset's prefix and row, and
    keeps both if something started using the asset. Media upload sessions are open: an image up to
    `maxMediaBytes`, stored with its declared type; complete creates the `PROCESSING` asset (`GIF` for
    `image/gif`), audits `media.uploaded`, copies the file to `media/{yyyy}/{mm}/{id}/original.<ext>`,
    deletes the quarantine copy and adds `process-image`. Videos are refused with `422` (below).
    `apps/api/src/modules/media/`: list (kind, status, search, sorts), detail with where the asset is used,
    alt text and title edit with the stale check, and delete, refused with the new `422 MEDIA_IN_USE`
    (`details.usage`) while a game or category uses it, otherwise hidden at once with
    `delete-media-files` queued. The list is also open to `games.edit` and `categories.manage`, for the
    media picker in those forms. Tests: 5 unit tests of `image-variants.ts`; 6 worker integration tests
    (variants with the right content types, a PHP file named `.png` and an SVG are `FAILED`, a missing
    original is `FAILED`, a second run is a no-op, delete removes the files and keeps an asset in use);
    7 API integration tests (upload to a `PROCESSING` asset with its original in the media bucket and the
    job queued, GIF, limit, video and permission refusals, list filters and assets-host URLs, usage and
    stale edit, delete refused in use and queued when unused, picker permissions). The worker image
    builds with sharp and passes `pnpm docker:smoke`.
  - **Plan change (P2-BE-07):** video uploads (`video/mp4`, `video/webm`) answer `422` until video
    processing is designed: kyp has no transcoding, poster or size rules for them yet, and the owner has not
    chosen how preview videos are made. Until then a game's `PREVIEW_VIDEO` role can take only a `GIF`
    asset (P2-BE-09), and the admin Media tab offers a preview GIF only (P2-AD-13).

### Games

- [x] **P2-BE-08 — Rich-text sanitiser** — Built (2026-12-06)
  - **Do:** One server-side sanitiser with the allowlist in [../security.md](../security.md) section 1, used
    for every HTML field. Lives where Phase 4 can reuse it.
  - **Where:** `apps/api/src/common/html/sanitize.ts`.
  - **Depends on:** P1-BE-04.
  - **Done when:** no service writes an HTML column without calling it.
  - **Tests:** unit — a list of attack strings (script tags, event attributes, `javascript:` and `data:`
    URLs, iframes, style) comes out harmless; allowed formatting survives.
  - **Plan change (P2-BE-03):** the categories service already writes `categories.description_html`; call
    the sanitiser in its `create` and `update`, with an integration test that a script tag is removed.
  - **Built (2026-12-06):** `createHtmlSanitizer({ webOrigin, mediaPublicBaseUrl, trustedLinkHosts })` on
    sanitize-html 2.18.2 (decision 0015). Allowed: `p`, `br`, `strong`, `b`, `em`, `i`, `u`, `s`, `h2`–`h4`
    (the page owns `h1`), lists (`ol start`), `blockquote`, `code`, `pre`, `hr`, links, images and tables
    (numeric `colspan`/`rowspan`). Links keep `http`, `https`, `mailto` or a path on our site; links to
    other sites get `rel="noopener nofollow"`, or `noopener` for a host on `trustedLinkHosts` (empty for
    now); the admin's own `rel` and `target` are dropped. Images must be on the assets host under
    `/media/`, else they are removed. `script`, `style`, `iframe`, `object`, `svg` and similar tags go with
    their content; other unknown tags leave their text. `buildApp` creates one sanitiser and the categories
    service runs the description through it on create and change. 36 unit tests (27 attack strings and the
    allowed formatting) and an integration test on both category routes. "Marked trusted" in
    [../security.md](../security.md) is read as "the host is on a list", so no admin can drop `nofollow`
    one link at a time.

- [x] **P2-BE-09 — Games module: create, edit, list, delete** — Built (2026-12-06)
  - **Do:** Draft creation with a generated permanent `gameKey` and slug; edit with `updatedAt` stale check;
    table list with filters and allowlisted sorts; soft delete and restore; duplicate; category and tag
    assignment with a primary category; media roles; runtime config endpoints.
  - **Where:** `apps/api/src/modules/games/`.
  - **Depends on:** P2-BE-03, P2-BE-04, P2-BE-07, P2-BE-08.
  - **Done when:** the admin game form can save every field in spec section 10 except SEO (Phase 4).
  - **Tests:** unit — `gameKey` format (DNS-safe, lowercase). Integration — create, edit, stale edit `409`;
    slug conflict `409`; filters and sorts; unknown sort `400`; soft delete hides, restore returns;
    duplicate copies fields but no builds and gets a new `gameKey`; primary category must be one of the
    game's categories; every route's permission refusals; audit entries.
  - **Plan change (P2-BE-02):** `PATCH` takes the Basic and Content fields only (`UpdateGameBodySchema`);
    status, the external URL, media, runtime config and the disable switch have their own routes. Controls
    are `{ key, action }` pairs. The runtime config `GET` returns `DEFAULT_RUNTIME_CONFIG` with
    `updatedAt: null` while the game has no row, and `PUT` sends `updatedAt: null` to create it.
  - **Plan change (P2-BE-08):** the five game HTML fields (`longDescriptionHtml`, `howToPlayHtml`,
    `featuresHtml`, `tipsHtml`, `additionalContentHtml`) go through `sanitizeHtml` (passed to the module
    like in `categoriesModule`) on create, edit and duplicate; test that a script tag is removed.
  - **Plan change (P2-BE-07):** media roles take only `READY` assets of a fitting kind; `PREVIEW_VIDEO`
    takes a `GIF` until video uploads exist. Assigning media changes `game_media`, which the media module's
    usage check and `delete-media-files` already read, so a used asset cannot be deleted.
  - **Built (2026-12-06):** `apps/api/src/modules/games/` with ten routes: the table (search over title,
    slug and game key; status, type, category, developer, newest-build status, the bin; sorts with drafts
    last by publish time), create (`g` and nine random characters as `gameKey`, `games.rules.ts`), read
    (also a game in the bin), `PATCH` (stale check, slug check, primary category among the categories,
    existing categories and tags, HTML sanitised, `contentUpdatedAt` moved by content fields only), delete
    and restore (refused onto a slug another game took meanwhile), duplicate (fields, catalogue, media and
    runtime config; no builds, a new key, a `…-copy` slug, not featured), `PUT …/media` (`READY` assets of
    a fitting kind; screenshots keep the given order; the game row is locked) and the runtime config `GET`
    and `PUT` (its own `updatedAt`, `null` for the defaults). `games_count` of categories and tags is
    recounted whenever a published game changes its catalogue, goes to the bin or comes back. Seven new
    audit actions `games.*`. `common/media/media-urls.ts` now builds media URLs for the media and games
    mappers; `common/crypto` gains `randomIndex()`. Tests: 7 unit tests of `games.rules.ts`; 11 integration
    tests cover the list above, plus media role rules (GIF preview, not ready, unknown), the media library
    refusing to delete a used icon, runtime-config allowlists, and read-only `games.view`.
  - **Changed (P2-AD-09, 2026-12-07):** each game-list row (`AdminGameListItem`) gains `createdAt`, for the
    table's Created column; the list test checks it against the database (games: 11 route tests passing).
  - **Changed (P2-AD-13, 2026-12-12):** `PUT /v1/admin/games/{gameId}/media` is a game edit, as
    kyp/api-design.md section 11 asks: the body sends the game's `updatedAt` it loaded (`409 STALE_UPDATE`
    when it differs, nothing changed), the save moves the game's `updatedAt`, and it answers the whole game
    (`AdminGame`), so the Media tab shows the new version at once. Duplicating a game still copies the media
    without this check (it makes a new game). The media route test covers the stale save and the moved
    version (games: 11 route tests passing).
  - **Changed (P2-AD-14, 2026-12-12):** the Game configuration tab saves through `PATCH /games/{id}`. With
    an active build, `gameType` is also written to that build's `gameTypeOverride` (`null` when it equals the
    build's `detectedGameType`; `gameType: null` means the detected engine), under the game lock, so a later
    activation of the same build keeps the choice (`engineEdit` in `games.service.ts`,
    `setBuildEngine` in the repository). The game's `activeBuild` gives `detectedGameType`. A published or
    scheduled game refuses a change of `integrationMethod` with `409 INVALID_STATE_TRANSITION` (sending the
    same method is fine). Route test "sets the engine on the active build too, and keeps a live game's
    method" (games: 12 route tests passing).

### Pipeline building blocks (worker)

- [x] **P2-BE-10 — Archive safety checks** — Built (2026-12-06)
  - **Do:** Read the ZIP directory without extracting and apply every "before extracting" rule in
    [../game-pipeline.md](../game-pipeline.md) section 6. Export the path-normalising function for reuse.
    No ZIP library is in [../../tech-stack.md](../../tech-stack.md) yet: choose one that reads the central
    directory and streams entries (for example yauzl) and record it in a decision.
  - **Where:** `apps/worker/src/game-processing/zip-safety/`.
  - **Depends on:** P2-PL-02 (fixtures).
  - **Done when:** each rule returns a specific error code.
  - **Tests:** unit — one test per rule using the `evil-*` and `broken-*` fixtures: traversal, absolute
    path, backslash path, symlink, zip bomb ratio, too many files, duplicate paths, encrypted, truncated,
    not a ZIP; a good archive passes.
  - **Built (2026-12-06):** yauzl 3.4 reads the archive
    ([../decisions/BE-0009-yauzl-for-reading-game-archives.md](../decisions/BE-0009-yauzl-for-reading-game-archives.md)).
    `checkArchive(path, limits)` in `zip-safety/archive-check.ts` returns `{ ok: true, fileCount,
    declaredBytes }` or `{ ok: false, code, message }` with a readable message naming the entry. The path
    rules are shared with the API: `normaliseBuildPath`, `buildPathKey`, `parentFoldersOf`, `isOsLeftover`
    and `isArchiveFile` in `packages/validation/src/game-builds/build-paths.ts` (no Node.js APIs);
    `decodeEntryName` and `resolveInside` stay in the worker (`zip-safety/archive-paths.ts`). Additions to
    section 6, now written there: the ratio rule applies from 1 MB, names must be UTF-8, only "store" and
    "deflate" are read, a name used as both a file and a folder is refused, a repeated folder entry is
    allowed, and an archive with no files (OS leftovers aside) is `INVALID_ARCHIVE`. Tests: 45 unit tests of
    `checkArchive` over every `evil-*` and `broken-*` fixture the check owns plus made-up archives (sizes,
    ratios, multi-disk, compression method, non-UTF-8 names), 6 of the worker path helpers, and 31 in
    `@zappyo/validation` for the path rules.

- [x] **P2-BE-11 — Safe extraction** — Built (2026-12-06)
  - **Do:** Stream each entry into the job's temp folder, counting real bytes and stopping at the limits.
    Detect and remove a single nested root folder. Skip OS leftovers. Fixed file permissions.
  - **Where:** `apps/worker/src/game-processing/stages/extract.ts`.
  - **Depends on:** P2-BE-10.
  - **Done when:** nothing can be written outside the temp folder and limits hold even when the ZIP lies.
  - **Tests:** unit — `evil-lying-sizes.zip` stops at the limit; nested root is stripped; `__MACOSX` is
    skipped and logged; every extracted path is inside the temp folder.
  - **Plan change (P2-BE-10):** run `checkArchive` first, then open the archive with yauzl the same way
    (`decodeStrings: false`) and build each target with `decodeEntryName`, `normaliseBuildPath` and
    `resolveInside`; skip what `isOsLeftover` names. The directory check does not compare sizes
    (`validateEntrySizes: false`), so counting real bytes here is the only size guard against a lying entry.
  - **Built (2026-12-06):** `extractArchive(archivePath, folder, limits, { signal })` returns `{ ok: true,
    files, strippedRoot, skipped, totalBytes }` or `{ ok: false, code, message }`; disk errors and
    cancellation are thrown, for the job to retry or stop. It reads the directory first (so a bad path is
    refused before anything is written), then streams each file through a byte and CRC-32 counter into a
    `wx` write stream with mode `0644`. `openZip` moved to `zip-safety/open-zip.ts`, shared with the check.
    Section "While extracting" of [../game-pipeline.md](../game-pipeline.md) now names the codes. Tests: 24
    unit tests: lying sizes stop at 1 KB, the total limit, damaged data, a bad checksum, a short file, a
    password, the nested root, OS leftovers, cancellation, traversal fixtures refused with nothing written
    (without the archive check), a link written as a plain file, and a duplicate never overwriting the first.

- [x] **P2-BE-12 — File checks and script heuristics** — Built (2026-12-06)
  - **Do:** Forbidden extensions, executable magic bytes, unknown-type listing, advisory script heuristics
    with an "always block" list. Produce the `scan_result` structure.
  - **Where:** `apps/worker/src/game-processing/stages/file-check.ts`, `security-scanning/script-heuristics.ts`.
  - **Depends on:** P2-BE-11.
  - **Done when:** findings are saved in a shape the admin panel can show.
  - **Tests:** unit — `evil-php-inside.zip` and `evil-exe-renamed.zip` rejected; each heuristic has a
    matching and a non-matching sample; advisory findings do not reject.
  - **Plan change (P2-BE-02):** the shape is `ScanResultSchema` in `packages/validation/src/game-builds/`
    (malware result, forbidden files, unknown file types, findings with `ADVISORY` or `BLOCK`, skipped OS
    leftovers). Change the schema there if the checks need more.
  - **Plan change (P2-BE-11):** work from `extractArchive`'s `files` list (paths after the nested root is
    removed) and its folder; put its `skipped` list in the scan result's leftovers.
  - **Built (2026-12-06):** `checkFiles(folder, files, { forbiddenFileExtensions, isKnownFileType,
    allowedScriptHosts })` returns the scan result's `forbiddenFiles`, `unknownFileTypes` and `findings`
    plus a `rejection` (`UNSAFE_FILE_TYPE` for forbidden types and programs, `MALWARE_DETECTED` for an
    always-block finding) or `null`. The forbidden list is a new `uploads` setting,
    `forbiddenFileExtensions` (defaults from section 6; stored settings without it read the default).
    Programs are found by their first kilobyte (PE with its `PE` signature, ELF, Mach-O). Six heuristic
    rules in `security-scanning/script-heuristics.ts`; only `crypto-miner` blocks. `.gz` and `.br` scripts
    are searched after decompressing. Tests: 12 of `checkFiles` (both fixtures, settings-driven list, the
    500-entry cap, advisory versus blocking, pre-compressed scripts, the allowlist), 2 of program detection,
    18 of the heuristics (a matching and an honest sample for every rule).

- [x] **P2-BE-13 — ClamAV client** — Built (2026-12-06)
  - **Do:** Stream files to the ClamAV daemon; distinguish clean, infected and scanner unavailable. Never
    treat "unavailable" as clean.
  - **Where:** `apps/worker/src/security-scanning/clamav-client.ts`.
  - **Depends on:** P2-PL-03.
  - **Done when:** the pipeline can scan an archive and a folder of files.
  - **Tests:** integration with the real daemon — the EICAR fixture is infected; a clean file is clean; a
    stopped daemon gives a retryable error.
  - **Plan change (P2-PL-03):** ClamAV runs in Compose on `CLAMAV_HOST`:`CLAMAV_PORT` (in `.env.example`)
    and the EICAR file comes from `@zappyo/test-fixtures` (`eicarTestFile()`, `fixturePath('evil-eicar.zip')`).
    This step also adds ClamAV to the worker's `/health/ready` and to `pnpm docker:smoke`, and sets clamd's
    size limits in `docker-compose.yml` (`CLAMD_CONF_StreamMaxLength`, `MaxScanSize`, `MaxFileSize`, which
    default to about 100 MB) so the archive and file limits of game-pipeline.md section 6 are scanned in
    full; a file over a limit must never pass as clean.
  - **Built (2026-12-06):** `createClamavClient({ host, port, timeoutMs })` with `ping`, `scanStream` and
    `scanFile`: `CLEAN`, `INFECTED` with the signature, or a thrown `ScannerUnavailableError` (retry) or
    `ScanLimitError` (do not retry). The worker needs `CLAMAV_HOST` (`CLAMAV_PORT` defaults to 3310),
    `/health/ready` pings ClamAV, and the smoke test points `CLAMAV_HOST` at the `clamav` service. In
    Compose clamd allows 2000 MB streams and files, 4000 MB per scan and 25,000 files, with
    `AlertExceedsMax yes` (clamd cannot read single files of 2 GB or more). Tests: 5 integration tests
    with the real daemon (PING, EICAR alone and inside a ZIP, clean files in many chunks, no daemon) and
    8 unit tests with a fake daemon (the `INSTREAM` framing, a limit answer before the stream ends, a
    hang-up, silence, a wrong PING answer, and every answer `verdictOf` reads).

- [x] **P2-BE-14 — Entry point detection** — Built (2026-12-06)
  - **Do:** The rules in [../game-pipeline.md](../game-pipeline.md) section 7, including admin override.
  - **Where:** `apps/worker/src/game-processing/stages/detect.ts`.
  - **Depends on:** P2-BE-11.
  - **Done when:** a build without a clear entry point fails with `ENTRY_POINT_NOT_FOUND` and lists the candidates.
  - **Tests:** unit — root `index.html`; nested root; single other HTML file; two candidates fail; override
    used when the file exists and refused when it does not.
  - **Built (2026-12-06):** `findEntryPoint(paths, override)` in `stages/entry-point.ts` (a pure function;
    `detect.ts`, the stage that also runs engine detection, comes with the job in P2-BE-17) returns
    `{ ok: true, entryPoint }` or `ENTRY_POINT_NOT_FOUND` with a message and up to 50 candidates, root
    first. `index.html` matches in any letter case, `.htm` counts as HTML, and a build with no HTML at all
    gets its own message. Section 7 of [../game-pipeline.md](../game-pipeline.md) says so. Tests: 12 unit
    tests, four with extracted fixtures (minimal, nested root, OS leftovers, no index with and without
    the admin's choice).

- [x] **P2-BE-15 — Engine detection registry** — Built (2026-12-06)
  - **Do:** One detector per engine (Unity, Godot, Construct, Phaser, PlayCanvas, Three.js, HTML5 fallback)
    behind a registry. Each returns type, confidence and evidence. Detect a raw Unity project and return
    `UNSUPPORTED_BUILD` with a helpful message.
  - **Where:** `apps/worker/src/game-processing/engine-detection/`.
  - **Depends on:** P2-BE-11.
  - **Done when:** adding an engine means adding one file and one registry line.
  - **Tests:** unit — each detector against its fixture; HTML5 fallback; no false Unity match on a plain
    game; raw Unity project recognised.
  - **Built (2026-12-06):** `engine-detection/` holds one file per engine in `detectors/`, the list in
    `registry.ts`, and `detectEngine(view)`, which picks the highest confidence and breaks ties by registry
    order. Detectors list strong and supporting signals; one shared rule (`matchOf` in `types.ts`) turns
    them into `HIGH`, `MEDIUM` or `LOW`. `loadBuildView(folder, paths, entryPoint)` reads the entry page
    and up to 20 scripts, each only up to a fixed size; `detectionDetailsOf` saves the confidence as 0.9,
    0.6 or 0.3. A raw Unity project is found by `findUnsupportedBuild(paths)` (`Assets/` and
    `ProjectSettings/ProjectVersion.txt`, no root page). There are no real engine builds yet (blocked on
    the owner, see P2-PL-06), so each detector is tested against made-up file trees with that engine's
    file names and start-up code; the signatures are confirmed in P2-PL-06. Section 8 of
    [../game-pipeline.md](../game-pipeline.md) states the rules. Tests: 34 unit tests, with the minimal
    game (HTML5, no false Unity match) and the raw Unity project from the fixtures.

- [x] **P2-BE-16 — Content headers** — Built (2026-12-06)
  - **Do:** The extension-to-MIME map, pre-compressed file handling (`.br`, `.gz`, `.unityweb` by first
    bytes), cache-control rules, isolation headers per build.
  - **Where:** `apps/worker/src/game-processing/content-headers/`.
  - **Depends on:** none.
  - **Done when:** one function returns the full header set for a file path and build options.
  - **Tests:** unit — every row of the header tables in [../game-pipeline.md](../game-pipeline.md) section
    10; unknown extension is `application/octet-stream`; HTML gets the short cache lifetime; isolated builds
    get the isolation headers.
  - **Plan change (P2-BE-12):** also export a `hasKnownContentType(path)` for `checkFiles`'
    `isKnownFileType`, built from the same map, so "unknown" means exactly "served as
    `application/octet-stream` because we do not know it".
  - **Plan change (P2-PL-04):** the header table also exists as data, `gameHeaderSamples()` in
    `@zappyo/test-fixtures`, which the proxy's header test serves. The unit test checks the function
    against every sample, so the worker and the proxy test can never expect different headers.
  - **Built (2026-12-06):** `gameFileHeaders(path, { crossOriginIsolated, firstBytes })` in
    `content-headers/` returns `contentType`, `contentEncoding`, `cacheControl` and `metadata`
    (`isolation: on` for isolated builds); `hasKnownContentType` uses the same map. HTML gets
    `public, max-age=60`; pre-compressed files add `no-transform`; `name.<known type>.br|.gz` is
    pre-compressed by name, any other `.br`/`.gz` is served as it is. `.unityweb` files need their first
    64 KB (`needsFirstBytes`, `FIRST_BYTES_LENGTH`): gzip by its magic number; Brotli by Unity's marker or
    by the start decompressing into what the inner name says; otherwise no encoding, because Unity's
    fallback loader can decompress the file itself while a wrong encoding breaks it. `nosniff` is not
    stored: the proxy adds it. The Brotli `.data.unityweb` sample in `gameHeaderSamples()` now starts with
    `UnityWebData1.0` like a real Unity data file. Section 10 of [../game-pipeline.md](../game-pipeline.md)
    and [../storage.md](../storage.md) state the rules. Tests: 63 unit tests, one per header sample, every
    row of the section 10 tables, and the `.unityweb` cases (gzip, the marker, each inner type, a file cut
    off at 64 KB, uncompressed files); the proxy's header test (61) passes with the changed sample.

### The processing job

- [x] **P2-BE-17 — `process-build` job** — Built (2026-12-06)
  - **Do:** Wire the stages in order with saved stage, progress and log; resume from the saved stage;
    recoverable versus permanent failures; cancel and shutdown checks; resumable `STORE`; manifest;
    cleanup of temp files and of partly stored prefixes on failure. Suggest runtime config (`CONFIGURE`).
  - **Where:** `apps/worker/src/game-processing/process-build.job.ts`, `stages/`.
  - **Depends on:** P2-BE-10 to P2-BE-16, P2-BE-05.
  - **Done when:** completing an upload leads to a `READY` build with files and headers in `zappyo-games`.
  - **Tests:** integration — `html5-minimal.zip` ends `READY` with correct stored headers; every `evil-*`
    fixture ends `REJECTED` and every `broken-*` fixture `FAILED`, each with its error code; a crash
    simulated after each stage resumes and ends `READY`; `STORE` rerun uploads nothing twice; cancel ends
    `FAILED` / `CANCELLED` and leaves no files; ClamAV down retries and never becomes `READY`; job run twice
    on a `READY` build does nothing; folder upload takes the same path.
  - **Plan change (P2-BE-05):** completing an upload saves the build `QUEUED` even when its
    `process-build` job could not be added (Redis down). Add a sweep to a maintenance job that queues
    again every `QUEUED` build older than a few minutes, with a test.
  - **Plan change (P2-BE-10):** an `ARCHIVE_CHECK` refusal is `FAILED` when its code is `INVALID_ARCHIVE`
    and `REJECTED` otherwise, matching the fixture catalogue; save `checkArchive`'s message as the build's
    `error_message`. The limits come from the `uploads` settings group.
  - **Plan change (P2-BE-11):** `EXTRACT` refusals end `REJECTED` for `ZIP_BOMB_SUSPECTED`,
    `ARCHIVE_TOO_LARGE` and `UNSAFE_PATH` and `FAILED` for `INVALID_ARCHIVE` (section 5's "corrupt data").
    Pass the cancel check as an `AbortSignal`; log `strippedRoot` and `skipped`; delete the temp folder on
    every refusal. A thrown error (disk full, storage) is a recoverable failure.
  - **Plan change (P2-BE-12):** `FILE_CHECK` calls `checkFiles` with the `uploads` setting
    `forbiddenFileExtensions`, `hasKnownContentType` (P2-BE-16) and the game's network allowlist, then
    ClamAV on the extracted files (P2-BE-13); the job saves `scan_result` (malware part, these lists,
    `skippedFiles` from extraction) whether the build passes or is `REJECTED`.
  - **Plan change (P2-BE-13):** give the job a ClamAV client in its services. `MALWARE_SCAN` scans the
    downloaded archive with `scanFile`; `FILE_CHECK` scans each extracted file. `INFECTED` →
    `REJECTED` / `MALWARE_DETECTED` with the signature and path in `scan_result.malware`;
    `ScannerUnavailableError` → retry, and `FAILED` / `SCAN_UNAVAILABLE` when the retries are used;
    `ScanLimitError` → `FAILED` / `SCAN_UNAVAILABLE` at once, with a message naming the size limit.
  - **Plan change (P2-BE-14):** `stages/detect.ts` runs the engine registry first (a raw Unity project
    fails `UNSUPPORTED_BUILD` before any entry point is looked for), then `findEntryPoint` with the build's
    `entry_point` as the override (the admin sets it with `PATCH …/builds/{buildId}` before a retry); on
    failure save the candidates in `detection_details.entryPointCandidates`.
  - **Plan change (P2-BE-15):** the order in `detect.ts` is `findUnsupportedBuild(paths)` (fails
    `UNSUPPORTED_BUILD`), then `findEntryPoint`, then `detectEngine(await loadBuildView(folder, paths,
    entryPoint))` with the entry point found (or `null` when there is none, so the admin still sees an
    engine guess). Save `detectionDetailsOf(match, candidates)` in `detection_details` and
    `match.gameType` in `detected_game_type`. Detection never fails a build.
  - **Plan change (P2-BE-06):** a build whose upload session is `FOLDER` has no archive: `DOWNLOAD`
    copies each manifest file from `uploads/{id}/files/<path>` to the work folder (through `resolveInside`,
    checking each size), `ARCHIVE_CHECK` and `EXTRACT` are skipped, and the extracted file list is built
    the same way as `extractArchive`'s (OS leftovers skipped, a single wrapping folder removed with
    `nestedRootOf`, which browsers add because a chosen folder's files start with its name). Then the
    stages go on as for a ZIP. The checksum check does not apply.
  - **Plan change (P2-BE-16):** `STORE` calls `gameFileHeaders(path, { crossOriginIsolated: the game's
    is_cross_origin_isolated, firstBytes })`, reading the first `FIRST_BYTES_LENGTH` bytes only when
    `needsFirstBytes(path)`, and adds `checksum-sha256` to the returned metadata. `FILE_CHECK` passes
    `hasKnownContentType` as `isKnownFileType`.
  - **Built:** `process-build.job.ts` with `work-folder.ts` (one folder per build under the new
    `WORKER_TEMP_DIR`, the `extracted.json` and `stored.json` records, `resumeStageOf`) and the stage files
    `download.ts`, `malware-scan.ts`, `detect.ts`, `configure.ts`, `store.ts`, `finalize.ts` and
    `build-failure.ts`. The job's services gained `clamav` and `tempDir`. Decisions made while building:
    a new build error code `PROCESSING_ERROR` for an unexpected error on the last attempt; the quarantined
    upload is deleted at `READY` and `REJECTED` and kept at `FAILED`; `processing_stage` keeps its last
    value; a shutdown never fails a build; CONFIGURE creates the runtime configuration only for a game
    without one, otherwise fills only an empty memory hint, and never switches on isolation; a run on an
    ended build removes what a stopped run left behind. The sweep for stuck `QUEUED` builds moved to
    P2-BE-23 and the SDK capabilities suggestion to P2-FE-11. Writing the tests found two bugs that are
    fixed: the success path deleted the stored files, and `data-width` was read as a canvas width.
    Tests: `process-build.integration.test.ts` (60, against PostgreSQL, Garage and ClamAV: every ZIP
    fixture, the header samples, a crash after each stage, a lost work folder, `STORE` sending nothing
    twice and sending again a file whose size or isolation changed, the admin's entry point and engine, a
    retry after an override (P2-BE-18),
    stored JSON that passes the build contract, cancel, ClamAV and storage down, shutdown, timeout, a second run, folder uploads with an infected
    file and a wrong size, stored and broken upload limits, and the CONFIGURE rules), `work-folder.test.ts`
    (11), `configure.test.ts` (10), `malware-scan.test.ts` (6) and `process-build.test.ts` (4). All 29
    mutations of the job's decisions were caught.

- [x] **P2-BE-18 — Build endpoints** — Built (2026-12-06)
  - **Do:** List, status (polled), override entry point or engine, retry, cancel. A new build never touches
    `active_build_id`. `version_number` given under a row lock.
  - **Where:** `apps/api/src/modules/game-builds/`.
  - **Depends on:** P2-BE-17.
  - **Done when:** the admin panel can show stage, progress, scan result and error for any build.
  - **Tests:** integration — two uploads at once get different version numbers; retry only from `FAILED`;
    override then retry resumes at `DETECT`; `REJECTED` cannot be retried; permission refusals.
  - **Plan change (P2-BE-05):** builds are already created by the upload `complete`, with the version
    number taken under a row lock on the game (`uploads.repository.ts` `lockGame`), and the "two uploads
    at once" test is in `uploads.routes.integration.test.ts`. This step adds the build routes only.
  - **Plan change (P2-BE-17):** a `FAILED` build has lost its work folder, so a retried job starts again
    at `DOWNLOAD`; test "override then retry ends `READY` with the new entry point" instead of "resumes at
    `DETECT`". Retry sets the build back to `QUEUED` with `error_code`, `error_message` and
    `is_cancel_requested` cleared, only while the quarantined upload still exists (else `409`). The job id
    `process-build.{buildId}` is stable and a failed job stays in BullMQ's failed set for 14 days, so adding
    it again is ignored: remove the old job first (or retry it), with a test that the retried build really
    runs. Cancel on a `QUEUED` build can end it at once (`FAILED` / `CANCELLED`); on a running one it sets
    `is_cancel_requested`. Parse the stored JSON columns with `ProcessingLogSchema`,
    `DetectionDetailsSchema` and `ScanResultSchema`; the job's integration test checks that what it stores
    passes them.
  - **Built:** `apps/api/src/modules/game-builds/` (repository, mapper, service, routes) with list, get,
    `PATCH`, retry and cancel. The entry point can change only while `QUEUED` or `FAILED`; the engine also
    on `READY`, and the game's `game_type` follows when the build is active. Retry checks the upload is
    still in quarantine, sets `QUEUED`, clears the error and the stage, and adds `process-build` with the
    job producer's new `replaceFinished` option (a finished job holding the stable id is removed first);
    if the job cannot be added the build waits for the sweep. Cancel ends a `QUEUED` build at once and
    flags a running one. New audit actions `game_builds.updated`, `game_builds.retried`,
    `game_builds.cancelled`. Tests: `game-builds.routes.integration.test.ts` (17: order and active mark,
    detail and unreadable JSON, 404s, every status rule for `PATCH`, retry and cancel, the game's engine,
    stale updates, the job added with `replaceFinished`, a queue outage, permissions; 19 of 19 mutations
    caught), `job-producer.integration.test.ts` (a failed job runs again only with `replaceFinished`) and
    the worker test "processes a failed build again after an override and a retry, as the API leaves it".

### Preview, activate, publish

- [x] **P2-BE-19 — Game-origin check and private preview** — Built (2026-12-06)
  - **Do:** `GET /internal/game-origin-check` (gate plus per-game headers from Redis),
    `POST …/preview-token` (returns the preview URL), `GET /internal/preview-check`. The token travels in
    the URL path, `preview-{gameKey}.<GAME_DOMAIN>/{token}/{buildId}/…`, so the game's relative asset
    URLs carry it without a cookie (BE-0007, updated 2026-12-06). Preview responses send
    `Referrer-Policy: no-referrer` so the token does not leak to other hosts. Shared-secret check on
    `/internal/*`. Prove in Chromium, Firefox and WebKit that a preview plays inside the admin's iframe.
  - **Where:** `apps/api/src/modules/game-builds/preview.*`, `origin-check.*`; proxy config with P2-PL-03.
  - **Depends on:** P2-BE-17, P2-PL-03, P1-BE-10.
  - **Done when:** a `READY` draft build opens only with a valid token, and never on the published host.
  - **Tests:** unit — CSP builder from a network allowlist; token sign and verify. Integration — valid token
    passes; expired, wrong build, wrong host, wrong path position and tampered tokens fail; a draft build on the published host is
    `404`; a disabled game's HTML is refused; headers include isolation only when the option is on; requests
    without the internal secret are refused.
  - **Plan change (P2-PL-03):** the proxy side is built. The two routes must follow the contract in
    `infrastructure/proxy/README.md`: `GET`, the `X-Internal-Secret` header (new variable
    `API_INTERNAL_SECRET`), the facts in `X-Zappyo-*` headers; `204` to allow with the per-game headers as
    `X-Zappyo-Content-Security-Policy`, `X-Zappyo-Permissions-Policy` and `X-Zappyo-Cross-Origin-Isolation`;
    `403` to refuse. The proxy turns a refused page into `404` and a failed check into `503`. Add the
    API-backed cases to the proxy's integration tests, or an end-to-end test through the real proxy.
  - **Built (2026-12-06):** in `apps/api/src/modules/game-builds/`:
    - `game-document-headers.ts`: one pure function builds the `Content-Security-Policy` and
      `Permissions-Policy` from the runtime configuration (game-pipeline.md section 10). Only the framing
      origin differs: the website, or the admin panel on the preview host.
    - `preview-token.ts`: tokens name the game key, the build and the admin, and last 15 minutes. They
      are signed with a key derived from `ENCRYPTION_KEY` (`deriveSecret` in `common/crypto/`).
    - `origin-check.service.ts`, `.repository.ts`, `.internal-routes.ts`: the two checks.
      - `X-Internal-Secret` is compared in constant time first.
      - Malformed facts get `403`, never `400`.
      - The game-origin decision is cached in Redis for 10 seconds per game (`game-origin:{gameKey}`).
      - The preview check is not cached and reads the database each time.
      - A disabled game can still be previewed.
      - The routes are hidden from the API document.
    - `POST …/preview-token` in the service and admin routes.
    - `PublicUrls.gamePreview` takes the token.
    - `API_INTERNAL_SECRET` is now required by the API's config.
  - **Tests (built):**
    - Unit tests (19) for the exact policy, each permission, the allowlist, the token's lifetime,
      characters, tampering and derived key.
    - `origin-check.routes.integration.test.ts` (24 tests): every case in **Tests** above, plus admin
      deactivation, unreadable stored config (strictest headers), the cache and its TTL, and permissions.
      37 mutations were tried and 35 caught. The two survivors are the token's game key and the build
      lookup by game key: each refuses another game's token on its own, so they are kept as two layers.
    - `tests/e2e/scenarios/05-admin-previews-the-game.spec.ts` runs on all five browser projects, through a proxy
      container built from the same image and templates, asking the real API. In it:
      - A draft build plays inside an admin-origin iframe, and its relative asset loads with the token.
      - The policy blocks a host not on the allowlist.
      - Headers, `no-store` and `no-referrer` are checked.
      - A changed, misplaced or missing token gets `403`, and the published host gets `404`.
      - Another site cannot frame the preview.
    - The security code is added to the API's 95% coverage floors.

- [x] **P2-BE-20 — Activate and rollback** — Built (2026-12-06)
  - **Do:** `POST …/activate` as one transaction with a row lock, audit log with from → to build. Refuse
    builds that are not `READY`, belong to another game or have deleted files.
  - **Where:** `apps/api/src/modules/game-builds/activate.*`.
  - **Depends on:** P2-BE-18.
  - **Done when:** activating an older build restores it instantly.
  - **Tests:** integration — activate, then activate an older build; two activations at once leave exactly
    one consistent pointer; each refusal case; the previous build's files still exist after the switch.
  - **Plan change (P2-BE-18):** activation sets the game's `game_type` to the build's
    `game_type_override ?? detected_game_type`, as `PATCH …/builds/{buildId}` already does for the active
    build. Add the route to `game-builds.admin-routes.ts` and the service, beside the others.
  - **Plan change (P2-BE-19):** after the activation commits, invalidate `gameOriginCacheName(gameKey)`
    (exported by the module), so the new build's pages are served at once rather than after the cache's
    10 seconds. Test that the new build's page passes the game-origin check straight after activation.
  - **Built (2026-12-06):** `POST …/builds/{buildId}/activate` (`builds.activate`) in
    `game-builds.service.ts` and `game-builds.admin-routes.ts`, beside the other build actions, as the
    P2-BE-18 note asked (not in a separate `activate.*` file).
    - One transaction: `lockGame` (`SELECT … FOR UPDATE`), the build checks, then `activate`. That sets
      the pointer and the game's engine (`override ?? detected`), and stamps the build's `activated_at`.
    - The game's `updatedAt` is kept, so an admin editing the game's form at the same time gets no false
      `STALE_UPDATE`.
    - Audit action `game_builds.activated`, with `from` and `to` build ids and versions, and a summary
      that says "Rolled back to version N" when an older build replaces a newer one.
    - Activating the build that is already active changes nothing and writes no audit entry.
    - After the commit, `game-origin:{gameKey}` is invalidated.
    - The website's cache tags are refreshed by P3-BE-07, which wires every write path.
  - **Tests (built):** `activate.routes.integration.test.ts` (8 tests):
    - first activation;
    - forward, then rollback, with both builds' files still in Garage and the history's active mark moved;
    - the no-op;
    - every refused status and deleted files, with the pointer unchanged;
    - 404 cases (another game's build, unknown, in the bin);
    - two activations at once, five rounds: the second always sees the first's result;
    - the new build's page served at once and the old one refused;
    - the permission.
    12 of 13 mutations were caught, removing the row lock included. The survivor (`<` vs `<=` between two
    version numbers) cannot happen, because versions in a game are unique.

- [x] **P2-BE-21 — Publication workflow** — Built (2026-12-06)
  - **Do:** Status transition table; publish rules (required metadata, licence confirmation, valid active
    build or valid external URL) with `publish-check`; submit for review, publish, schedule, unpublish,
    archive, emergency disable (`disable-game-origin` job); `publish-scheduled-content` repeatable job using
    the same service function.
  - **Where:** `apps/api/src/modules/games/games.publish-rules.ts`, `games.service.ts`,
    `apps/worker/src/maintenance/publish-scheduled-content.job.ts`.
  - **Depends on:** P2-BE-09, P2-BE-20.
  - **Done when:** a game cannot become `PUBLISHED` unless every rule passes, by button or by schedule.
  - **Tests:** unit — every allowed and refused transition; each missing requirement reported by name.
    Integration — publish happy path; `422 GAME_NOT_READY` with the list; two publishes at once, one wins;
    schedule fires at the right time (fake clock) and is skipped if the game is no longer ready; unpublish
    and archive; disable sets the gate; audit entries.
  - **Plan change (P2-BE-02):** a new route `POST /v1/admin/games/{gameId}/enable` (`games.publish`) undoes
    an emergency disable; both `disable` and `enable` take a reason for the audit log
    (`DisableGameBodySchema`). Test that a disabled game cannot be published until it is enabled.
  - **Plan change (P2-BE-09):** every status change that enters or leaves `PUBLISHED` calls
    `repository.recountCatalogue` with the game's categories and tags in the same transaction (the games
    module already does this for catalogue edits, delete and restore). Lock the game row first
    (`repository.lock`), as `PUT …/media` does, so two publishes cannot both pass.
  - **Plan change (P2-BE-19):** the game-origin check serves only `PUBLISHED`, enabled games that are not
    in the bin. Every change to status, `is_disabled` or `deleted_at` must invalidate
    `game-origin:{gameKey}` after the commit (`gameOriginCacheName`, exported by the game-builds module;
    the games module needs the cache as a dependency). This includes delete and restore, which are
    already built. Test that a disabled game's page is refused straight after `disable`, not 10 seconds
    later. A `PUT …/runtime-config` should do the same, so header changes show at once.
  - **Built (2026-12-06):**
    - `games.publish-rules.ts` (pure): the status table `nextStatus`, `changesPublishedState`, and
      `findMissingPublishRequirements` over a `PublishFacts` object, in checklist order. The orientation
      counts as set once the runtime configuration has been saved (its default is `ANY`). An archived game can
      be published or scheduled again; scheduling a scheduled game moves its time.
    - Service (`games.service.ts`): `publishCheck`, `changeStatus` (submit for review, publish, cancel
      schedule, unpublish, archive), `schedule` (`400` for a time not in the future), `setDisabled`, and
      `publishScheduled`. Each change locks the game row, checks the table (`409 INVALID_STATE_TRANSITION`
      with a message per action), and for publish and schedule the disable switch (`409`) and the
      requirements (`422 GAME_NOT_READY`, `details` `{ isReady: false, missing }`). One `applyStatus` writes
      the status, keeps the first `publishedAt`, clears `scheduledPublishAt` outside `SCHEDULED`, recounts
      the catalogue when entering or leaving `PUBLISHED`, and writes the audit entry.
    - Routes: `GET …/publish-check`, `POST …/submit-for-review` (`games.edit`), `publish`, `schedule`,
      `cancel-schedule` (a new route, for the admin's **Cancel schedule**), `unpublish`, `archive`,
      `disable`, `enable` (`games.publish`). Every action answers the whole game.
    - The game-origin cache entry is cleared after the commit of every status change, disable, enable,
      delete, restore and runtime-configuration save. The games module now gets `cache`, `jobs`, `logger`
      and `internalSecret`.
    - Disable queues `disable-game-origin` (`replaceFinished`); if Redis refuses the job, the disable still
      succeeds and a warning is logged. The worker job checks the game is still disabled and logs that no
      CDN is configured; the purge call comes with the CDN (deployment.md section 5).
    - Scheduled publish ([BE-0010](../decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)):
      the worker's `publish-scheduled-content` job (every minute) calls `POST /internal/publish-scheduled`
      with `API_INTERNAL_SECRET` through `common/internal-api.ts`; the API publishes each due game (50 a
      run) under its row lock with the publish button's functions, as the system, or sends it back to
      `DRAFT` with a `games.schedule_cancelled` entry when it is no longer ready or is disabled. The worker
      now needs `API_INTERNAL_URL` and `API_INTERNAL_SECRET`. The secret check is shared as
      `isInternalCaller` (`common/http/internal-caller.ts`).
    - Eight audit actions: `games.submitted_for_review`, `published`, `scheduled`, `schedule_cancelled`,
      `unpublished`, `archived`, `disabled`, `enabled`.
  - **Tests (built):**
    - Unit: `games.publish-rules.test.ts` (58): every allowed move of the table and every refused one,
      each missing requirement by name, external games (`VALID` URL only, a build does not stand in), HTML
      without visible text. Worker: `internal-api.test.ts` (secret and path sent, `403` and a wrong shape
      fail, timeout and stop), `publish-scheduled-content.test.ts`, config (both new variables required).
    - Integration (`publication.routes.integration.test.ts`, 20): the publish check for a new draft and a
      ready game, a processing icon and a deleted build's files; publish with counts, audit and the cached
      origin answer flipping at once; `422` with the list and nothing written; two publishes at once,
      one `409` (3 rounds); publish, hide, publish keeps the first time; archive and publish again; review
      with `games.edit` and `403` for the rest; schedule in the past `400`, not ready `422`, published
      `409`, move and cancel; the scheduled run with a manual clock (not before the time, then published,
      a broken and a disabled game back to `DRAFT` with their audit entries, a second run does nothing);
      two overlapping runs publish once; the internal route needs the secret and is not in OpenAPI;
      disable refuses the page at once, queues the job, blocks publish until enable, `409` twice; a reason is
      required and a failing queue still disables; delete, restore and a runtime-configuration change clear
      the cached answer. Worker integration: `disable-game-origin` for a disabled, enabled and missing game.
    - 25 deliberate mutations of the rules, service, routes and repository: 22 caught. The three that
      survive are second layers kept on purpose: the "due" filter of `findDueScheduled` and the recheck
      under the lock in `publishIfDue` each cover for the other, and `scheduledPublishAt` is only ever
      given a time by `schedule`.

- [x] **P2-BE-22 — External URL method** — Built (2026-12-06)
  - **Do:** Safe-fetch helper (HTTPS, trusted host list setting, private-address and redirect checks,
    timeout, size cap); embedding check from response headers; `PUT …/external-source`; `check-external-url`
    job and the daily fan-out job.
  - **Where:** `apps/api/src/common/http/safe-fetch.ts`, `modules/games/external-source.*`,
    `apps/worker/src/game-processing/check-external-url.job.ts`.
  - **Depends on:** P2-BE-09, P1-BE-19.
  - **Done when:** an external game can be published only after a `VALID` check.
  - **Tests:** unit — private, loopback and link-local addresses refused, also after a redirect; `http://`
    refused; host not on the list refused. Integration (local server) — `X-Frame-Options: DENY` and a
    restrictive `frame-ancestors` give `INVALID`; `200` HTML with no restriction gives `VALID`; timeout gives
    `UNREACHABLE`.
  - **Plan change (P2-BE-02):** the `check-external-url` payload is `{ gameId, date }`, so the job id
    `check-external-url:{gameId}:{date}` comes from the payload (jobs-and-worker.md updated).
  - **Plan change (P2-BE-09):** a duplicated game keeps the source's `externalUrl` with an empty check, so
    it cannot be published until its own check has run.
  - **Plan change (P2-BE-19):** an external game has no active build, so the game-origin check never
    serves anything for it. That is correct, because its pages are on the other site. Nothing to change.
  - **Plan change (P2-BE-21):** the publish rule for a game with `integrationMethod` `EXTERNAL_URL` is
    `externalUrl` set and `externalCheckStatus = 'VALID'` (`games.publish-rules.ts`). So `PUT
    …/external-source` must clear `externalCheckStatus`, `externalCheckReason` and `externalCheckedAt`
    whenever the URL changes, or an old `VALID` would cover a new address. Test that a changed URL makes
    `publish-check` report `activeBuild` until the new check passes.
  - **Built (2026-12-06):**
    - `apps/api/src/common/http/safe-fetch.ts`: the one way to request an admin-typed address. `https://`
      only, no credentials, port 443 only; the host passes the caller's allow check before any lookup; every
      address the name resolves to must be public, checked inside the connection's own DNS lookup (IPv4 and
      IPv6 special ranges, including IPv4-mapped, NAT64, 6to4 and Teredo); redirects followed by hand, at
      most 5, each one checked again; one 10-second deadline; only the status and headers are read, the body
      is dropped, so no size cap is needed. Generic `User-Agent: ZappyoEmbedCheck/1.0`.
    - `modules/games/external-source.check.ts`: the trusted host match (a domain and its subdomains), the
      CSP `frame-ancestors` and `X-Frame-Options` reading, and the result with a `failure` code
      (game-pipeline.md section 12 lists them).
    - `modules/games/external-source.service.ts`: `put` checks before the transaction, then saves the
      address with its result under the game row lock (`games.external_source_updated`). A **published**
      game keeps a working address: a new one that fails is `422 EXTERNAL_URL_INVALID` (new error code). A
      game that is not external gets `422 BUSINESS_RULE_FAILED`.
    - **The check runs in the API, not the worker.** The plan put the fetch in the worker job. The admin's
      **Check URL** needs the answer at once, and the recheck needs the same rules, the trusted list and the
      conditional save, so both run in the API and the worker starts the recheck through two internal
      routes (decision BE-0010, section "Used again"): `POST /internal/external-url-checks` queues one
      `check-external-url` per published external game, and `POST /internal/external-url-checks/{gameId}`
      checks one. A recheck saves only if the address did not change during the check, never moves
      `updatedAt` (raw SQL, as Prisma's `@updatedAt` would), and audits `games.external_check_changed` (no
      admin) only on a change of status. Worker jobs: `maintenance/check-external-urls.job.ts` (daily 05:00
      UTC) and `game-processing/check-external-url.job.ts`.
    - Settings group `games` with `trustedExternalDomains` (validation: names only, lowercased, unique, at
      most 200), empty by default. The seed creates it like every group.
    - **Deferred:** "after several failures in a row the game is flagged and an admin is notified" needs a
      failure counter and staff notifications, which do not exist yet. Moved to P6-BE-15 (Plan change note
      there). A failing game is still never unpublished automatically.
  - **Tests (built):**
    - Unit `safe-fetch.test.ts` (12): public and private addresses (private, loopback, link-local,
      carrier-grade NAT, documentation, multicast, IPv6 loopback, ULA, link-local, IPv4-mapped, NAT64, 6to4);
      `http://`, credentials and another port refused; a host not on the list refused, look-alikes included;
      private IP literals refused (also hex and decimal forms); a name resolving to a private address, or to
      a public and a private one, refused before connecting; no lookup for a refused address.
    - Unit `external-source.check.test.ts` (13): trusted host matching; each `frame-ancestors` source form;
      `X-Frame-Options` `DENY`, `SAMEORIGIN`, `ALLOW-FROM`; several policies; report-only ignored.
    - Integration `external-source.routes.integration.test.ts` (18), against a local HTTPS site whose
      certificate is made at test time (`test/helpers/local-https-site.ts`): `200` HTML gives `VALID` with
      one request and the generic client name; `X-Frame-Options: DENY`, `SAMEORIGIN` and a restrictive
      `frame-ancestors` give `INVALID`; JSON, `204`, `404` and `503`; a timeout gives `UNREACHABLE` in about one
      second; a redirect to a private, link-local, IPv6 loopback or private-IP address is refused, also to
      `http://`, to another host, and endless redirects (stopped after the limit, counted); a host off the
      list is never requested; `400` for
      `http://`; `422`, `404` and `403` cases; publish only after `VALID` and a changed URL needs its own
      check; a published game keeps its address on a failing change; the internal routes need the secret
      (before the id); the fan-out queues published external games only; the recheck keeps `updatedAt`,
      audits a change of status once, leaves the game published, skips a URL changed during the check, and
      skips games that are not external, have no address, are in the bin or do not exist.
    - Worker: `internal-api.test.ts` (the two new calls, the game id encoded in the path),
      `check-external-urls.test.ts` (both jobs: one call, logs, retried on failure), `jobs.test.ts` (daily at
      05:00, job registered). Validation: the `games` settings group test.
    - Mutation check: 31 changes to the new code (address ranges, target rules, redirect re-check and
      limit, framing rules, status and content checks, the published-game guard, the conditional save, the
      audit on change, the fan-out filter, the internal secret and the permission); all 31 fail a test.
  - **Changed (P2-AD-14, 2026-12-12):** `PUT …/external-source` is a game edit like the other tabs' saves:
    the body is `{ externalUrl, updatedAt }`, a stale `updatedAt` is refused (`409 STALE_UPDATE`) before the
    remote site is asked and again under the lock, the save moves `updatedAt`, and the answer adds the new
    `updatedAt` (`ExternalSourceSchema`), so the tab's other form can save after it without a conflict. The
    daily recheck still never moves `updatedAt`. Integration: the external source tests send the loaded
    version, and a new test checks a stale body is refused without a request to the site (19 passing).

### Housekeeping and admin support

- [x] **P2-BE-23 — Build deletion and cleanup jobs** — Built (2026-12-06)
  - **Do:** `DELETE …/builds/{buildId}` and `delete-build-files`; `purge-inactive-builds`;
    `cleanup-upload-sessions`; `cleanup-temp-files`; `apply-build-headers` after a runtime config change that
    affects stored headers.
  - **Where:** `apps/worker/src/game-processing/`, `apps/worker/src/maintenance/`.
  - **Depends on:** P2-BE-17, P2-BE-20.
  - **Done when:** storage does not grow from abandoned uploads, failed builds or old versions.
  - **Plan change (P2-BE-06):** a folder session has no multipart upload; cleaning it up is deleting the
    prefix `uploads/{id}/`, as `discard` in `uploads.service.ts` does.
  - **Plan change (P2-BE-16):** `apply-build-headers` rewrites each object with `gameFileHeaders` (the full
    set, since a copy with new headers drops any header not given again; storage.md section 5) and keeps
    its `checksum-sha256`. A `.unityweb` file needs its first bytes read again.
  - **Plan change (P2-BE-17):** add the sweep P2-BE-05 asked for to a maintenance job: queue
    `process-build` again for every `QUEUED` build older than a few minutes (its job could not be added
    while Redis was down), with a test. `cleanup-temp-files` removes `{WORKER_TEMP_DIR}/builds/{buildId}/`
    folders older than a few hours whose build is not `SCANNING` or `PROCESSING`. A `FAILED` build keeps its
    upload in quarantine for Retry; `cleanup-upload-sessions` deletes it when the session expires.
  - **Plan change (P2-BE-19):** the preview check refuses a build once `files_deleted_at` is set, so set it
    when deletion starts, not when it ends.
  - **Plan change (P2-BE-20):** take the game row lock (`repository.lockGame`) before checking that a build
    is not active and setting `files_deleted_at`. An activation holds the same lock, so a build cannot be
    activated while it is being deleted, and the reverse. Test both orders.
  - **Plan change (P2-BE-21):** a game's publish requirements need its active build `READY` with its files,
    so deleting files of the active build stays impossible; nothing else changes here. The games module's
    `remove` (move to the bin) does not take the row lock yet; take it there too (`lockAndLoad` in
    `games.service.ts`), so a publish and a delete of the same game cannot interleave their recounts.
  - **Tests:** integration — active build can never be deleted (API and job both refuse); retention keeps
    the newest N; expired sessions' parts are aborted; header rewrite changes stored headers and is safe to
    run twice.
  - **Built (2026-12-06):**
    - API: `DELETE …/builds/{buildId}` (`builds.delete`, `204`). Under the game row lock it refuses the live
      build and builds `QUEUED`, `SCANNING` or `PROCESSING` (`409`), sets `files_deleted_at` and audits
      `game_builds.deleted`; after the commit it queues `delete-build-files` (`503 SERVICE_UNAVAILABLE` if
      the queue is down; the build stays deleted). Deleting again only queues the job again. Retry now
      refuses a deleted build, also in the repository's conditional update, so a delete and a retry cannot
      both win.
    - `POST /internal/purge-inactive-builds`: the same delete, with no admin (`reason: 'retention'`), for
      `READY` inactive builds beyond the newest `keptInactiveBuilds` per game that are at least
      `inactiveBuildMinAgeDays` old (new fields of settings group `games`, defaults 5 and 7), skipping games
      in the bin; builds whose files are already deleted do not count. Each run also queues
      `delete-build-files` again for builds deleted in the last two days, so a job the queue refused (here
      or after an admin's delete) is not lost. `POST /internal/requeue-stuck-builds`: `process-build` again,
      with `replaceFinished`, for builds `QUEUED` 5 minutes after their last change. Both in
      `game-builds.internal-routes.ts` (BE-0010, "Used again").
    - `games.service`: `remove` takes the row lock (`lockAndLoad`). Every save of the runtime configuration
      queues `apply-build-headers` for each build `READY`, `QUEUED`, `SCANNING` or `PROCESSING` whose files
      are not deleted (a queue failure is logged; saving again queues it).
    - Worker: `delete-build-files` (checks again: marked deleted, not live, not being processed; deletes the
      prefix, the manifest and the quarantine upload), `apply-build-headers`, `purge-inactive-builds` and
      `requeue-stuck-builds` (call the API), `cleanup-upload-sessions` (aborts expired open uploads and marks
      them `EXPIRED`; deletes quarantine folders whose session is gone, cancelled, expired, or completed past
      `expiresAt` with no build in progress) and `cleanup-temp-files` (work folders untouched for 6 hours,
      unless their build is waiting or being processed). Schedules: purge 03:30, requeue every 5 minutes,
      upload cleanup :15 and temp cleanup :45 every hour.
    - Header rewrite (changes the P2-BE-16 note): the manifest holds each file's type and encoding as `STORE`
      decided them, so `apply-build-headers` builds the full header set from it (`storedFileHeaders`, sharing
      `headersOf` with `gameFileHeaders`) and copies the object onto itself, keeping `checksum-sha256`. No
      `.unityweb` file is read again. A file that already matches is not copied (`hasHeaders`, now shared
      with `STORE`), so a second run changes nothing. A build still being processed makes the job fail and
      retry; `FINALIZE` re-reads the setting and rewrites what `STORE` wrote if it changed meanwhile, so a
      long build ends right even when the job's retries run out. A setting changed during the rewrite is
      applied again (the stable job id means a second job is not added while this one runs). No CDN yet, so
      nothing is purged.
    - Doc fix: game-pipeline.md section 6 said a `REJECTED` build's upload stays in quarantine; the code
      deletes it when the build is rejected, and the doc now says so.
  - **Tests (built):**
    - API integration (`build-deletion.routes.integration.test.ts`, 19): delete marks, keeps the row, audits
      and queues, and preview, activate and retry then refuse; failed and rejected builds can be deleted;
      the live build and builds waiting or processing cannot, and nothing is queued; 404s; deleting twice;
      `builds.delete` (a content manager gets `403`, a game manager `204`); `503` when the queue is down;
      delete then activate, activate then delete, and both at once five times (exactly one wins and the
      game never points at deleted files); internal routes need the secret; retention keeps the live build
      and the newest five, ignores failed builds and already deleted ones, leaves recent builds and binned
      games alone, audits with no admin; requeue of deletions from the last two days only; the stuck sweep;
      a runtime config save queues `apply-build-headers` for ready and queued builds only.
    - Worker integration (`build-housekeeping.integration.test.ts`, 14, real Garage): file delete and its
      refusals (not marked, live, processing, gone), safe to repeat, the next build's files kept; header
      rewrite to isolated and back, checksum and cache rules kept, second run rewrites 0, a change during the
      rewrite applied again, retry while processing, skip of failed and deleted builds, missing manifest;
      expired open upload aborted (its parts are gone), open one untouched; quarantine folders deleted or
      kept by status, lifetime and build; temp folders. Plus `process-build`: isolation turned on after
      `STORE` is rewritten at `FINALIZE`.
    - Unit: `storedFileHeaders` equals `gameFileHeaders` for the same file; the purge and requeue jobs; the
      internal API client's two new calls; the job registry's schedules. Settings: the retention fields.
    - The upload cleanup is tested in its parts, on the file's own sessions: the quarantine bucket is shared
      with other test files running at the same time (backend testing.md section 2).
    - Mutation check: 49 hand-made changes to the new code (each refusal of the delete, the lock-free
      re-delete, the queue failure, every filter of the retention query, the time limits, the internal
      secret, the permission, the jobs' checks, the header comparison and checksum, the cleanup rules, the
      schedules, the `FINALIZE` recheck); all 49 fail a test. Two first survived (the retention query's
      "not the live build" and "game not in the bin" filters, which the delete's own checks hid); the
      retention tests now make the live build one of the newest and check that the purge never picks the
      binned games' builds.

- [x] **P2-BE-24 — Bulk actions and manual order** — Built (2026-12-06)
  - **Do:** `POST /v1/admin/games/bulk` (each action checks its own permission and rules per game, returns
    per-game results) and `PUT /v1/admin/games/order`.
  - **Where:** `apps/api/src/modules/games/`.
  - **Depends on:** P2-BE-21.
  - **Done when:** a bulk publish reports which games succeeded and which failed and why.
  - **Tests:** integration — mixed result set; no partial write for a single game; permission per action.
  - **Plan change (P2-BE-09):** `DELETE` runs the service's `remove` per game (it recounts the catalogue);
    `SET_CATEGORY` adds the category and makes it primary through the same rules as `PATCH`.
  - **Plan change (P2-BE-21):** `PUBLISH`, `UNPUBLISH` and `ARCHIVE` run `changeStatus` per game, each in its
    own transaction, so a game's `422 GAME_NOT_READY` (with its `missing` list) or `409` is that game's
    result and does not stop the others.
  - **Built (2026-12-06):**
    - `POST /v1/admin/games/bulk` (route access `authenticated`; `games-bulk.service.ts` checks the action's
      permission before touching any game: publish, unpublish and archive `games.publish`, delete
      `games.delete`, set category `games.edit`, the same as the one-game routes; `403` otherwise). Games run
      one after another through the one-game service calls (`changeStatus`, `remove`, the new
      `setPrimaryCategory`), each in its own transaction. A refused game's `AppError` becomes its result
      (`code`, `message` and `details`, so `GAME_NOT_READY` carries `missing`); an unexpected fault is logged
      and reported for that game as `INTERNAL_ERROR`; the others go on. Results come back in request order.
      Contract change: `BulkGameResultSchema.error` now has `code` from the error-code list and optional
      `details`.
    - Set category: checked once that the category exists (`400` for the whole request), then per game
      under the row lock: already primary → success with no change; otherwise the category is added (if
      missing) and made primary, the catalogue is recounted for a published game and `games.updated` is
      audited. A game that already has 10 categories (`MAX_CATEGORIES_PER_GAME`, now exported) and not this
      one is `422 BUSINESS_RULE_FAILED`. The category is checked again inside the game's transaction, so one
      deleted while the request runs refuses the games after it.
    - `PUT /v1/admin/games/order` (`games.edit`, `204`): under an advisory lock (one save at a time), every id
      must be a game not in the bin (`400 VALIDATION_ERROR` listing the others; nothing saved). The listed
      games take `sort_order` 0, 1, 2… and every other game (also in the bin) the next number, in two SQL
      updates that skip rows already right. `updatedAt` does not move, so an open edit form can still save.
      New audit action `games.reordered` (no entity id; `details.orderedGameIds`).
    - Docs: api-design rows, security.md section 8, testing.md section 2 (one suite run at a time; the
      trigger technique), admin `screens.md` (manual order is set on the games list), notes in the admin plan
      (P2-AD-09) and the Phase 3 plan (P3-BE-02, P3-BE-07).
  - **Tests (built):**
    - API integration (`games-bulk.routes.integration.test.ts`, 21): a mixed publish (ready, not ready with
      its `missing` list, already published, unknown, in the bin) in request order with only the ready game
      changed, recounted and audited; hide and archive per game; delete with recount and a binned game
      `NOT_FOUND`; set category (added and primary, published game counted, a category the game has made
      primary without a duplicate, already primary changes nothing, ten categories refused and left as they
      were, one of ten made primary, unknown and deleted category `400`); a game whose transaction fails
      half-way (a test trigger refuses its audit row after the category writes) is left exactly as it was
      and the next game still succeeds; a category deleted during the request; each action's permission
      (`403` and nothing changed, then success with the right permission); no session `401`; unknown action
      and 101 games `400`. Order: listed first in order, everyone else after (also binned), `updatedAt`
      kept, the admin list sorted by `sortOrder`, the audit entry, a second save replacing the first;
      unknown or binned ids `400` with nothing saved; two saves at once; `games.edit`, repeated and empty
      lists.
    - Unit (`games-bulk.service.test.ts`, 9): the permission table, which service call each action makes, the
      whole-request refusals before any game, refused games with and without details, an unexpected fault
      logged for its game only. Validation: the result schema keeps `details` and refuses an unknown code.
    - Mutation check: 34 hand-made changes to the new code (each action's permission and service call, the
      whole-request refusals, the details and the fault handling, the already-primary skip, the ten-category
      limit, the recheck of the category, the category write, the recount, the primary write, the audit
      entries, the order's id check, advisory lock, positions, "after" number and bin filter, the route
      permission); all 34 fail a test (removing the advisory lock fails the two-saves-at-once test).

- [x] **P2-BE-25 — Minimal dashboard counts** — Built (2026-12-06)
  - **Do:** `GET /v1/admin/dashboard` returning game counts by status, builds in progress and failed builds.
  - **Where:** `apps/api/src/modules/analytics/dashboard.*` (grown in Phase 7).
  - **Depends on:** P2-BE-18.
  - **Done when:** the admin shell can show real numbers.
  - **Tests:** integration — counts match seeded data; needs `dashboard.view`.
  - **Built (2026-12-06):**
    - `GET /v1/admin/dashboard` (`dashboard.view`) in the new `modules/analytics/` (`dashboard.repository`,
      `dashboard.service`, `dashboard.admin-routes`, `index`): `gamesByStatus` with every status (`0` when
      none), `buildsInProgress` (`UPLOADING`, `QUEUED`, `SCANNING`, `PROCESSING`) and `buildsFailed`
      (`FAILED`, `REJECTED`). Games in the bin and their builds, and builds whose files were deleted, are left
      out, so the numbers match the games list and what an admin can still act on.
    - Added for the admin dashboard step (P2-AD-23 asks for "the latest builds with their status", which no
      endpoint gave): `recentBuilds`, the five newest builds (same filter) with game id and title, version,
      status and time, newest first. It names games, so it is `null` for an admin without `games.view`.
    - The contract moved from `games.schemas.ts` to `packages/validation/src/analytics/dashboard.schemas.ts`
      (it grows in Phase 7), with `BUILD_STATUSES_IN_PROGRESS`, `BUILD_STATUSES_FAILED` and
      `DASHBOARD_RECENT_BUILDS`.
    - Fix found on the way: caching.md says admin answers are `no-store`, but only the sign-in routes sent
      it. The admin route guard now sets `Cache-Control: no-store` on every `/v1/admin/` answer.
  - **Tests (built):**
    - API integration (`dashboard.routes.integration.test.ts`, 5): zeros for every status at first; exact
      counts per game status and for builds in progress and failed, with binned games, their builds and a
      deleted build left out; the five newest builds in order with their game, leaving out deleted builds and
      binned games; `recentBuilds` `null` without `games.view`; `403` without `dashboard.view`, `401`
      without a session; `no-store`. Guard: an admin answer, allowed or refused, is `no-store`.
    - Validation: every game status needs a count, at most five builds or `null`, and each unfinished build
      status counts in exactly one number (`READY` in none); both new schemas convert to JSON Schema.
    - Mutation check: 12 hand-made changes (each filter, the order and limit, the `games.view` gate, the two
      status lists swapped, the zero default, the game title, the guard's header, the route permission); all
      12 fail a test.

- [x] **P2-BE-26 — Verify with real builds**
  - **Do:** Run each real build fixture through upload → process → preview → activate → play through the
    proxy. Fill the table at the end of [../game-pipeline.md](../game-pipeline.md). Fix what fails. Confirm
    no double compression and WebAssembly streaming for Unity.
  - **Where:** `tests/fixtures/`, pipeline integration tests, P2-PL-04 header test, P2-PL-06 record.
  - **Depends on:** P2-BE-17 to P2-BE-21, P2-PL-02, P2-PL-04.
  - **Done when:** every engine we claim to support has a dated row in the table.
  - **Tests:** integration — one pipeline test per real fixture asserting status, detected engine, entry
    point and stored headers. Playing in a browser is covered by the end-to-end scenarios in P2-PL-05.
  - **Plan change (built in parts, 2026-12-12):** our own HTML5 Canvas and Phaser builds (P2-FE-12) are
    verified now; the Unity WebGL modes, Godot, Construct, PlayCanvas and Three.js wait for the owner's builds
    (root README open question 3). The step is ticked only after them.
  - **Built, part 1 (2026-12-12):** the worker's pipeline test for the four `example-*.zip` builds now also
    checks every stored file's content type and cache rule against the table in section 10 of
    [../game-pipeline.md](../game-pipeline.md) (HTML at 60 seconds; scripts, styles and images immutable; no
    content encoding), and the file count. With the end-to-end tests (admin scenarios 13 and 14 and
    `tests/e2e/real-builds/`, frontend P2-FE-15) the Phaser and HTML5 Canvas rows of section 15 are filled,
    dated 2026-12-12; the other rows say which build is missing. The detected engines (HTML5, Phaser) were
    right, so no detector signal changed. The example builds hold no compressed files, so double compression
    and WebAssembly streaming are checked with the Unity builds.
  - **Tests (built, part 1):** the four example tests pass (`process-build.integration.test.ts`). Checked
    against a real fault: SVG files stored as `application/octet-stream` fail all four.
  - **Built, part 2 — open-source engine samples (2026-12-14):** the owner approved open-source samples
    ([decision 0023](../../decisions/0023-open-source-engine-samples-as-test-builds.md)). The pipeline test
    runs three more real builds: `sample-threejs-cubes.zip` (Three.js from npm), `sample-playcanvas-orbs.zip`
    (the PlayCanvas engine from npm) and the official Godot "Pong" demo, exported by the Godot 4.8 editor at
    test time (`godotSamplePath()` in `@zappyo/test-fixtures`: the editor and the web template are downloaded
    from the Godot release on GitHub and checked against pinned hashes). Each must be `READY` with the right
    engine, its evidence lines and every file's stored content type and cache rule (`.wasm`
    `application/wasm`, `.pck` `application/octet-stream`). The detectors were right for all three, so no
    signal changed. The Three.js, PlayCanvas and Godot rows of section 15 of
    [../game-pipeline.md](../game-pipeline.md) are filled, dated 2026-12-14. Construct has no open-source
    export, so it waits for the owner with the Unity builds; the step stays open.
  - **Tests (part 2):** the worker's `process-build.integration.test.ts` passes (75 of 75, the three samples
    included); preview and play in `tests/e2e/real-builds/` (frontend P2-FE-15 part 3).
  - **Built, part 3 — Unity WebGL with Brotli files (2026-12-15, at the owner's request):** the pipeline test
    runs the open-source Unity sample (decision 0023, amended): the published Unity 6 WebGL 2 build of
    `JohannesDeml/UnityWebGL-LoadingTest` (MIT), Brotli, no decompression fallback, downloaded with pinned
    hashes (`unitySamplePath()`). It must be `READY` as `UNITY_WEBGL` with `index.html` as its entry point and
    the three evidence lines (the loader, the entry page's `createUnityInstance`, the framework file); 8 files
    stored; `.wasm.br` as `application/wasm`, `.framework.js.br` as `text/javascript` and `.data.br` as
    `application/octet-stream`, each with `Content-Encoding: br` and
    `public, max-age=31536000, immutable, no-transform`; the loader as `text/javascript` with no encoding; and
    the memory hint, the `.data` and `.wasm` sizes in MB rounded up (4). The detector was right, so no signal
    changed. **No double compression and WebAssembly streaming:** on the website the browser decodes each
    file once and Unity starts (the sample has no fallback, so a file sent without its encoding or compressed
    twice stops it), and the test fails on any of the loader's warnings about streaming compilation or
    compressed data (frontend P2-FE-15 part 4). The Unity Gzip, uncompressed and decompression-fallback
    builds and Construct still wait for the owner: no open-source build exists in those modes; the step
    stays open.
  - **Tests (part 3):** `process-build.integration.test.ts` passes, 76 of 76, in the sandbox and in CI (CI run 49459434323, commit cf021d3, 2026-12-15). Its first run expected the cache
    rule without `no-transform`, which the header table adds to every pre-compressed file on purpose
    (section 10 of [../game-pipeline.md](../game-pipeline.md)); the test was wrong, not the pipeline.
  - **Plan change (owner, 2026-12-15): re-packed Unity variants.** No open-source Unity build exists with
    Gzip or without compression, so the fixtures make both from the Brotli sample: the three `.br` files
    are decompressed (their SHA-256 pinned, so an unexpected change stops the build), written again as
    `.gz` (gzip) or with no suffix, and `index.html` is changed to load the new names. These are not Unity
    exports, so the game-pipeline.md rows say "re-packed"; the decompression-fallback mode cannot be made
    this way (its loader and framework carry Unity's own decompressor) and still waits for the owner.
    Tests: the pipeline test runs both variants (engine, evidence, every stored file's type, encoding and
    cache rule, the memory hint); the e2e preview and game page play both until Unity has started.
  - **Built, part 4 — re-packed Gzip and uncompressed Unity (2026-12-15):** `unitySamplePath(compression)`
    and `unitySampleFiles(compression)` in `@zappyo/test-fixtures`; the Unity pipeline test runs once per
    mode. Gzip: `.wasm.gz`, `.framework.js.gz` and `.data.gz` stored with `Content-Encoding: gzip`, the inner
    type and `no-transform`, memory hint 5 MB. Uncompressed: `.wasm` as `application/wasm` (so the browser
    can compile it while it streams), `.framework.js` as `text/javascript` and `.data` as
    `application/octet-stream`, no encoding, the plain immutable rule, memory hint 15 MB. The detector and the
    header table were right for both, so nothing in the pipeline changed. The Unity Gzip and uncompressed
    rows of [../game-pipeline.md](../game-pipeline.md) section 15 are filled and marked re-packed. Only the
    decompression-fallback build and Construct still wait for the owner; the step stays open.
  - **Tests (part 4):** `process-build.integration.test.ts` passes, 78 of 78 (the Unity test for each of
    the three modes).
  - **Done (2026-12-19):** the owner chose to launch with the tested open-source samples; Construct and
    Unity's decompression fallback stay "not verified" and the owner sends builds later if needed
    ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14). Every real build we have runs
    through the pipeline test, and every row of section 15 of [../game-pipeline.md](../game-pipeline.md) is
    dated: verified for HTML5 Canvas, Phaser, Godot, PlayCanvas, Three.js and Unity WebGL with Brotli, Gzip
    and no compression (the last two re-packed); "Not verified — no build" for Construct and the
    decompression fallback, whose detection and headers are implemented and unit-tested only. No engine is
    claimed as verified without a real build: `/submit-game` lists those two as not yet verified
    (P8-FE-06). If the owner sends either build, it gets a pipeline test like the others.
  - **Tests (passed, 2026-12-19):** CI run 50470290464 (commit 2d75caa, 2026-12-19), all 12 jobs green:
    "Integration tests" ran `process-build.integration.test.ts`, 108 of 108 (every real build above, with
    its status, engine, entry point and stored headers); "Browser tests (scenarios, all browsers)" played
    them through the proxy (`tests/e2e/real-builds/`, 88 passed and 12 skipped in headless Firefox, which
    has no WebGL).


### Public game page

- [x] **P2-BE-27 — Minimal public game resource** — Built (2026-12-06)
  - **Do:** `GET /v1/games/{slug}` with only what the Phase 2 game page needs (P2-FE-13): slug, title, short
    description, icon and artwork URLs, the primary category (slug and name) and the `play` object, every
    field of the player's `PlayableGame` (kyp/frontend/game-player.md section 2). Only a `PUBLISHED` game,
    not in the bin, not disabled, with something to play (a ready active build whose files exist and an entry
    point, or an external URL); anything else is `404 NOT_FOUND`. A public mapper of its own that never
    reads internal fields. `Cache-Control: public, max-age=60`. Phase 3 (P3-BE-02) grows this resource and
    adds the list, `…/related` and `…/play`.
  - **Where:** `apps/api/src/modules/games/games.routes.ts` (public routes), `games.public-service.ts`,
    `games.public-mapper.ts`, `games.public-repository.ts`; `packages/validation/src/games/public-game.schemas.ts`.
  - **Depends on:** P2-BE-20, P2-BE-21, P2-BE-22.
  - **Done when:** the website can render the minimal game page and start the player from this answer.
  - **Tests:** unit — the mapper: hosted and external `play`, the engine fallback, desktop-only gives
    `requiresKeyboard` and only `DESKTOP`, the engines that need WebGL; its output has no field from a
    denylist (storage keys, scan results, admin ids, notes, counts). Validation — the schema's union, and it
    converts to JSON Schema. Integration — a published hosted and a published external game answer with the
    right `play`; draft, in review, scheduled, hidden, archived, binned and disabled games, a game whose
    active build's files were deleted and an unknown slug all give `404`; a slug that is not a slug gives
    `400`; `Cache-Control`; activating another build changes `play.buildId`.
  - **Why now:** P2-FE-13 must play a published game on the public site, and the public endpoints were all
    in Phase 3. Only the one-game read moves; decision
    [BE-0011](../decisions/BE-0011-minimal-public-game-resource-in-phase-2.md).
  - **Built (2026-12-06):**
    - Contract `PublicGameSchema` with `play` (`GamePlaySchema`, a union of `HostedGamePlaySchema` and
      `ExternalGamePlaySchema`) and `PublicGameParamsSchema`.
    - `games.public-repository.ts` selects only public columns (images: `ICON` and `THUMBNAIL`, `READY`
      assets only); `games.public-mapper.ts` builds the answer and gives `null` when there is nothing to
      play; `games.public-service.ts` answers `404` for that and for a missing game; `games.routes.ts` (the
      module's public routes file) holds the route, registered by the games module.
    - Derived fields: `requiresKeyboard` from desktop-only (which also keeps only `DESKTOP`), `requiresWebGL`
      for Unity, Godot, PlayCanvas and three.js, the engine fallback, the default runtime configuration, a
      hidden primary category left out, the artwork is the thumbnail.
    - Fix found on the way: the fixtures test that writes every fixture twice timed out (5 s) in a busy
      `pnpm check` since the Phaser example zips joined it (P2-FE-12); it now has 30 s.
  - **Tests (built):**
    - Unit (`games.public-mapper.test.ts`, 21): the full hosted answer, checked against the contract; no
      key from a denylist of 25 internal fields anywhere in it; the external answer; desktop-only; the eight
      engines and WebGL; the engine fallback; defaults; bad stored parameters; five ways of having nothing to
      play; hidden category and missing images.
    - Validation (`public-game.schemas.test.ts`, 5, and the JSON Schema test for the new schemas): both
      kinds, each needing its own fields, HTTPS only, the game key, unknown keys dropped, the slug
      parameter.
    - Integration (`games.public.integration.test.ts`, 13): hosted and external answers with
      `public, max-age=60`; `404` with `no-store` for draft, in review, scheduled, hidden, archived, binned,
      disabled and deleted-files games; an icon that is not ready gives no URL; unknown slug `404`, a value
      that is not a slug `400`; activating build 2 changes `play.buildId` at once.
    - Mutation check: 18 hand-made changes (each condition of the select and the playable check, the
      derived fields, the filters, the images, the category, the cache header); all 18 fail a test (the
      ready-image filter only after the not-ready icon test was added).

- [x] **P2-BE-28 — Upload limits for uploaders** — Built (2026-12-06)
  - **Do:** `GET /v1/admin/upload-limits` answers the upload limits from the `uploads` settings group:
    `maxArchiveBytes`, `maxExtractedBytes`, `maxFileCount`, `maxSingleFileBytes`, `maxMediaBytes`. It needs
    `builds.upload` or `media.manage` (the route asks for a full session and the service checks; `403`
    otherwise). Nothing else of the group (forbidden file types, compression ratio, session lifetime) is
    given.
  - **Where:** `apps/api/src/modules/uploads/uploads.admin-routes.ts`, `uploads.service.ts`;
    `packages/validation/src/uploads/uploads.schemas.ts` (`UploadLimitsSchema`).
  - **Depends on:** P2-BE-05.
  - **Done when:** an admin who may upload sees the limits before choosing a file, without
    `settings.manage`.
  - **Tests:** validation — the schema and its JSON Schema. Integration — `media.manage` alone and
    `builds.upload` alone get the defaults; a changed setting shows at once; neither permission gives `403`,
    no session `401`; the answer has only the five fields.
  - **Why now:** [../../adminpanel/ui-ux.md](../../adminpanel/ui-ux.md) section 11 shows the limits before a
    file is chosen (P2-AD-02, P2-AD-16), but the `uploads` group is readable only with `settings.manage`.
  - **Built (2026-12-06):** `UploadLimitsSchema` in the uploads contracts; `limits(actor)` in the uploads
    service (either upload permission, otherwise `403 FORBIDDEN`); the route in `uploads.admin-routes.ts`.
  - **Tests (built):** validation (`uploads.schemas.test.ts`) — the five limits kept and the rest of the
    group dropped, zero refused; the JSON Schema test picks the schema up. Integration
    (`uploads.routes.integration.test.ts`, 3 new, 19 in the file) — `media.manage` alone and
    `builds.upload` alone get exactly the five defaults; a changed `maxMediaBytes` shows at once;
    `games.edit` gets `403`, no session `401`. Mutation check: 4 changes, 3 caught; the fourth (an extra
    field in the service's answer) cannot reach the browser, because the route's response schema strips
    any field it does not list.

- [x] **P2-BE-29 — Delete a game forever** — Built (2026-12-12)
  - **Do:** `POST /v1/admin/games/{gameId}/delete-forever` (`games.delete`, `204`) deletes a game in the bin
    for good. Under a lock on the game row: `404` for an unknown game; `409 INVALID_STATE_TRANSITION` if the
    game is not in the bin, a build is `QUEUED`, `SCANNING` or `PROCESSING`, or an upload session is still
    `OPEN`. Then, in the same transaction, it queues `delete-game-files` (`{ gameId, gameKey, buildIds }`,
    15-second delay, replacing a finished job of the same game) and only then deletes the row: builds,
    runtime configuration, media and catalogue links and upload sessions go by `ON DELETE CASCADE`; the media
    library keeps its images. A job that cannot be queued gives `503 SERVICE_UNAVAILABLE` and nothing is
    deleted. Audited as `games.deleted_forever`. The game-origin cache is cleared after the commit. The new
    worker job deletes `games/{gameKey}/` and each build's manifest once the row is gone, and throws (to be
    tried again) while the row exists ([BE-0012](../decisions/BE-0012-delete-forever-queues-the-file-job-first.md)).
  - **Where:** `apps/api/src/modules/games/games.admin-routes.ts`, `games.service.ts` (`deleteForever`),
    `games.repository.ts` (`lockForDeleteForever`, `deleteForeverFacts`, `deleteForever`);
    `apps/api/src/common/queues/job-producer.ts` (`delayMs`); `apps/worker/src/game-processing/
    delete-game-files.job.ts`, `apps/worker/src/jobs.ts`; `packages/validation/src/jobs/game-processing.jobs.ts`
    (`DELETE_GAME_FILES`); `packages/storage/src/keys.ts` (`gamePrefix`).
  - **Depends on:** P2-BE-09, P2-BE-23.
  - **Done when:** the admin's bin (P2-AD-22) can delete a game forever and no file of it stays in storage.
  - **Tests:** unit — the job payload refuses a game key that could leave its folder; `gamePrefix` checks the
    key. Integration (API) — success removes the rows (the media asset and tag stay), queues the job with
    the delay and audits; `404` unknown and after delete; `409` not in the bin, a build in progress, an
    open upload; `503` deletes nothing; `games.view` gets `403`. Integration (worker) — files kept while the
    game exists; removed after, another game's files untouched; files kept when another game has the key.
  - **Why now:** P2-AD-22's bin offers "Delete forever" with typed confirmation, and no endpoint did it.
  - **Built (2026-12-12):** as above. The job producer gains `delayMs` (BullMQ `delay`) and the test app's
    capturing producer records it. Upload folders are left to `cleanup-upload-sessions`, which already
    deletes the folder of a session that no longer exists (the worker test proves it for a deleted game).
    P7-BE-12's `purge-soft-deleted` is noted to use the same service call.
  - **Tests (built):** `games.routes.integration.test.ts` (3 new, 15 in the file, and the permissions test
    covers the new route); `job-producer.integration.test.ts` (1 new: a delayed job is `delayed` with its
    delay); `build-housekeeping.integration.test.ts` (3 new, 17 in the file); `keys.test.ts` (`gamePrefix`
    and two refused keys); `phase-2-jobs.test.ts` (1 new). Mutation check: 20 changes, 19 caught; the
    survivor (skipping the `missing` check) is equivalent, because loading the game then answers `404` too.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | ZIP safety rules, extraction limits, file checks, heuristics, entry point, engine detectors, header map, publish rules, transition table, sanitiser, safe fetch, CSP builder, tree rules | Vitest |
| Integration | Categories, tags, media, games, upload sessions against Garage, the full `process-build` job with good, broken and malicious fixtures, resume and cancel, ClamAV, preview and origin checks, activate and rollback under concurrency, scheduling, cleanup jobs | Vitest + real Postgres/Redis/Garage/ClamAV |
| End-to-end | Scenarios 2–7, 9–11, 13–15, 21, 22 are owned by P2-PL-05 and exercise these endpoints | Playwright |
| Manual checks | Upload a real Unity build through the admin panel; open the preview in three browsers; read `scan_result` for a suspicious sample | — |

## Definition of done

- [x] All steps ticked. (2026-12-19, P2-BE-26 last.)
- [x] All tests listed above pass in CI. (CI run 50470290464, commit 2d75caa, 2026-12-19: "Format, lint, type-check, unit tests, build", "Integration tests" and the browser jobs all green. The manual checks are not CI tests: the automated scenarios upload the Unity sample through the admin panel and preview it in four browser projects; `scan_result` is checked by the integration tests.)
- [x] Lint and type-check pass. (The same CI run.)
- [x] ZIP safety, token and safe-fetch code meet the security coverage target: add their folders to the 95%
  floors in `apps/worker/vitest.coverage.config.ts` and `apps/api/vitest.coverage.config.ts` (built in
  P1-PL-08; `pnpm test:coverage`, run by CI). Done 2026-12-14: the floors name the ZIP safety code, the
  preview tokens and proxy checks, safe fetch and the sanitiser. New tests for the refusals that had none:
  a folder inside a file and strong encryption in the archive check; the system DNS lookup, the lookup's
  family and single-address forms, an untrusted certificate, a refused connection and a redirect to an
  invalid address in safe fetch (`safe-fetch.integration.test.ts`, against the local HTTPS test site). With
  only safe fetch's unit tests the run fails on its floor (73% < 95%), so the floor is enforced.
- [x] The real-build table in [../game-pipeline.md](../game-pipeline.md) is filled for every engine we claim. (2026-12-19: every row is dated; Construct and Unity's decompression fallback say "Not verified — no build", the owner's choice in [decision 0038](../../decisions/0038-owner-launch-answers.md) point 14, and are not claimed as verified anywhere.)
- [x] kyp docs updated (list below). (Checked in P2-PL-07: part 1 on 2026-12-14, the closing status lines on 2026-12-19.)

## Docs to update when this plan is finished

- [../game-pipeline.md](../game-pipeline.md) — verified table, final limits, any changed rule.
- [../api-design.md](../api-design.md), [../database-design.md](../database-design.md), [../jobs-and-worker.md](../jobs-and-worker.md), [../storage.md](../storage.md).
- [../decisions/BE-0007-proxy-served-game-files-and-preview-token.md](../decisions/BE-0007-proxy-served-game-files-and-preview-token.md) — preview cookie outcome and status.
- [../decisions/BE-0004-staged-resumable-build-processing.md](../decisions/BE-0004-staged-resumable-build-processing.md), [../decisions/BE-0005-atomic-active-build-pointer.md](../decisions/BE-0005-atomic-active-build-pointer.md) — status.
- [../README.md](../README.md) — current state line.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| — | Nothing. Until 2026-12-19, P2-BE-26 waited for a Construct build and a Unity WebGL build with the decompression fallback; the owner chose to launch with the open-source samples ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14), so those two stay not verified. | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-05 | Recorded the owner's answers of 2026-12-05: embedding permission is confirmed for all external sites, so P2-BE-22 is no longer blocked; the automatic header check still runs. |
| 2026-12-05 | Reviewed against Phase 1 as built (P1-PL-11). The paths fit the code: new jobs are `defineJob` definitions registered in `apps/worker/src/jobs.ts`, in folders beside `maintenance/`; settings groups go in `packages/validation/src/settings/`. The coverage line in the definition of done now names the config files that enforce it. The P2-PL-01 review still runs at phase start. |
| 2026-12-06 | Reviewed at phase start (P2-PL-01). P2-BE-05: the `uploads` settings group goes in `settings.schemas.ts` (one file holds every group); signed URLs use the new `STORAGE_PUBLIC_ENDPOINT`; parts stay under Cloudflare's request size limit. P2-BE-10 records the ZIP library in a decision (none is in tech-stack.md). P2-BE-19 carries the preview token in the URL path (BE-0007 updated). Phaser and HTML5 Canvas builds are made by us (P2-FE-12), so P2-BE-26 waits for the owner only for Unity, Godot and Construct. |
| 2026-12-06 | P2-PL-03 built. P2-BE-13 also adds ClamAV to the worker's readiness check and the image smoke test, and sets clamd's size limits. P2-BE-19 follows the proxy's check contract in `infrastructure/proxy/README.md`. |
| 2026-12-06 | P2-PL-04 built. P2-BE-16 checks its header function against `gameHeaderSamples()` from `@zappyo/test-fixtures`, the same table the proxy's header test uses. |
| 2026-12-06 | P2-BE-01 built: the ten catalogue and game tables with their check constraints. `search_vector` stays with P3-BE-01; `developer_id` and `submission_id` move to P6-BE-01. P2-BE-02 must keep its enums equal to the database enums. |
| 2026-12-06 | P2-BE-02 built: the Phase 2 contracts and job specs, with strict request bodies and an enum parity test against Prisma. New route `POST …/games/{gameId}/enable`. Notes added to P2-BE-03, P2-BE-05, P2-BE-09, P2-BE-12, P2-BE-21 and P2-BE-22. |
| 2026-12-06 | CI caught what the local check missed after P2-BE-01: the storage guard against URL columns needed `Game.externalUrl` on its list of external links, and Turbo had replayed a cached pass because the schema was not an input of that test. Both fixed. |
| 2026-12-06 | P2-BE-03 built: the categories module. New `422` codes `CATEGORY_HAS_CHILDREN`, `CATEGORY_TOO_DEEP` and `CATEGORY_CYCLE`. Notes added to P2-BE-08 (sanitise the category description) and P4-BE-03 (category redirects). |
| 2026-12-06 | P2-BE-04 built: the tags module. Deleting a tag takes it off every game without asking for a target. |
| 2026-12-06 | P2-BE-05 built: the `uploads` settings group, signing with `STORAGE_PUBLIC_ENDPOINT`, and game ZIP upload sessions that end in a `QUEUED` build. New `422 UPLOAD_SIZE_MISMATCH`. Notes added to P2-BE-06 and P2-BE-07 (turn on folder and media sessions), P2-BE-17 (queue stuck `QUEUED` builds again) and P2-BE-18 (version numbers are already given on complete). |
| 2026-12-06 | P2-BE-07 built: the media library, media uploads and the `process-image` and `delete-media-files` jobs; the worker gets storage and sharp. New `422 MEDIA_IN_USE`. The media list is open to `games.edit` and `categories.manage` for the media picker. Video uploads wait for a video design: notes added to P2-BE-07, P2-BE-09 and the admin P2-AD-13. |
| 2026-12-06 | P2-BE-08 built: the rich-text sanitiser on sanitize-html, used by the categories service. Note added to P2-BE-09 (sanitise the five game HTML fields) and to Phase 4 P4-BE-02 (the trusted link hosts). |
| 2026-12-06 | P2-BE-09 built: the games module (table, create, edit, bin, duplicate, media roles, runtime config) with seven `games.*` audit actions. Notes added to P2-BE-21 (recount and lock on publish), P2-BE-22 (a copy's external URL is unchecked), P2-BE-24 (bulk delete and set category reuse the service) and Phase 4 P4-BE-03 (the game slug hook). |
| 2026-12-06 | CI caught a slow unit test after P2-BE-07: the pixel-bomb case encoded a real 100-megapixel PNG and passed 5 s on the CI runner. The test now patches a small PNG's header to claim the size, and `processImage` refuses an image above 40 megapixels from its header with its own message before decoding (the decoder keeps `limitInputPixels`); the image tests get 20 s for AVIF encoding. |
| 2026-12-06 | P2-BE-10 built: the archive check in the worker with yauzl (decision BE-0009) and the build path rules in `@zappyo/validation`, shared with folder uploads. Section 6 of game-pipeline.md now states the details the code settled (ratio from 1 MB, UTF-8 names, store and deflate only, file and folder clashes, empty archives). Notes added to P2-BE-06, P2-BE-11 and P2-BE-17. |
| 2026-12-06 | P2-BE-11 built: `extractArchive` streams each file through a byte and CRC-32 counter into the job's folder, strips a single nested root, skips OS leftovers and stops lying archives at their declared size. Notes added to P2-BE-12 and P2-BE-17. |
| 2026-12-06 | P2-BE-12 built: `checkFiles` (forbidden types from a new `uploads` setting, executables by their first bytes, unknown types, script heuristics with only crypto-miners blocking). Notes added to P2-BE-16 (`hasKnownContentType`) and P2-BE-17 (wiring and saving the scan result); the admin settings screen lists the new field. |
| 2026-12-06 | P2-BE-13 built: the ClamAV client (clean, infected, or not scanned; never "unavailable means clean"), `CLAMAV_HOST` required by the worker, ClamAV in the worker's readiness and the smoke test, clamd limits above the upload limits with `AlertExceedsMax`. Note added to P2-BE-17. |
| 2026-12-06 | P2-BE-14 built: `findEntryPoint` (override, `index.html` in any case, the only root page, else `ENTRY_POINT_NOT_FOUND` with candidates). Section 7 of game-pipeline.md states the details; note added to P2-BE-17. |
| 2026-12-06 | P2-BE-15 built: the engine detection registry (one detector file per engine, strong and supporting signals, one confidence rule, HTML5 fallback) and `findUnsupportedBuild` for raw Unity projects. Section 8 of game-pipeline.md rewritten with the signals and the rule; note added to P2-BE-17. Signatures still to be confirmed with real builds in P2-PL-06. |
| 2026-12-06 | P2-BE-16 built: `gameFileHeaders` (type map, pre-compressed files by name, `.unityweb` compression by first bytes and only when sure, HTML `public, max-age=60`, `isolation: on` metadata) and `hasKnownContentType`, checked against every `gameHeaderSamples()` row. Section 10 of game-pipeline.md and storage.md updated; notes added to P2-BE-17 and P2-BE-23. |
| 2026-12-06 | P2-BE-06 built: folder upload sessions (manifest checked whole before signing, one exact-size `PUT` per file up to 64 MiB, resume by `uploadedFiles`, complete checks every file and size). api-design.md and section 4 of game-pipeline.md updated; notes added to P2-BE-17 (folder builds skip the archive stages), P2-BE-23 (cleanup) and the admin plan (P2-AD-16). |
| 2026-12-06 | P2-BE-17 built: the `process-build` job runs every stage in a per-build work folder (`WORKER_TEMP_DIR`), resumes at the saved stage or where a missing input is made, stores files once, writes the manifest and cleans up by outcome. New build error code `PROCESSING_ERROR`. Sections 5, 9 and 14 of game-pipeline.md, jobs-and-worker.md, deployment.md and `.env.example` updated. Notes added to P2-BE-18 (retry starts at `DOWNLOAD`; re-adding a failed job; cancel; parse the JSON columns), P2-BE-23 (the stuck `QUEUED` sweep, temp folders, kept uploads) and the frontend plan (P2-FE-11, SDK capabilities). |
| 2026-12-06 | P2-BE-18 built: the build routes (list, get, `PATCH`, retry, cancel), the job producer's `replaceFinished` option, three `game_builds.*` audit actions. api-design.md, security.md and jobs-and-worker.md updated; note added to P2-BE-20 (activation sets the game's engine). |
| 2026-12-06 | P2-BE-19 built: `/internal/game-origin-check` and `/internal/preview-check` behind `API_INTERNAL_SECRET`, `POST …/preview-token`, the per-game header builder and the derived-key preview tokens. Three-browser proof through the real proxy (e2e scenario 5, browser side). Notes added to P2-BE-20, P2-BE-21, P2-BE-22 and P2-BE-23 (invalidate `game-origin:{gameKey}`; set `files_deleted_at` when deletion starts). |
| 2026-12-06 | P2-BE-20 built: `POST …/activate` under a game row lock, with `game_builds.activated` audit entries, the game's engine following, the game-origin cache invalidated, and the game's `updatedAt` kept. Note added to P2-BE-23 (lock the game row before deleting a build). |
| 2026-12-06 | P2-BE-21 built: the publication workflow (status table and publish requirements in `games.publish-rules.ts`, publish check, review, publish, schedule, a new `cancel-schedule` route, hide, archive, disable and enable), eight `games.*` audit actions, and the game-origin cache cleared after every change that affects it (also delete, restore and runtime config). The scheduled publish runs in the API, started every minute by the worker through `POST /internal/publish-scheduled` (decision BE-0010); the worker now needs `API_INTERNAL_URL` and `API_INTERNAL_SECRET`. `disable-game-origin` is built without a CDN to purge yet. Notes added to P2-BE-22 (a changed URL clears its check), P2-BE-23 (lock the game row in `remove`) and P2-BE-24 (bulk actions run `changeStatus` per game). |
| 2026-12-06 | P2-BE-22 built: the external URL method. `safe-fetch.ts` (HTTPS, trusted list, public addresses checked in the connection's own lookup, redirects checked again, one deadline, headers only), the embedding check, `PUT …/external-source` (checks at once; a published game keeps a working address, `422 EXTERNAL_URL_INVALID`), settings group `games` (trusted domains), and the daily recheck run by the API and started by the worker through two internal routes (decision BE-0010 extended). Flag-and-notify after repeated failures deferred to P6-BE-15. Notes added to P2-AD-14 and P6-BE-15. |
| 2026-12-06 | P2-BE-23 built: `DELETE …/builds/{buildId}` under the game row lock (never the live build or one in progress; `files_deleted_at` in the transaction; `game_builds.deleted`), retry refusing deleted builds, the retention purge and the stuck-build sweep as internal routes (BE-0010 used again), retention fields in settings group `games`, `games.service.remove` under the row lock, `apply-build-headers` queued on every runtime config save and built from the manifest (no first bytes read; `FINALIZE` re-reads isolation), and the worker jobs `delete-build-files`, `apply-build-headers`, `purge-inactive-builds`, `requeue-stuck-builds`, `cleanup-upload-sessions` and `cleanup-temp-files`. api-design, jobs-and-worker, game-pipeline (sections 6, 11 and 14), storage, database-design, security, folder-structure, testing and BE-0010 updated; notes added to the admin plan (P2-AD-14 settings, P2-AD-20 delete). |
| 2026-12-06 | P2-BE-24 built: `POST /v1/admin/games/bulk` (permission per action checked before any game; each game through the one-game service call in its own transaction; a result per game with code, message and details) with the new `setPrimaryCategory`, and `PUT /v1/admin/games/order` (listed games first, every other game after; one save at a time; `updatedAt` kept; `games.reordered`). The bulk result schema now carries `details`. api-design, security, testing and admin screens updated; notes added to the admin plan (P2-AD-09) and the Phase 3 plan (P3-BE-02, P3-BE-07). |
| 2026-12-06 | P2-BE-25 built: `GET /v1/admin/dashboard` in the new analytics module (games per status, builds in progress and failed, and the five newest builds for admins with `games.view`, for P2-AD-23), leaving out the bin and deleted builds. The contract moved to `analytics/dashboard.schemas.ts`. The admin route guard now sends `Cache-Control: no-store` on every admin answer, as caching.md requires. api-design, caching and folder-structure updated; note added to the admin plan (P2-AD-23). |
| 2026-12-06 | P2-BE-27 added and built at P2-FE-13: `GET /v1/games/{slug}`, the minimal public game resource with the player's `play` object, moved forward from Phase 3 ([BE-0011](../decisions/BE-0011-minimal-public-game-resource-in-phase-2.md)). Notes added to P3-BE-02 (grow this resource) and P3-BE-07 (the website's cached copy). |
| 2026-12-06 | P2-BE-28 added and built for P2-AD-02: `GET /v1/admin/upload-limits` gives uploaders the five upload limits without `settings.manage`. |
| 2026-12-07 | P2-BE-03 changed for P2-AD-06: the admin category resource gains `icon` and `banner` media summaries with their public URLs. |
| 2026-12-07 | P2-BE-03 and P2-BE-09 changed for P2-AD-09: the admin category tree is read with `categories.manage` or `games.view`; game-list rows gain `createdAt`. |
| 2026-12-12 | P2-BE-04 changed for P2-AD-12: the admin tag list is read with `tags.manage` or `games.edit`, for the Basic tab's tag input. |
| 2026-12-12 | P2-BE-09 changed for P2-AD-13: `PUT …/media` sends the loaded `updatedAt` (`409 STALE_UPDATE`), moves it, and answers the whole game. |
| 2026-12-12 | P2-BE-09 and P2-BE-22 changed for P2-AD-14: an engine chosen with `PATCH /games` is also the active build's override; a published or scheduled game keeps its integration method; the game's `activeBuild` gives `detectedGameType`; `PUT …/external-source` sends and answers the game's `updatedAt` (stale-checked before the remote request). |
| 2026-12-12 | P2-BE-29 added and built for P2-AD-22: `POST /v1/admin/games/{gameId}/delete-forever` and the `delete-game-files` job, queued inside the transaction before the row is deleted ([BE-0012](../decisions/BE-0012-delete-forever-queues-the-file-job-first.md)); `delayMs` for the job producer; `storageKeys.gamePrefix`. |
| 2026-12-12 | P2-BE-26 part 1: the example builds' pipeline test checks every stored file's headers; the Phaser and HTML5 Canvas rows of game-pipeline.md section 15 are verified and dated, the other engines are recorded as waiting for the owner's builds. |
| 2026-12-14 | P2-BE-26 part 2: the open-source Three.js, PlayCanvas and Godot samples (decision 0023) pass the pipeline test with their engines and headers; their rows of game-pipeline.md section 15 are filled. Construct and Unity still wait for the owner. |
| 2026-12-14 | Definition of done: the security code's 95% coverage floors now cover ZIP safety (worker), safe fetch and the sanitiser (API); new tests for their untested refusals. `guardedLookup` is exported for its tests. |
| 2026-12-14 | Blocked items: P2-BE-26 waits only for Unity and Construct builds. |
| 2026-12-14 | P2-PL-07 docs review, backend part: api-design, database-design, jobs-and-worker, storage, game-pipeline, the README and decisions BE-0004, BE-0005 and BE-0007 now match the code. Code fix found by the review (storage.md rule 3): the last hand-written storage keys now use `storageKeys` (new `storageKeys.uploadPrefix`, and `mediaVariant` for the media original); `cleanup-upload-sessions` only reads folders named by a real UUID. Tests: `keys.test.ts`, the housekeeping integration test (a stray folder is skipped), the API upload, build and media integration tests. |
| 2026-12-14 | P2-PL-07 review: `POST …/preview-token` now writes `game_builds.preview_issued` to the audit log (the build, its version and the admin; never the token), as AD-0006 requires; api-design and game-pipeline updated. Status `Blocked`: P2-BE-26 waits for the Unity WebGL and Construct builds. |
| 2026-12-15 | P2-BE-26 part 3: the open-source Unity 6 Brotli sample (decision 0023, amended) passes the pipeline test (engine, evidence, Brotli files stored with `Content-Encoding: br` and `no-transform`, memory hint); the Unity Brotli row of game-pipeline.md section 15 is filled. Status and blocked items now name only Construct and the other Unity modes. |
| 2026-12-15 | P2-BE-26 part 3 passed in CI (CI run 49459434323, commit cf021d3, 2026-12-15). |
| 2026-12-15 | P2-BE-26 part 4: the re-packed Gzip and uncompressed Unity variants pass the pipeline test (78 of 78); their rows of game-pipeline.md section 15 are filled. Status and blocked items name only the Unity decompression fallback and Construct. |
| 2026-12-19 | P2-BE-26 ticked after the owner's answer ([decision 0038](../../decisions/0038-owner-launch-answers.md) point 14: launch with the tested open-source samples): every row of game-pipeline.md section 15 is dated, Construct and Unity's decompression fallback as "Not verified — no build". Evidence: CI run 50470290464 (commit 2d75caa), all 12 jobs green, `process-build.integration.test.ts` 108 of 108. Definition of done checked; blocked items cleared; status `Done`, with that exception. |
