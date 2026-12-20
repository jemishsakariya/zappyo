# Phase 2 — Universal Game Management · Platform overview

| | |
|---|---|
| **Status** | Done, with exceptions accepted by the owner (2026-12-19, [decision 0038](../decisions/0038-owner-launch-answers.md) point 14): Construct and Unity's decompression fallback are not verified, because no build exists; every other engine is verified with a real build (our own games and open-source samples) |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phase 1 done |
| **Last updated** | 2026-12-19 |

## Goal

At the end of Phase 2 an admin can create a game, upload a real build as a ZIP or folder (or set an external
URL), watch it be scanned and processed, preview it privately, publish it, upload a new version, roll back
and unpublish — all from the admin panel, with the game served from its own isolated host. This is the most
important phase: it delivers the core promise of the platform.

## Read first

- [../project-understanding.md](../project-understanding.md) — sections 5.1 and 5.2
- [../architecture.md](../architecture.md) — sections 5.3 and 6
- [../security.md](../security.md) — sections 4.1 and 4.2
- [../backend/game-pipeline.md](../backend/game-pipeline.md), [../backend/storage.md](../backend/storage.md)
- [../frontend/game-player.md](../frontend/game-player.md)
- [../adminpanel/game-management-flow.md](../adminpanel/game-management-flow.md)
- [../deployment.md](../deployment.md) — section 4, the game header table

## Area plans for this phase

| Area | Plan | Builds |
|---|---|---|
| Backend | [backend/plans/phase-2-game-management.md](../backend/plans/phase-2-game-management.md) | Games, builds, upload sessions, the processing pipeline, scanning, engine detection, categories, tags, media, preview tokens, publish and rollback |
| Frontend | [frontend/plans/phase-2-game-management.md](../frontend/plans/phase-2-game-management.md) | Game adapters, the game player core, SDK message protocol v1, a minimal game page that proves real builds run |
| Admin panel | [adminpanel/plans/phase-2-game-management.md](../adminpanel/plans/phase-2-game-management.md) | Games list and editor, upload with progress, processing status, preview, build history, activate and rollback, categories, tags, media library |

## In scope / Out of scope

- **In:** game hosting on isolated hosts in local development, ClamAV, test fixtures, the header test for
  Unity files, end-to-end scenarios 2–7, 9–11, 13–15, 21 and 22, and everything in the area plans above.
- **Out:** the public homepage, listings and full game page (Phase 3); SEO fields beyond storing them
  (Phase 4); ads (Phase 5); developer submissions (Phase 6).

## Order of work

```text
1. Platform: PL-01 → PL-03    (phase review, fixtures, ClamAV, local game hosts)
2. Backend: categories, tags, media → games → upload sessions → pipeline → preview → publish/rollback
   Frontend: adapters and player core, in parallel with the backend pipeline
3. Admin panel: categories/tags/media → games list and editor → upload → status → preview → builds
4. Platform: PL-04 → PL-07    (header test, e2e scenarios, engine verification, phase review)
```

## Steps

- [x] **P2-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 2 plans against the code Phase 1 produced. Correct file paths, names and
    assumptions. Confirm the `Proposed` decisions this phase depends on. Rich text is cleaned with
    sanitize-html ([decision 0015](../decisions/0015-sanitize-html-for-rich-text.md)); game descriptions need
    it in this phase.
  - **Where:** `kyp/plans/`, the three area `plans/` folders.
  - **Depends on:** Phase 1.
  - **Done when:** each plan's change log has a "reviewed at phase start" line.
  - **Tests:** none (documentation step).
  - **Built (2026-12-06):** the four plans were read against the code. All decisions this phase uses are
    `Accepted`. Corrected: the settings group path, the game URL scheme and port, the existing lint rule,
    the fixtures we make ourselves (so only Unity, Godot and Construct wait for the owner). Added what was
    missing: storage CORS and a storage address browsers can reach for uploads (P2-PL-03, P2-BE-05,
    P8-PL-04), media on the local proxy (P2-PL-03), a decision for the ZIP library (P2-BE-10). Changed:
    the preview token travels in the URL path instead of a cookie, because the preview host is a different
    site from the admin panel locally and, after the Public Suffix List entry, in production
    ([BE-0007](../backend/decisions/BE-0007-proxy-served-game-files-and-preview-token.md) updated).

- [x] **P2-PL-02 — Test fixtures: real builds and bad archives**
  - **Do:** Collect the fixtures listed in [../testing.md](../testing.md#5-test-fixtures): a real Unity
    WebGL build (compressed and uncompressed), a Phaser game, a plain HTML5 Canvas game, a game using the
    Zappyo SDK, and the bad archives (traversal paths, ZIP bomb, symlink, no entry point, nested root,
    corrupt, EICAR). Add a script that builds or downloads the large ones, and a licence note for each.
    The bad archives and a minimal HTML5 build are made by a script in this step, so the pipeline steps
    can test against them. The EICAR file is written by that script at test time, never committed (virus
    scanners on developer machines would quarantine it). The real Phaser and HTML5 Canvas games are the
    SDK examples of P2-FE-12, made by us; they join the fixtures when that step is built. Unity WebGL,
    Godot and Construct builds wait for the owner (Blocked items).
  - **Where:** `tests/fixtures/`, `scripts/`.
  - **Depends on:** P2-PL-01.
  - **Done when:** every fixture is available to tests locally and in CI.
  - **Tests:** a fixture self-check test confirms each archive has the property it is meant to have (for
    example, the traversal fixture really contains a `../` entry).
  - **Built (2026-12-06):** `tests/fixtures` is the workspace package `@zappyo/test-fixtures`. Its
    catalogue (`src/catalogue.ts`) lists each fixture with what the pipeline must make of it (status,
    error code and stage); `fixturePath(name)` writes the fixture into the git-ignored
    `tests/fixtures/generated/` the first time a process asks for it (a temporary file, then a rename, so
    parallel test workers never see half a file), and `pnpm fixtures` writes them all for a person to
    open. The archives are written by a small ZIP writer of our own (`src/zip-writer.ts`), because ZIP
    tools refuse to make a `../` entry, a lying size or a symlink entry; the output is the same bytes on
    every machine. 23 fixtures: the minimal game as a ZIP, nested in a folder, without `index.html`, with
    operating-system leftovers and as a folder tree, and every malicious and broken archive of
    [../backend/testing.md](../backend/testing.md#3-fixtures) section 3, plus a drive-letter path and a
    case-only duplicate. EICAR is joined from parts in the source and exists only in `generated/`; its
    SHA-256 is checked. 25 self-check tests (`src/fixtures.test.ts`) run in `pnpm check` locally and in
    CI; Python's `zipfile` and `unzip` were also run once over the generated archives and agreed (good
    ones read cleanly, the symlink shows as `lrwxrwxrwx`, the encrypted, lying, truncated and non-ZIP
    files are refused). Not here yet: the Phaser, HTML5 Canvas and SDK games come with P2-FE-12, and
    real Unity, Godot and Construct builds wait for the owner (Blocked items), so the "script that
    downloads the large ones" and the licence notes come with them.
  - **Built, open-source samples (2026-12-14):** with the owner's approval
    ([decision 0023](../decisions/0023-open-source-engine-samples-as-test-builds.md)) the fixtures add
    `sample-threejs-cubes.zip` and `sample-playcanvas-orbs.zip` (our small games in
    `tests/fixtures/samples/`, with the engines copied in from npm) and the Godot sample: the official
    "Pong" demo (MIT), exported by the Godot 4.8 editor, which `src/godot-sample.ts` downloads from the
    Godot release on GitHub, checks against pinned hashes and keeps in the git-ignored `generated/godot/`
    (`pnpm godot-sample` builds it by hand). The licence notes are in `tests/fixtures/samples/README.md`.
    Construct has no open-source export; Construct and Unity builds still wait for the owner. Tests: the
    fixture self-checks for the samples (their files, the Three.js banner, the scripts loaded from the
    build itself).
  - **Built, Unity WebGL sample (2026-12-15, at the owner's request):** `src/unity-sample.ts`
    (`unitySamplePath()`, `pnpm unity-sample`) downloads the published Unity 6 WebGL 2 build of
    `JohannesDeml/UnityWebGL-LoadingTest` (MIT; Brotli, no decompression fallback) from its author's site,
    checks each of its 8 files against a pinned SHA-256 and zips it into the git-ignored `generated/unity/`
    ([decision 0023](../decisions/0023-open-source-engine-samples-as-test-builds.md), amended). The lock
    that lets parallel test workers build a sample once moved from `godot-sample.ts` to `src/build-once.ts`,
    shared by both. Gzip, uncompressed and decompression-fallback Unity builds and Construct still wait for
    the owner. Tests: the fixture checks pass (34); a first download took 7.6 seconds, a second call reuses
    the ZIP.
  - **Built, re-packed Unity variants (2026-12-15, at the owner's request):** `unitySamplePath('gzip')` and
    `unitySamplePath('uncompressed')` re-pack the Brotli sample: its three `.br` files decompressed and
    checked against pinned hashes, written as `.gz` or with no suffix, and `index.html` changed to load them
    (decision 0023, point 5). Not Unity exports. The decompression-fallback mode cannot be re-packed and
    waits for the owner with Construct. Tests: the worker's pipeline test and the e2e preview and game page
    run all three modes (backend P2-BE-26 part 4, frontend P2-FE-15 part 5).

- [x] **P2-PL-03 — ClamAV and local game hosts**
  - **Do:** Add ClamAV to Docker Compose. Add the reverse proxy to Docker Compose and configure it so that
    `{gameKey}.games.localhost:8080` serves `games/{gameKey}/builds/{buildId}/…` from the games bucket, and
    `preview-{gameKey}.games.localhost:8080` does the same only after the API confirms the preview token,
    which travels in the URL path (`/{token}/{buildId}/…`, see P2-BE-19). The same proxy serves the media
    bucket on `localhost:8080/media/…` (`STORAGE_MEDIA_PUBLIC_BASE_URL`). Apply the MIME type,
    `Content-Encoding`, cache and security headers from
    [../deployment.md](../deployment.md) and [../security.md](../security.md). Give the quarantine bucket a
    CORS rule for `ADMIN_ORIGIN` and `WEB_ORIGIN` (`PUT`, with `ETag` exposed, so the browser can finish a
    multipart upload) in `pnpm storage:bootstrap`. Make `pnpm run setup`
    (`scripts/src/setup/`) wait for ClamAV too, and add it to the worker's `/health/ready` and to
    `pnpm docker:smoke` once the worker uses it, so CI (which starts services through the same Compose file
    and setup) covers it.
  - **Where:** `docker-compose.yml`, `infrastructure/proxy/`, `scripts/`.
  - **Depends on:** P2-PL-01; backend storage package from Phase 1.
  - **Done when:** a file placed by hand in the games bucket is served on its game host with the right
    headers, a media file is served on the assets path, and a preview host answers `403` without a valid
    token.
  - **Tests:** integration tests for host-to-key mapping, a missing file (`404`), a preview request with no
    token, an expired token and a valid token.
  - **Built (2026-12-06):** Compose has `clamav` (`clamav/clamav:1.5` on port 3310, its bundled signature
    database, no updates) and `proxy` (`nginx:1.30-alpine` on 8080, `infrastructure/proxy/`). The proxy
    reads files through Garage's web endpoint, which only the games and media buckets may use and which
    is not published ([decision 0021](../decisions/0021-proxy-reads-files-through-the-garage-web-endpoint.md));
    it builds every key from the host and path, refuses dot segments and encoded slashes, passes the
    stored headers through, adds nosniff and noindex, and asks the API (`auth_request`) before every game
    page and every preview request. The contract of those two checks, request headers in and per-game
    headers out, is in `infrastructure/proxy/README.md` for P2-BE-19; new variable `API_INTERNAL_SECRET`.
    `pnpm storage:bootstrap` turns on website access for games and media and writes the quarantine CORS
    rule (through new `setBucketCors`/`getBucketCors` in `packages/storage`), and `pnpm run setup` waits for
    ClamAV (new `CLAMAV_HOST`, `CLAMAV_PORT`). Tests: 17 proxy integration tests
    (`infrastructure/proxy/test/`) start a second proxy container against a stub of the checks and cover
    host-to-key mapping, stored and security headers, pre-compressed files, ranges, missing files (`404`),
    path tricks, the page gate (allowed, refused, failing, cached, isolation), previews (no token, token in
    the wrong place, expired, another build, valid) and media; removing the preview gate makes them fail.
    The storage integration test proves a browser preflight obeys the CORS rule; the services test proves
    ClamAV answers `PING`, finds EICAR and passes a clean file, and that quarantine has no website access.
    **Plan change:** the worker's `/health/ready` and `pnpm docker:smoke` get ClamAV with P2-BE-13, when
    the worker first uses it; scan size limits (`StreamMaxLength` and the like) are set there too.

- [x] **P2-PL-04 — Automated header test for game files**
  - **Do:** Write a test that uploads small sample files of every type in the game header table (`.wasm`,
    `.wasm.br`, `.wasm.gz`, `.js.br`, `.data.gz`, `.unityweb`, and so on) and asserts the served
    `Content-Type`, `Content-Encoding`, cache headers and that nothing is compressed twice.
  - **Where:** `tests/e2e/` or an integration test beside the proxy config.
  - **Depends on:** P2-PL-03.
  - **Done when:** the test passes locally and in CI, and is written so it can later run against staging
    and production.
  - **Tests:** this step is the test.
  - **Built (2026-12-06):** the expected headers are data, `gameHeaderSamples()` in `@zappyo/test-fixtures`:
    22 small files (`.js`, `.mjs`, `.json`, `.css`, `.png`, `.svg`, `.wasm`, `.data`, `.unityweb`, `.pck`,
    `.bundle`, an unknown extension, and real Brotli and gzip versions of `.wasm`, `.framework.js`,
    `.data`, `.symbols.json`, `.wasm.unityweb`, `.data.unityweb`), each with its `Content-Type`,
    `Content-Encoding` and `Cache-Control`. The fixture `game-header-samples.zip` holds them all plus the
    minimal game. `infrastructure/proxy/test/game-headers.integration.test.ts` puts them in Garage and
    fetches each through the `proxy` service on 8080, checking the three headers and nosniff, and that the
    body arrives byte for byte as stored whether the browser accepts `gzip, deflate, br` or `identity`
    (nothing compressed twice or decompressed). With `GAME_HEADERS_TEST_BASE_URL` set to a published copy
    of `game-header-samples.zip` it runs against staging or production instead, uploading nothing (P8-PL-04).
    44 tests pass locally; turning on Nginx compression makes 20 of them fail. Two new fixture self-checks
    prove the samples are real Brotli and gzip and sit in the ZIP without a repeated path. Also fixed: deployment.md
    listed `application/javascript` for `*.js.br`; the pipeline doc's `text/javascript` is the rule.

- [x] **P2-PL-05 — End-to-end scenarios for game management**
  - **Do:** Write Playwright scenarios 2–7, 9–11, 13–15, 21 and 22 from
    [../testing.md](../testing.md#4-the-required-end-to-end-scenarios): create a category; upload a real
    Unity ZIP; processing succeeds; preview; add metadata; publish; upload a new version; roll back;
    unpublish; integrate Phaser, HTML5 Canvas and an external iframe game; draft assets are not reachable
    without permission; a malicious archive is rejected.
  - **Where:** `tests/e2e/`.
  - **Depends on:** all backend, frontend and admin steps of this phase.
  - **Done when:** all listed scenarios pass in CI on desktop browsers; player-related scenarios also pass
    on mobile viewports.
  - **Tests:** the scenarios themselves.
  - **Status (2026-12-12):** built in the admin plan's P2-AD-24 and the frontend's P2-FE-15, on the harness
    in `tests/e2e/`. Scenarios 2, 4, 5, 6, 7, 9, 10, 11, 13, 14, 21 and 22 pass on the desktop and phone
    projects, and the real Canvas and Phaser builds play on the website's game page. Scenario 3 (a real
    Unity ZIP) and 15 (an external game) wait for the owner's Unity build and an external address.
  - **Status (2026-12-14):** scenario 15 passes in CI on the five projects with a MarketJS demo game
    (decision 0022; it checks that the game's page loads in our frame). Only scenario 3, a real Unity ZIP,
    waits for the owner's build.
  - **Status (2026-12-15):** scenario 3 is built with the open-source Unity sample (decision 0023): the admin
    uploads the real Unity ZIP, the worker processes it (ClamAV included) and finds Unity WebGL, it is made
    live and played in the private preview until Unity has started
    (`tests/e2e/real-builds/engine-samples-preview.spec.ts`), and it is published and played on the website
    (`real-builds/game-page.spec.ts`). Passes in the sandbox on Desktop Chromium and WebKit and Phone
    Chromium and WebKit (skipped in headless Firefox, which has no WebGL); the step is ticked once CI passes.
  - **Done (2026-12-15):** CI passed it (CI run 49459434323, commit cf021d3, 2026-12-15): the scenarios job, scenarios and real builds on the five
    projects, 182 passed and 8 skipped (Firefox's WebGL tests); the Unity tests passed on Desktop Chromium
    and WebKit and Phone Chromium and WebKit. Every listed scenario now passes in CI on the desktop
    projects, and the player ones on the phone projects too.

- [x] **P2-PL-06 — Engine verification record**
  - **Do:** For each engine in the spec, run a real representative build through upload, processing,
    preview and play. Record the result in a table in
    [../backend/game-pipeline.md](../backend/game-pipeline.md): engine, build used, date, result, notes.
  - **Where:** `kyp/backend/game-pipeline.md`.
  - **Depends on:** P2-PL-05.
  - **Done when:** every engine is marked `Verified`, or `Blocked — no build available`. No engine is
    marked verified without a real run.
  - **Tests:** the recorded real runs.
  - **Plan change (P2-BE-15):** the engine detectors were tested only against made-up file trees. With
    each real build, also check that the detected engine and its evidence are right, and correct the
    signals in `apps/worker/src/game-processing/engine-detection/detectors/` and section 8 of
    game-pipeline.md where they are not.
  - **Status (2026-12-12):** the record is section 15 of
    [../backend/game-pipeline.md](../backend/game-pipeline.md). HTML5 Canvas and Phaser are `Verified` with
    our example builds (detected engines right). Unity WebGL, Godot, Construct, PlayCanvas, Three.js and the
    external game are `Blocked — no build available` until the owner sends them; the step stays open while
    those are expected.
  - **Status (2026-12-14):** Godot, PlayCanvas and Three.js are `Verified` with open-source samples
    (decision 0023), detected right, previewed and played in the browser projects that have WebGL. The
    external iframe row records the CI run of scenario 15 (the game's page loads in our frame). Unity WebGL
    and Construct stay `Blocked — no build available`.
  - **Status (2026-12-15):** the Unity WebGL, Brotli row is filled with the open-source Unity 6 sample
    (decision 0023): detected right (its loader, the `createUnityInstance` start-up, its framework file),
    its Brotli files stored with their encoding, previewed and played. The Unity Gzip, uncompressed and
    decompression-fallback rows and Construct stay `Blocked — no build available`: no open-source build
    exists in those modes.
  - **Status (2026-12-15, later):** at the owner's request the Gzip and uncompressed rows are filled with
    variants re-packed from the Unity sample (marked "re-packed", not Unity exports). Only the Unity
    decompression-fallback row and Construct stay `Blocked — no build available`.
  - **Done (2026-12-19):** the owner chose to launch with the tested open-source samples; Construct and
    Unity's decompression fallback stay "not verified" and the owner sends builds later if needed
    ([decision 0038](../decisions/0038-owner-launch-answers.md) point 14). So no build is expected any more,
    and the record is complete: section 15 of [../backend/game-pipeline.md](../backend/game-pipeline.md)
    has every engine either verified with a real run (HTML5 Canvas and Phaser with our own games; Godot,
    PlayCanvas and Three.js with open-source samples; Unity WebGL with Brotli with an open-source Unity 6
    build, and with Gzip and no compression re-packed from it; the external game's page loading in CI) or
    marked "Not verified — no build" with the owner's answer (Construct, Unity's decompression fallback):
    the "Blocked — no build available" this step allows, worded "Not verified" now that no build is
    awaited. Neither of those two is called verified anywhere.
  - **Tests (passed, 2026-12-19):** the recorded runs pass again in CI run 50470290464 (commit 2d75caa,
    2026-12-19, all 12 jobs green): in "Browser tests (scenarios, all browsers)" all of
    `tests/e2e/real-builds/` passed on the five projects, 88 passed and 12 skipped (the WebGL samples in
    headless Firefox, which has no WebGL; there the tests check the player's message), scenario 3 (the Unity
    uploads in `engine-samples-preview.spec.ts`) among them, and scenario 15 passed on all five; the worker's
    `process-build.integration.test.ts` passed (108 of 108) in "Integration tests".

- [x] **P2-PL-07 — Phase review and kyp update**
  - **Do:** Update the roadmap, the "Current state" line, and any doc the phase changed. Review the Phase 3
    plans against what was built.
  - **Where:** `kyp/`.
  - **Depends on:** all other Phase 2 steps.
  - **Done when:** `kyp` matches the code.
  - **Tests:** none (documentation step).
  - **Built, part 1 (2026-12-14):** the Phase 3 plans were reviewed against Phase 2 as built (a "Plan change
    (P2-PL-07 review)" note on each step it touches). Every frontend, backend and admin doc and decision
    record of the phase was checked against the code, and the mismatches fixed (each area plan's change log
    lists them). The review found two places where the code, not the doc, was wrong, and fixed them with
    tests: storage keys typed by hand (storage.md rule 3; now `storageKeys.uploadPrefix` and
    `storageKeys.mediaVariant`), and preview tokens missing from the audit log (AD-0006; now
    `game_builds.preview_issued`). The roadmap and the "Current state" line are updated. **Stays open** until
    the Unity WebGL and Construct builds are verified (P2-PL-05 scenario 3, P2-PL-06, P2-BE-26, P2-FE-15,
    P2-AD-24); then the last status lines are updated and this step is ticked.
  - **Done, part 2 (2026-12-19):** the owner's answer ([decision 0038](../decisions/0038-owner-launch-answers.md)
    point 14: launch with the open-source samples) ends the wait, so the phase is closed. P2-PL-06, P2-BE-26
    and P2-FE-15 are ticked with the two engine cases recorded as not verified; the four plans' status,
    definition of done and blocked items, the roadmap ([README.md](./README.md)), the "Current state" line
    ([../README.md](../README.md)), the area READMEs and plan indexes, the engine tables
    ([../backend/game-pipeline.md](../backend/game-pipeline.md) section 15 and its status table,
    [../frontend/game-player.md](../frontend/game-player.md) section 14) and the testing docs
    ([../testing.md](../testing.md), [../backend/testing.md](../backend/testing.md),
    [../frontend/testing.md](../frontend/testing.md), [../adminpanel/testing.md](../adminpanel/testing.md))
    now say so, and [decision 0023](../decisions/0023-open-source-engine-samples-as-test-builds.md) has a
    dated note. The Phase 3 plans were reviewed in
    part 1 (Phase 3 is done since 2026-12-16). Not done: the manual checks in the testing summary (a Unity
    build of hundreds of MB on a slow connection, a real phone): no such build exists, and checks on real
    devices wait until after launch (decision 0038 points 14 and 15); every automated test passes.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Archive validation, extraction safety, engine detection, publish rules, adapter selection, message validation (in the area plans) | Vitest |
| Integration | Upload → process → store → serve; preview token check; activate and rollback; proxy host mapping | Vitest + real services |
| End-to-end | Scenarios 2–7, 9–11, 13–15, 21, 22 | Playwright |
| Manual checks | A large real Unity build (hundreds of MB) uploads, resumes after an interrupted connection, and plays | — |

## Exit criteria — Phase 2 is done when

- [x] All steps in this plan and the three area plans are ticked. (2026-12-19: P2-PL-06, P2-PL-07, P2-BE-26 and P2-FE-15 last, after the owner's answer in [decision 0038](../decisions/0038-owner-launch-answers.md) point 14; Construct and Unity's decompression fallback are not verified, as that answer accepts.)
- [x] An admin can take a real Unity WebGL ZIP from upload to published and playing, without touching code. (2026-12-15, with the open-source Unity 6 Brotli build: `real-builds/game-page.spec.ts` uploads it on the Builds tab, the worker processes it, it is made live, every publish requirement is filled after processing so the worker's Unity settings are kept, Publish is pressed on the Publication tab, and it plays on the game page until Unity has started. Passes on Desktop Chromium and WebKit and Phone Chromium and WebKit; skipped in Firefox, which has no WebGL here. Passed in CI too: CI run 49490592686, commit 6db8063. The owner's Unity builds will be checked the same way when they come.)
- [x] Uploading a new version does not interrupt the live one; rollback is instant. (Scenarios 9 and 10, 2026-12-12.)
- [x] A traversal archive, a ZIP bomb, a symlink archive and the EICAR file are all rejected, with a clear message. (Scenario 22 on the five browser projects, 2026-12-12.)
- [x] Draft and preview builds cannot be opened without a valid token. (Scenario 21, 2026-12-12.)
- [x] The header test passes for every Unity file type. (P2-PL-04 with the header samples, 2026-12-06; checked again with a real Unity 6 Brotli build in P2-BE-26, 2026-12-15, and with the owner's Unity builds when they come.)
- [x] The engine verification table is filled in honestly. (game-pipeline.md section 15: Canvas and Phaser verified 2026-12-12; Godot, PlayCanvas and Three.js with open-source samples and the external game's page loading, 2026-12-14; Unity WebGL with Brotli files with an open-source Unity 6 build, 2026-12-15; Unity's other modes and Construct blocked on the owner's builds. 2026-12-19: Gzip and uncompressed Unity are verified with variants re-packed from that build; Construct and the decompression fallback are "Not verified — no build", the owner's choice, decision 0038 point 14.)

## Docs to update when this plan is finished

- [../backend/game-pipeline.md](../backend/game-pipeline.md) (verification table),
  [../backend/api-design.md](../backend/api-design.md), [../backend/database-design.md](../backend/database-design.md),
  [../frontend/game-player.md](../frontend/game-player.md), [../getting-started.md](../getting-started.md)
  (new services and ports), [../README.md](../README.md), [README.md](./README.md).

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| — | Nothing. Until 2026-12-19, P2-PL-02 and P2-PL-06 waited for a Construct build and a Unity WebGL build with the decompression fallback; the owner chose to launch with the open-source samples ([decision 0038](../decisions/0038-owner-launch-answers.md) point 14), so those two stay not verified. If the owner sends either build later, it is tested the same way and its row in [../backend/game-pipeline.md](../backend/game-pipeline.md) section 15 is filled (P8-FE-06). | — |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: sanitize-html chosen (0015); candidate external game sites listed in the pipeline doc, not yet verified. |
| 2026-12-05 | Recorded the owner's answers of 2026-12-05: embedding permission is confirmed for all external sites, so scenario 15 is no longer blocked; games are served under `play.zappyo.games` (decision 0016). |
| 2026-12-05 | Reviewed against Phase 1 as built (P1-PL-11). Scenarios go in `tests/e2e/scenarios/NN-<name>.spec.ts`, using `tests/e2e/fixtures/` (the admin panel's test-admin helpers through `@admin-tests/*`); `tests/e2e/playwright.config.ts` starts the API and the admin panel, so P2-PL-05 adds the website (and the local proxy) to it for the player scenarios. CI already runs every end-to-end project on every pull request, the coverage floors, the image smoke test and the secret scan; jobs get their services from `docker compose up` and `pnpm run setup`. P2-PL-03 now also extends setup, the worker readiness check and the smoke test for ClamAV. The P2-PL-01 review still runs at phase start. |
| 2026-12-06 | **Reviewed at phase start (P2-PL-01).** Every decision this phase uses is `Accepted` (0014, 0015, 0016, BE-0004, BE-0005, BE-0007, AD-0005, AD-0006, FE-0004). Changes: previews carry their token in the URL path instead of a cookie (BE-0007 updated: locally, and in production once the Public Suffix List entry lands, the preview host is a different site from the admin panel, so a cookie inside the admin's iframe would be blocked); P2-PL-03 also serves media and sets the quarantine bucket's CORS; P2-PL-02 makes the bad archives and a minimal build itself, writes EICAR at test time, and takes the Phaser and HTML5 games from P2-FE-12, so only Unity, Godot and Construct wait for the owner. Browser uploads need a storage address browsers can reach (`STORAGE_PUBLIC_ENDPOINT`, P2-BE-05) and an upload host in production (P8-PL-04). |
| 2026-12-06 | P2-PL-02 built: generated fixtures in the `@zappyo/test-fixtures` package with self-check tests. Added fixtures beyond the list: `evil-drive-letter.zip`, `evil-duplicate-paths-case.zip`, `html5-with-os-leftovers.zip`, `folder-upload`. Settled codes the list left open: `evil-lying-sizes.zip` → `ZIP_BOMB_SUSPECTED` at `EXTRACT`, `evil-nested-zip-only.zip` → `UNSAFE_FILE_TYPE` at `ARCHIVE_CHECK`. |
| 2026-12-06 | P2-PL-03 built: ClamAV and the local proxy in Compose, website access and quarantine CORS in the storage bootstrap, setup waits for ClamAV. New decision 0021 (the proxy reads files through Garage's web endpoint). The worker's readiness check and the image smoke test get ClamAV with P2-BE-13. |
| 2026-12-06 | P2-PL-04 built: the game header table is data in `@zappyo/test-fixtures` (`gameHeaderSamples()`), checked through the proxy by `infrastructure/proxy/test/game-headers.integration.test.ts`, which can also run against staging and production. P2-BE-16 tests its header function against the same table. |
| 2026-12-06 | Note added to P2-PL-06 by P2-BE-15: check each real build's detected engine and correct the detector signals where they are wrong. |
| 2026-12-12 | Status notes on P2-PL-05 and P2-PL-06: the scenarios and the real-build record are done for everything that needs nothing from the owner; Unity, the other engines and the external game wait for the owner's builds and address. |
| 2026-12-12 | Exit criteria ticked where proven: new version and rollback (scenarios 9, 10), the four malicious archives including the symlink (scenario 22), draft and preview protection (scenario 21), the header test (P2-PL-04), an honest engine table. The real Unity build and the ticked steps wait for the owner. |
| 2026-12-14 | Owner's answers: open-source sample builds may stand in for the engines the owner has no build for (only Unity still waits), and the external game test runs in CI (decision 0022; scenario 15 built, admin P2-AD-24 part C). |
| 2026-12-14 | P2-PL-02 and P2-PL-06: open-source Three.js, PlayCanvas and Godot samples added and verified (decision 0023); Construct has no open-source export and waits for the owner with Unity. |
| 2026-12-14 | Status notes: P2-PL-05 has only scenario 3 (Unity) left; the blocked items and the engine-table exit criterion name what is verified now and what waits (Unity, Construct). |
| 2026-12-14 | P2-PL-07 part 1: the Phase 2 docs and decision records were checked against the code in every area and fixed; two code fixes came out of it (storage keys through `storageKeys`, preview tokens audit-logged). Phase 2 status is now `Blocked`: every open step waits for the Unity WebGL and Construct builds. |
| 2026-12-15 | Owner's request: an open-source Unity sample for the Unity tests. P2-PL-02 adds the Unity 6 Brotli build of `UnityWebGL-LoadingTest` (MIT, downloaded with pinned hashes; decision 0023 amended); P2-PL-05 scenario 3 is built with it; P2-PL-06's Unity Brotli row is filled. Blocked items and the status now name only Construct and the other Unity modes. |
| 2026-12-15 | P2-PL-05 ticked: scenario 3 (a real Unity ZIP, the open-source Unity 6 build) passed in CI (CI run 49459434323, commit cf021d3, 2026-12-15). Exit criteria notes updated: the Unity header and engine-table lines name the Unity sample; the "real Unity ZIP from upload to published" line says what is proven and what is not. |
| 2026-12-15 | Owner's request: re-packed Gzip and uncompressed Unity variants (decision 0023, point 5). P2-PL-02 and P2-PL-06 record them; status and blocked items now name only the Unity decompression fallback and Construct. |
| 2026-12-15 | Exit criterion "a real Unity WebGL ZIP from upload to published and playing" ticked: the Unity Brotli game-page test now publishes with the panel's Publish button (`publishRealBuild(…, { publishWith: 'panel' })`, frontend P2-FE-15 part 6). |
| 2026-12-15 | P2-PL-02: the Unity sample's download now has time limits and retries (`tests/fixtures/src/unity-sample.ts`), after CI run 49488108065 could not reach deml.io for two minutes and failed the worker's three Unity tests. |
| 2026-12-15 | CI run 49490592686 (commit 6db8063) passed every job, with the panel-published Unity test and the worker's Unity tests. |
| 2026-12-15 | P2-PL-02: a Unity sample file whose SHA-256 does not match is downloaded again, up to three times, before the test fails (`tests/fixtures/src/unity-sample.ts`). CI run 49542422787 got other content with status 200 for `index.html` once, while the site served the pinned file to everyone else. |
| 2026-12-19 | Phase 2 closed after the owner's answer of 2026-12-19 ([decision 0038](../decisions/0038-owner-launch-answers.md) point 14: launch with the tested open-source samples). P2-PL-06 and P2-PL-07 ticked, with the area plans' P2-BE-26 and P2-FE-15; evidence: CI run 50470290464 (commit 2d75caa), all 12 jobs green. Construct and Unity's decompression fallback are recorded as not verified (no build); the manual checks with a very large Unity build and real devices are not done. Status `Done`, with those exceptions; the blocked items are cleared. |
