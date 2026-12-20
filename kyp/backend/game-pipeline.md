# Game Pipeline

How a game goes from an admin's computer to a player's browser: upload → quarantine → scan → validate and
extract → detect → store → preview → publish → roll back. This is the most important part of the backend.

> **Status (checked at the final docs pass, P8-BE-14, 2026-12-17):** built in Phase 2, hardened in Phase 8
> (P8-BE-02's hostile fixtures, run locally; the run on staging is **blocked**). Engine support, in short
> (details in section 15):
>
> | Engine or case | Detection and headers | Verified with a real build |
> |---|---|---|
> | HTML5 Canvas, Phaser | Implemented, unit and pipeline tests | **Yes** (our own builds, 2026-12-12) |
> | Godot, PlayCanvas, Three.js | Implemented, tested | **Yes** (open-source samples, 2026-12-14) |
> | Unity WebGL with Brotli, Gzip or no compression | Implemented, tested | **Yes** (an open-source Unity 6 build and variants re-packed from it, 2026-12-15) |
> | Unity WebGL with the decompression fallback (`.unityweb`) | Implemented and unit-tested (`unity.ts`, `content-headers/`) | **Not verified**: no build; the owner chose to launch with the open-source samples (2026-12-19, [decision 0038](../decisions/0038-owner-launch-answers.md) point 14) |
> | Construct | Implemented and unit-tested (`detectors/construct.ts`) | **Not verified**: no build; the owner chose to launch with the open-source samples (2026-12-19, decision 0038 point 14) |
> | External iframe URL | Implemented, tested | **Yes** in CI (a MarketJS game, 2026-12-14) |
>
> Nothing about the two not-verified cases is verified until a real build runs; if the owner sends one later,
> it is tested the same way as the others and its row in section 15 is filled.

Related docs: [storage.md](./storage.md), [jobs-and-worker.md](./jobs-and-worker.md),
[security.md](./security.md), [../frontend/game-player.md](../frontend/game-player.md) (how the browser loads
the game).

## 1. Ground rules

1. **Every upload is untrusted executable content**, even after a clean malware scan.
2. **We never run uploaded code on our servers.** We only store files and serve them to browsers on an
   isolated domain ([decision 0016](../decisions/0016-game-hosts-under-play-zappyo-games.md)).
3. **File bytes never pass through the API.** Browsers upload straight to storage with signed URLs. The
   worker moves files between buckets.
4. **Builds are immutable.** Once a build is `READY`, its files never change. A fix is a new build.
5. **We do not modify game files.** We store them as uploaded. We only decide the response headers.
6. **Uploading never disturbs the live game.** Only "activate" changes what players get, and it is atomic.
7. **We accept browser-ready builds only.** A raw Unity project, C# code or un-built source is refused with a
   clear message.

## 2. The four integration methods

| Method | Value | What the admin gives | What the pipeline does |
|---|---|---|---|
| A | `ZIP_UPLOAD` | One ZIP of an exported game | Full pipeline below |
| B | `FOLDER_UPLOAD` | A folder (drag and drop) | Same pipeline, skipping the archive steps; every file passes the same checks |
| C | `EXTERNAL_URL` | A trusted HTTPS URL | No files stored. URL validation only (section 12) |
| D | `CUSTOM` | A ZIP or folder plus advanced settings | Full pipeline, plus the custom runtime configuration (section 13) |

## 3. The flow

```mermaid
flowchart TD
    A[Admin picks ZIP or folder] --> B[POST upload-sessions]
    B --> C[Browser uploads parts straight to the quarantine bucket]
    C --> D[POST complete: verify size and checksum]
    D --> E[Create game_builds row: QUEUED]
    E --> F[[process-build job]]

    subgraph SCANNING
      F --> G[Download to a private temp folder]
      G --> H[Archive structure checks]
      H --> I[ClamAV scan of the archive]
    end

    subgraph PROCESSING
      I --> J[Safe extraction with live limits]
      J --> K[Per-file checks and ClamAV]
      K --> L[Detect entry point]
      L --> M[Detect engine - advisory]
      M --> N[Suggest runtime configuration]
      N --> O[Store files in the games bucket with headers]
      O --> P[Finalize: sizes, manifest, cleanup]
    end

    P --> Q[Build READY]
    H -. unsafe .-> R[REJECTED]
    I -. infected .-> R
    K -. unsafe .-> R
    J -. broken or over limits .-> S[FAILED with reason]
    L -. no entry point .-> S
    Q --> T[Private preview with a signed token]
    T --> U[Admin review and metadata]
    U --> V[Activate build + publish game]
    V --> W[Served on the game domain through the CDN]
```

## 4. Upload sessions

An upload session is the record of one upload. It makes uploads resumable and lets us clean up abandoned ones.

| Step | Endpoint | What happens |
|---|---|---|
| 1 | `POST /v1/admin/upload-sessions` | Checks permission, file name, declared size against the limits, and that the game exists. Starts a multipart upload in `zappyo-quarantine` under `uploads/{uploadSessionId}/…`. Returns the session id and part size. |
| 2 | `POST …/parts` | Returns signed URLs for the part numbers asked for (ZIP), or for the files asked for (folder). URLs are short-lived and tied to this session's key. |
| 3 | Browser → storage | The shared upload client, `@zappyo/upload-client` ([AD-0009](../adminpanel/decisions/AD-0009-our-own-upload-client-instead-of-uppy.md), decision 0028), sends the parts, retries a failed part and signs an expired URL again. |
| 4 | `GET …/{id}` | Lists parts that already arrived, so an interrupted upload can resume. |
| 5 | `POST …/complete` | Completes the multipart upload, checks the stored size equals the declared size, creates the build row as `QUEUED`, adds the `process-build` job. Answers `202`. |
| — | `DELETE …/{id}` | Aborts the multipart upload and deletes what arrived. |

Rules:

- The session is tied to the admin who opened it and to one game. Nobody else can sign parts for it.
- Signed URLs allow `PUT` of one part of one key only. They cannot read, list or delete.
- **Folder uploads** send a manifest first: the list of `{ relativePath, sizeBytes }`. The API validates every
  path with the same rules as ZIP entries (section 6) and the same count and size limits **before** signing
  anything (the total counts against `maxExtractedBytes`). Paths must be in their plain form (no `./`, no
  `//`). Each file is one signed `PUT` of exactly its declared size, so a file can be at most 64 MB (under
  Cloudflare's request limit, like a multipart part); a bigger build file is uploaded in a ZIP. Files go to
  `uploads/{uploadSessionId}/files/<relativePath>`, so the original folder structure and relative paths are
  kept. Complete checks every file is stored with its size; a file of the wrong size is deleted and sent
  again.
- Sessions that are never completed expire (default 24 hours). A maintenance job aborts the multipart upload
  and deletes the parts.
- Limits come from the `uploads` settings group: `maxArchiveBytes`, `maxExtractedBytes`, `maxFileCount`,
  `maxSingleFileBytes`, `maxCompressionRatio` and `forbiddenFileExtensions`. There is no "allowed game
  types" setting: every integration method can be used.
- The declared checksum is not checked by the API (it never reads the file). The worker checks it at
  `DOWNLOAD`, before anything else, and fails the build if it does not match.

## 5. Build status and stages

The build has a **status** (the values in [../glossary.md](../glossary.md)) and, while it is being worked on,
a finer **stage**. The stage is saved after each one finishes, so a retried job continues where it stopped
([BE-0004](./decisions/BE-0004-staged-resumable-build-processing.md)).

| Status | Stage | Work | If it fails |
|---|---|---|---|
| `UPLOADING` | — | Upload session open | Session expires and is cleaned up |
| `QUEUED` | — | Waiting for the worker | — |
| `SCANNING` | `DOWNLOAD` | Copy the upload from quarantine to the build's work folder; verify the declared checksum (the only place it is checked). A folder upload is copied file by file, each checked against its manifest size, and skips the next three stages | Storage down → retry. Wrong checksum or size → `FAILED` (`CHECKSUM_MISMATCH`). Upload gone from quarantine → `FAILED` (`STORAGE_UNAVAILABLE`) |
| `SCANNING` | `ARCHIVE_CHECK` | Read the ZIP directory without extracting; run every check in section 6 that needs no content | `REJECTED` (unsafe) or `FAILED` (not a valid ZIP) |
| `SCANNING` | `MALWARE_SCAN` | ClamAV scans the archive | Infected → `REJECTED`. Scanner unreachable → retry; never skipped |
| `PROCESSING` | `EXTRACT` | Extract entry by entry with live size counting | Limits exceeded → `REJECTED`. Corrupt data → `FAILED` |
| `PROCESSING` | `FILE_CHECK` | File-type rules, magic bytes, script heuristics, ClamAV on extracted files | Unsafe → `REJECTED` |
| `PROCESSING` | `DETECT` | Find the entry point; detect the engine | No entry point → `FAILED` (`ENTRY_POINT_NOT_FOUND`); admin can set one and retry |
| `PROCESSING` | `CONFIGURE` | Suggest runtime configuration from what was detected | — |
| `PROCESSING` | `STORE` | Upload every file to `zappyo-games` with its headers | Retry; already stored files are skipped |
| `PROCESSING` | `FINALIZE` | Write the manifest (`manifests/{buildId}.json`), save file count and total size, set `READY`; delete the work folder and the upload in quarantine | Retry |
| `READY` | — | Can be previewed and activated | — |

`progress_percent` and a short `processing_log` (stage, time, message) are updated as stages finish. The admin
panel polls `GET …/builds/{buildId}` to show them. A stage starts at a fixed figure (`DOWNLOAD` 0, `ARCHIVE_CHECK`
10, `MALWARE_SCAN` 15, `EXTRACT` 25, `FILE_CHECK` 40, `DETECT` 55, `CONFIGURE` 60, `STORE` 62, `FINALIZE` 98);
`STORE` moves from 62 to 98 as its batches of 50 files finish. `processing_stage` keeps its last value once the
build is `READY`, `FAILED` or `REJECTED`, so the admin sees where a build stopped.

**How it is built.** `process-build.job.ts` in `apps/worker/src/game-processing/` runs one stage file after
another from `stages/`. Each build works in its own folder, `{WORKER_TEMP_DIR}/builds/{buildId}/`
(`work-folder.ts`; `WORKER_TEMP_DIR` defaults to the system temp folder plus `zappyo-worker`):

| Item | Written by | Read by |
|---|---|---|
| `upload.zip` | `DOWNLOAD` (ZIP uploads); deleted after `EXTRACT` | `ARCHIVE_CHECK`, `MALWARE_SCAN`, `EXTRACT` |
| `files/` | `EXTRACT`, or `DOWNLOAD` for a folder upload | every later stage |
| `extracted.json` | `EXTRACT` / `DOWNLOAD`: the file list, skipped leftovers, the removed wrapping folder | every later stage |
| `stored.json` | `STORE`: each file's size, SHA-256, content type and encoding | `FINALIZE` |

A retried job starts again at the saved stage, which may not have finished, so every stage can run twice.
When an input is missing (the worker restarted on another machine, or the folder was removed) it goes back to
the stage that makes it: an archive stage without `upload.zip`, or any later stage without `extracted.json`,
starts again at `DOWNLOAD`; `FINALIZE` without `stored.json` runs `STORE` again. `STORE` asks storage about
each file first and skips one already stored with the same size, checksum and headers.

## 6. Archive and file safety checks

All limits are settings. Defaults are in brackets. Every check has a unit test with a fixture
([testing.md](./testing.md)).

**Before extracting (`ARCHIVE_CHECK`)**

`checkArchive` in `apps/worker/src/game-processing/zip-safety/` reads only the central directory, with yauzl
([decision BE-0009](./decisions/BE-0009-yauzl-for-reading-game-archives.md)). The first rule that fails ends
the check with its error code and a message that names the entry. The path rules are one shared function,
`normaliseBuildPath` in `@zappyo/validation` (`game-builds/build-paths.ts`), which the API also uses for
folder uploads and extraction uses to build every target path.

| Check | Rule | Error code |
|---|---|---|
| Valid archive | Must be a readable ZIP. Encrypted, multi-disk and password-protected archives are refused. Only the "store" and "deflate" compression methods are read. An archive with no files (OS leftovers aside) is refused. The file must start with its first entry: data in front of the archive (a self-extracting program, or a file that is also an image or a web page, a polyglot) is refused (P8-BE-02). | `INVALID_ARCHIVE` |
| Entry count | At most the file-count limit (20,000), folders included. Read from the end record, before any entry. | `TOO_MANY_FILES` |
| Declared total size | Sum of uncompressed sizes at most the extracted-size limit (2 GB). | `ARCHIVE_TOO_LARGE` |
| Declared single file size | At most the single-file limit (500 MB). | `ARCHIVE_TOO_LARGE` |
| Compression ratio | Whole-archive ratio and per-entry ratio at most 100:1. Higher is treated as a ZIP bomb. Applies from 1 MB uncompressed: below that a high ratio cannot hurt, and small text files reach it honestly. | `ZIP_BOMB_SUSPECTED` |
| Path traversal | Refuse absolute paths, drive letters, `..` segments, backslashes used as separators, and any path that leaves the target folder after normalising. `.` and empty segments are dropped. | `UNSAFE_PATH` |
| Path sanity | Names must be UTF-8. No control characters (NUL, C0, DEL, C1). Segment at most 255 bytes, full path at most 1,024, depth at most 20 levels counting the file name. | `UNSAFE_PATH` |
| Duplicate paths | Two files that normalise to the same path (also case-insensitively and in either Unicode form) are refused, and so is a name used as both a file and a folder. A folder entry listed twice is harmless and allowed. | `UNSAFE_PATH` |
| Symlinks and special files | Symbolic links, devices, pipes and sockets are refused. We read the Unix mode bits of each entry. ZIP has no hard-link entry type, so a hard link can only arrive as an ordinary file. | `UNSAFE_PATH` |
| Nested archives | Never extracted. A build whose only content (OS leftovers aside) is archives (`.zip`, `.rar`, `.7z`, `.tar`, `.gz` and the like) is refused. | `UNSAFE_FILE_TYPE` |

An `INVALID_ARCHIVE` build ends `FAILED`; every other code here ends it `REJECTED`.

**While extracting (`EXTRACT`)**

`extractArchive` in `apps/worker/src/game-processing/stages/extract.ts`:

- Never trust the sizes in the ZIP directory. Count real bytes while streaming. Stop the moment a file holds
  more than it declared (`ZIP_BOMB_SUSPECTED`; the declared sizes already passed the limits) or the total
  passes the extracted-size limit (`ARCHIVE_TOO_LARGE`). A file shorter than declared, or whose CRC-32 does
  not match, is damaged (`INVALID_ARCHIVE`), as is data zlib cannot inflate.
- Extract only into the job's own temp folder. Build each target path with the same normalising function used
  in the check, and check again that it is inside the folder. Files are created with "write, fail if it
  exists", so nothing already there is replaced or followed.
- Write files with fixed, non-executable permissions (`0644`; folders `0755`). Empty folders are not
  recreated, and a link entry is written as a plain file holding its target text, never as a link.
- **Nested root folder:** if every file sits inside one top-level folder (`racing-game/index.html`), that
  folder is treated as the root and removed from the paths.
- Skip operating-system leftovers silently and note them in the log: `__MACOSX/`, `.DS_Store`, `Thumbs.db`,
  `desktop.ini`. They do not count when looking for a nested root folder.
- A cancelled build stops before the next file. On any refusal the caller deletes the temp folder.

**After extracting (`FILE_CHECK`)**

`checkFiles` in `apps/worker/src/game-processing/stages/file-check.ts` fills `forbiddenFiles`,
`unknownFileTypes` and `findings` of the scan result; each list keeps at most 500 entries, but the verdict
counts every file.

| Check | Rule |
|---|---|
| Forbidden file types | Server-side and native executables are refused (`UNSAFE_FILE_TYPE`): `.php`, `.phtml`, `.asp`, `.aspx`, `.jsp`, `.cgi`, `.pl`, `.py`, `.rb`, `.sh`, `.bat`, `.cmd`, `.ps1`, `.exe`, `.dll`, `.so`, `.dylib`, `.msi`, `.apk`, `.jar`, `.htaccess`, `.htpasswd`. The list is the `uploads` setting `forbiddenFileExtensions`, matched against the end of the name in any case. |
| Magic bytes | A file whose content is an executable is refused whatever its name (`UNSAFE_FILE_TYPE`): PE (`MZ` plus the `PE` signature the DOS header points to, so text that starts with "MZ" passes), ELF, Mach-O (both byte orders, 32 and 64 bit, and universal binaries). |
| Unknown types | Unknown extensions are allowed (custom engines need them) but listed in the scan result and served as `application/octet-stream`. "Unknown" means the content-header map does not know the type. |
| Script heuristics | JavaScript (`.js`, `.mjs`, `.cjs`) and HTML (`.html`, `.htm`) are searched, including `.gz` and `.br` copies after decompressing, up to 32 MB each. Rules (`security-scanning/script-heuristics.ts`): `top-navigation`, `cookie-access`, `password-field` (HTML), `obfuscation` (decoded code run with `eval`, or 50+ obfuscator-style names), `external-script` (a host outside the game's network allowlist), all **advisory**: shown to the reviewer in `scan_result`. The "always block" list is `crypto-miner` (known in-browser miners and their pools); it rejects the build with `MALWARE_DETECTED`. |
| Malware scan | ClamAV scans the extracted files. The client (`security-scanning/clamav-client.ts`) streams each file with `INSTREAM` and has three answers: clean, infected (with the signature), or not scanned. "Not scanned" is never clean: the daemon unreachable, silent, closing the connection mid-scan (P8-BE-10) or answering something unknown is retried (`SCAN_UNAVAILABLE` once the retries are used); a file over clamd's limits (it reports `Heuristics.Limits.Exceeded…` because `AlertExceedsMax` is on, or refuses the stream) cannot pass by retrying. clamd's limits are set above the upload settings' defaults; raising the settings above them makes such builds fail, never pass. |

**Abuse tests (P8-BE-02).** Every hostile fixture (kyp/backend/testing.md section 3, among them deep nesting,
a 60,000-byte name and two polyglots) runs through `process-build` in `process-build.integration.test.ts`: none
ends `READY`, and with the worker's temp folder two levels inside a sandbox folder, nothing appears in the
sandbox outside the job's own folder, which is gone afterwards. During the two ZIP-bomb fixtures the test
samples the process memory and the temp folder's size every few milliseconds: the temp folder never holds
more than the downloaded archive plus 64 KiB (the bomb is refused from its directory; the lying archive
stops at its declared 1 KB), and memory grows by less than 64 MiB. Measured locally on 2026-12-17: `evil-zip-bomb.zip` (10 MB inflated) peaked at
11,268 bytes on disk, the archive itself, with no measurable memory growth; `evil-lying-sizes.zip` (4 MB
inflated) peaked at 6,224 bytes on disk (the 5,145-byte archive and the 1 KB written before extraction
stopped) and 768 KiB more memory.

A `REJECTED` build keeps its reason and scan result, which say what was found. Its upload is deleted when it
is rejected (section 14), so the unsafe files are not kept. It can never be activated.

## 7. Finding the entry point

1. If the admin gave an entry point (override), use it if the file exists (exact path). If it does not, the
   build fails with `ENTRY_POINT_NOT_FOUND`.
2. Else `index.html` in the root (after removing a nested root folder), in any letter case.
3. Else, if exactly one `.html` or `.htm` file exists in the root, use it.
4. Else the build fails with `ENTRY_POINT_NOT_FOUND` and lists the HTML files found (root first, at most 50,
   in `detection_details.entryPointCandidates`). The admin picks one with `PATCH …/builds/{buildId}` and
   retries; the job resumes at `DETECT`.

`findEntryPoint(paths, override)` in `apps/worker/src/game-processing/stages/entry-point.ts`.

## 8. Detecting the engine (advisory)

Detection only **suggests** a `game_type`. An admin can always override it. A wrong guess must never stop a
working game from being stored, because most engines run fine through the common hosted HTML5 adapter.

Each engine has one small detector. Detectors are listed in a registry, so a new engine is a new file, not a
change to the pipeline.

The signatures below are to be confirmed against real builds (P2-PL-06). **Strong** signals name the engine
on their own; **supporting** ones only add weight.

| Engine | Strong signals | Supporting signals |
|---|---|---|
| Unity WebGL | `Build/*.loader.js`; `UnityLoader.js` (older exports); `createUnityInstance(` or `UnityLoader.instantiate(` in the entry page | In a `Build/` folder: `*.framework.js`, `*.wasm`, `*.data`, each perhaps `.br`, `.gz` or `.unityweb`; a `TemplateData/` folder |
| Godot | A `*.pck` file; `new Engine(` in the entry page | The `*.wasm` with the same name beside the `.pck` |
| Construct | `c3runtime.js` or `c2runtime.js` | `data.json`; `appmanifest.json` |
| PlayCanvas | `playcanvas*.js` (such as `playcanvas-stable.min.js`); `__start__.js` | `__settings__.js`; `config.json` |
| Phaser | A file named `phaser*.js`; the `Phaser v3.x` banner in a script | `new Phaser.Game(` in a script or the entry page |
| Three.js | `three.js`, `three.min.js`, `three.module(.min).js` or `three.core(.min).js`; the `Copyright 2010-YYYY Three.js Authors` banner in a script | `new THREE.WebGLRenderer(` in a script |
| HTML5 | The fallback: any build with an entry page, always `LOW` | |

Every detector turns its signals into a confidence the same way: two signals with at least one strong one
is `HIGH`, one strong signal alone is `MEDIUM`, two or more supporting signals is `LOW`, and less is no
match. The best match wins: the highest confidence, then the first in the registry (the order of the table
above). So any engine match, even a `LOW` one, wins over the HTML5 fallback.

The result is saved in `detection_details`: the type, the evidence (plain sentences, at most 50) and the
confidence as a number (`HIGH` 0.9, `MEDIUM` 0.6, `LOW` 0.3). The detectors read the entry page up to
256 KB and at most 20 plain `.js`/`.mjs` scripts (main folder first) up to 512 KB each; pre-compressed
scripts are found by name only.

**Not a web build.** A Unity project folder (`Assets/` and `ProjectSettings/ProjectVersion.txt` in the main
folder, and no HTML page there) is refused with `UNSUPPORTED_BUILD` and a message saying to build it for
the Web platform and upload what that makes. This check runs before the entry point is looked for, so the
uploader sees this message rather than "no entry point". A WebGL build that ships next to its project, with
its page in the main folder, passes.

## 9. Runtime configuration suggestions (`CONFIGURE`)

The job fills in `game_runtime_configs` **only where the admin has not set a value**
(`stages/configure.ts`). A game whose runtime configuration was never saved has no row: the stage creates one
with the suggestions. A game that has one keeps every value; only an empty memory hint is filled. What the
stage did is written to the processing log.

| Field | Suggestion source |
|---|---|
| Aspect ratio | The first `<canvas>` in the entry page with both `width` and `height`, reduced (`960×600` → `8:5`). When a reduced number is above 99 (`1366×768`), the nearest common shape within 3% (16:9, 4:3, 3:2, 8:5, 1:1, 21:9 and their portrait forms), else none. No canvas → the default 16:9 |
| Memory hint | Unity: the size of the `.data` and `.wasm` files (with or without `.br`, `.gz`, `.unityweb`), in MB rounded up. Shown to the admin as a warning for mobile |
| Cross-origin isolation | Never switched on. When `SharedArrayBuffer` appears in the entry page or its scripts (as in a Unity threads build), the processing log tells the admin, who can turn it on |
| SDK capabilities | `LIFECYCLE` when the build loads the Zappyo Game SDK: a file named `zappyo-sdk.js` in any folder (any letter case), or `sdk_hello` in the entry page or a script (the npm package bundled into the game) (`loadsZappyoSdk`, [FE-0018](../frontend/decisions/FE-0018-sdk-script-ships-inside-each-build.md)). Ads and saved progress are never suggested: the admin turns them on. Like the other suggestions, only when the stage creates the runtime configuration |
| Desktop only | Never guessed. Admin decides. |

## 10. Storing the build (`STORE`) and response headers

Files go to `zappyo-games` under `games/{gameKey}/builds/{buildId}/<original relative path>`. Each object is
written with the headers it must be served with ([storage.md](./storage.md)).

**Content-Type** comes from our own extension map, never from the upload. Important entries:

| File | Content-Type |
|---|---|
| `.html` | `text/html; charset=utf-8` |
| `.js`, `.mjs` | `text/javascript` |
| `.wasm` | `application/wasm` |
| `.data`, `.pck`, `.unityweb`, `.bundle`, unknown | `application/octet-stream` |
| `.json` | `application/json` |
| `.css`, images, audio, video, fonts, glTF models | Their standard types |

The full map is `apps/worker/src/game-processing/content-headers/content-types.ts`. A file whose type is not
in it is served as `application/octet-stream` and listed as an unknown file type in the scan result: the
same map answers both (`hasKnownContentType`).

**Pre-compressed files (Unity and others)**

| File name | Content-Type | Content-Encoding |
|---|---|---|
| `*.wasm.br` / `*.wasm.gz` | `application/wasm` | `br` / `gzip` |
| `*.js.br` / `*.js.gz` (includes `framework.js`) | `text/javascript` | `br` / `gzip` |
| `*.data.br` / `*.data.gz` | `application/octet-stream` | `br` / `gzip` |
| `*.symbols.json.br` / `.gz` | `application/json` | `br` / `gzip` |
| `*.unityweb` | By the inner name when present (`.wasm.unityweb` → `application/wasm`), else `application/octet-stream` | Set from the file's real compression, read from its first 64 KB (below) |
| `*.br` / `*.gz` whose inner name is not a known type (`levels.gz`) | `application/octet-stream` / `application/gzip` | None: served as it is, for a game that unpacks it itself |

**How `.unityweb` compression is read.** Unity names files `.unityweb` only in builds with "decompression
fallback", whose loader can decompress a file itself. So a missing `Content-Encoding` only makes such a
file slower, while a wrong one breaks the game; we send one only when we are sure:

- `gzip` when the file starts with gzip's magic number (`1f 8b 08`);
- `br` when Unity's marker `UnityWeb Compressed Content (brotli)` is in the first 256 bytes, or when the
  start decompresses as Brotli into what the inner name says (`\0asm` for `.wasm`, `UnityWebData` for
  `.data`, text for `.js`). Brotli has no magic number, so this second check is needed for files written
  by other tools;
- otherwise none.

Rules:

- **WebAssembly streaming** needs `Content-Type: application/wasm` on `.wasm` files, compressed or not. This
  is the most common reason a Unity build loads slowly or fails.
- **No double compression.** A file that already has a `Content-Encoding` must not be compressed again by the
  proxy or the CDN. Pre-compressed objects are stored with `Cache-Control: … no-transform`, and the proxy
  turns off its own compression for the game domain. This is checked end to end through Cloudflare with a
  real Unity build before Phase 2 is called done.
- **Uncompressed builds** are stored as they are. The proxy and CDN may compress text types on the fly.
- **StreamingAssets** and every other folder keep their exact relative paths.
- **Cache-Control:** every file except HTML is `public, max-age=31536000, immutable` (the URL contains the
  build id, so it never changes). HTML documents (`.html`, `.htm`, `.xhtml`) get `public, max-age=60` so
  header changes and emergency disabling take effect within a minute.
- `X-Content-Type-Options: nosniff` on everything. The proxy adds it to every file on a game host, so it is
  not stored.
- **One function decides them all:** `gameFileHeaders(path, { crossOriginIsolated, firstBytes })` returns
  the `Content-Type`, `Content-Encoding`, `Cache-Control` and the `isolation: on` metadata for isolated
  builds. `STORE` and the `apply-build-headers` job both use it. Its unit test checks it against
  `gameHeaderSamples()` in `@zappyo/test-fixtures`, the table the proxy's header test serves.

**Per-game headers on HTML documents**

When the proxy gets a request for an HTML document on the game domain, it asks the API
(`GET /internal/game-origin-check`). The answer says whether the game may be served and which headers to
add ([BE-0007](./decisions/BE-0007-proxy-served-game-files-and-preview-token.md)).

The API allows the page only when all of these hold:

- The game is `PUBLISHED`, not disabled and not in the bin.
- The requested build is its active build, `READY`, with its files present.
- The host is exactly `{gameKey}.<GAME_DOMAIN>`.

The decision is cached in Redis for 10 seconds per game (`game-origin:{gameKey}`), and the proxy caches the
answer for 5 seconds more. Every change that can alter the answer clears the Redis entry right after its
commit: activation (P2-BE-20); every status change, disable and enable, delete and restore, and a saved
runtime configuration (P2-BE-21). Only the proxy's own 5 seconds remain.

| Header | Value |
|---|---|
| `Content-Security-Policy` | Built by `game-document-headers.ts` (below). `frame-ancestors` is the website's origin, or the admin panel's on the preview host |
| `Permissions-Policy` | `fullscreen` (if allowed), `gamepad` and `autoplay` for the game's own origin; each game permission's features (`MOTION_SENSORS` → `accelerometer`, `gyroscope`; `MICROPHONE`; `CAMERA`; `CLIPBOARD_WRITE` → `clipboard-write`); everything else, location, payment and device access included, `()`. The feature lists are `GAME_BASE_FEATURES` and `GAME_PERMISSION_FEATURES` in `@zappyo/validation`, which the player's iframe `allow` attribute uses too |
| `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy` | Only when cross-origin isolation is on for this game |
| `Referrer-Policy` | `no-referrer` |

The policy is built by one pure function from the runtime configuration. Only the framing origin differs
between the published host and the preview host:

| Directive | Sources |
|---|---|
| `default-src` | `'self'` |
| `script-src` | `'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:` (game engines need them; the policy runs on the game's own origin, never ours) |
| `style-src` | `'self' 'unsafe-inline'` |
| `img-src`, `media-src` | `'self' data: blob:` plus `https://` each extra image or media source |
| `font-src` | `'self' data:` plus `https://` each extra font source |
| `connect-src` | `'self' data: blob:` plus `https://host` and `wss://host` for each host in the network allowlist |
| `worker-src`, `frame-src` | `'self' blob:` |
| `object-src` | `'none'` |
| `base-uri`, `form-action` | `'self'` |
| `frame-ancestors` | The website's origin (published) or the admin panel's (preview) |

When the stored configuration cannot be read, the defaults are used. They allow the least.

Non-HTML files do not need this call. They are served straight from storage and the CDN.

**Cross-origin isolation (multithreaded WebAssembly)**

- It is a per-game option (`is_cross_origin_isolated`), never global.
- When on, every file of the build is stored with `Cross-Origin-Resource-Policy` and
  `Cross-Origin-Embedder-Policy` headers so workers can load (stored as the `isolation: on` metadata, which
  the proxy turns into those headers; section 10). Every save of the runtime configuration queues
  `apply-build-headers` for each build with files, which rewrites the stored headers from the manifest to
  match the option as it is when the job runs (P2-BE-23). A build still being processed is retried, and
  `FINALIZE` reads the option again and rewrites what `STORE` wrote if it changed meanwhile.
- Isolation also puts requirements on the **page that embeds the game** and conflicts with ad scripts. The
  website's game page of such a game is isolated too, with no ads and no other cross-origin frames, and
  arriving on it is a full page load ([FE-0035](../frontend/decisions/FE-0035-cross-origin-isolated-game-pages.md),
  [../frontend/game-player.md](../frontend/game-player.md) section 6). So the proxy serves an isolated
  game's **HTML document** with `Cross-Origin-Resource-Policy: cross-origin` (an isolated page frames a
  document from another origin only if it says so; `frame-ancestors` still allows only the website); the
  build's other files keep `same-origin`. The admin panel's hint says that turning it on turns off ads and
  other embeds around the game (P8-AD-15).
- **Verified (2026-12-19, P8-FE-12)** with our own threaded test game (`sample-threaded-worker.zip`: a page
  and a worker sharing a `SharedArrayBuffer` through `Atomics`), uploaded, processed and published through
  the real pipeline: with the option on, the game reports `crossOriginIsolated` true and its worker's answer
  through shared memory in Desktop Chromium, Firefox and WebKit and Phone Chromium and WebKit; with it off,
  no shared memory (`tests/e2e/real-builds/cross-origin-isolation.spec.ts`). The stored metadata, the
  proxy's headers and `apply-build-headers` are tested as before
  (`infrastructure/proxy/test/proxy.integration.test.ts`, the worker's pipeline tests). A real threaded
  Unity or Godot export has not been tried.

## 11. Preview, publish, versions, rollback

### URLs

| Purpose | URL | Caching |
|---|---|---|
| Published | `https://{gameKey}.<GAME_DOMAIN>/{buildId}/<entryPoint>` | Immutable, cached hard by Cloudflare |
| Private preview | `https://preview-{gameKey}.<GAME_DOMAIN>/{token}/{buildId}/<entryPoint>` | `no-store`, never cached by the CDN |

Both map to the same stored files. The preview host only adds the token check.

### Private preview

1. An admin with `games.preview` calls `POST …/builds/{buildId}/preview-token`.
2. The API returns a preview URL with a signed token valid for 15 minutes. The token names the game key,
   the build id and the admin, and nothing else (`preview-token.ts`). It is signed with HMAC-SHA-256 under
   a key derived from `ENCRYPTION_KEY` for this use only. Only a `READY` build whose files still exist
   gets one. Each issued URL is written to the audit log as `game_builds.preview_issued` (never the token).
3. For every request on a `preview-*` host, the proxy calls `GET /internal/preview-check`. The API checks
   the signature, the expiry, that the host is `preview-{gameKey}.<GAME_DOMAIN>`, and that the token is for
   this game key and build. It then reads the database: the build must still be `READY` with its files, its
   game not in the bin, and the admin still active. This answer is not cached, so a changed runtime
   configuration shows in the next preview request. A disabled game can still be previewed by an admin: the
   preview runs on its own origin, in the same sandbox as public play.
4. The token is the first segment of the path (`/{token}/{buildId}/…`), so the game's own relative asset
   requests carry it too; no cookie is used, because the preview host is a different site from the admin
   panel ([BE-0007](./decisions/BE-0007-proxy-served-game-files-and-preview-token.md), updated 2026-12-06).
   Preview responses send `Referrer-Policy: no-referrer`, so the token is never sent to other hosts. The
   request and answer of both checks are in
   [infrastructure/proxy/README.md](../../infrastructure/proxy/README.md).
5. Draft builds are reachable **only** this way. The published host answers `404` for a build that was never
   activated for a published game.

Admin cookies are host-only, so they never reach the game domain, and a request a previewed game sends to
the admin site is refused by the `Origin` check and the CSRF token, so the game cannot act as the admin. P2-BE-19
proved in Chromium, Firefox and WebKit, on desktop and phone, that a preview with the token in its path
plays inside the admin's iframe. It also proved that its relative assets load and that another site
cannot frame it (`tests/e2e/scenarios/05-admin-previews-the-game.spec.ts`). P2-AD-19 added the admin panel's own preview
screen to that scenario: no request to the game host carries a cookie, and a `POST` from the game to the
admin API, with the admin cookie attached on purpose, is refused `403 CSRF_FAILED`.

### Submission preview builds (Phase 6)

A developer's game ZIP is checked by `scan-submission-file` (P6-BE-06,
[BE-0029](./decisions/BE-0029-submission-flow-details.md)), which runs the same stages as `process-build`:
`DOWNLOAD`, the archive checks, ClamAV, `EXTRACT`, the file checks, `DETECT` and `CONFIGURE`, then `STORE`.
`STORE` takes a `keyOf(path)` function instead of a game key: `process-build` passes
`games/{gameKey}/builds/{buildId}/<path>`, the scan passes
`submissions/{submissionId}/builds/{previewBuildId}/<path>` in the games bucket. There is no `game_builds`
row; the outcome is saved on the `submission_files` row:

| What happened | `scan_status` | `preview_status` | Submission |
|---|---|---|---|
| Every check passed and the build was stored | `CLEAN` | `READY` | `PENDING_REVIEW`, previewable |
| Safe, but it cannot run (for example no entry point: a failure at or after `DETECT`) | `CLEAN` | `FAILED` | `PENDING_REVIEW`, the problem shown, no preview |
| Malware or an unsafe archive (the `evil-*` cases, a `REJECTED` stage result) | `UNSAFE` | `NONE` | `REJECTED` by the system, staff emailed |
| Could not be checked (an earlier failure, or the last attempt failed) | `FAILED` | `NONE` | `PENDING_REVIEW` with the failure shown |

`CONFIGURE` does not write a game's runtime config: the suggestion is kept in `scan_result` as
`previewRuntimeConfig` (ads off), which the preview check uses for its headers and conversion copies.
An icon or screenshot is decoded with sharp (PNG, JPEG or WebP, at most 40 megapixels), its real type and
size saved, and a WebP copy (at most 1600 px wide) kept in quarantine at
`submissions/{submissionId}/images/{fileId}.webp`; a file that does not decode is `UNSAFE`. Each file is
scanned by ClamAV. Running the job again on a finished file only tells the API again.

The preview uses the same preview host and token as a game build, with a token of kind `submission`
(`submission:{previewKey}:{previewBuildId}:{adminId}`). The host is `preview-{previewKey}.<GAME_DOMAIN>`,
where `previewKey` is game-key shaped and never equal to a game key. The preview check allows it only for a
clean ZIP with a `READY` preview whose files still exist, of a submission that is not rejected, expired or
converted, for an active admin, and answers `X-Zappyo-Preview-Prefix: submissions/{submissionId}/builds/{previewBuildId}`,
which the proxy serves from. A game host can never name a `submissions/` key.

**Conversion runs the pipeline again** (P6-BE-11): `POST /v1/admin/submissions/{id}/convert` creates a
`QUEUED` `game_builds` row from the submission's quarantined ZIP upload and queues `process-build`, which
checks everything again and stores under `games/{gameKey}/…`. The preview build is then deleted. The new
game is a `DRAFT` and follows every publish rule above.

### Versions

- Every completed upload for a game creates a new `game_builds` row with the next `version_number`.
- Any number of builds can be `READY`. Exactly one, or none, is active: `games.active_build_id`.

### Activate (publish a version or roll back)

`POST …/builds/{buildId}/activate` runs one transaction
([BE-0005](./decisions/BE-0005-atomic-active-build-pointer.md)):

1. Lock the game row.
2. Check the build belongs to the game, is `READY`, and its files are not deleted.
3. Set `games.active_build_id`, the game's engine (the build's `game_type_override ?? detected_game_type`)
   and the build's `activated_at`. The game's `updated_at` is kept: the pointer is not part of the game's
   form.
4. Write the audit log (`game_builds.activated`, from → to).

Two activations of one game run one after the other because of the lock. The second sees the first's
result as its previous build, so neither is refused. Activating the build that is already active changes
nothing. After the commit, the game-origin decision is dropped from the cache, so the new build's pages
are served at once. The website's cache tags for the game are refreshed too, wired in P3-BE-07. New
visitors get the new build. Visitors already playing keep the old build, because its files and URL still
exist.

**Rollback is the same call with an older build id.** There is no separate mechanism.

Publishing a **game** (`POST …/publish`) is a different action. It needs a valid active build (or a valid
external URL), the required metadata and the licence confirmation. `GET …/publish-check` lists what is
missing.

### Publish requirements

This is the one list of what a game needs before it can be published. The service function
`findMissingPublishRequirements` implements it, `publish-check` reports it, and `publish` answers
`422 GAME_NOT_READY` with the missing keys. The admin panel's publish checklist shows the same lines
([../adminpanel/game-management-flow.md](../adminpanel/game-management-flow.md)). Change the list here first,
then in the admin doc.

| Key in `missing` | Requirement |
|---|---|
| `title`, `slug` | Title and slug are set |
| `shortDescription`, `longDescription` | Both descriptions are filled in |
| `primaryCategory` | At least one category, with one marked primary |
| `licenseInfo`, `licenseConfirmed` | Licensing information is filled in and the distribution-rights confirmation is ticked |
| `icon`, `thumbnail` | Icon and thumbnail are uploaded |
| `activeBuild` | A `READY` build is the active build — or, for an external game, `externalUrl` has passed validation |
| `supportedDevices`, `orientation` | Supported devices and orientation are set. The orientation has a default (`ANY`), so "set" means the Game configuration (runtime configuration) has been saved at least once |

Each requirement is checked in `games.publish-rules.ts` (`findMissingPublishRequirements`): text fields must
hold more than spaces, the long description must show text once its HTML tags are gone, the icon and
thumbnail must be `READY` media, and the active build must be `READY` with its files.

A game that is `is_disabled` cannot be published or scheduled until it is re-enabled
(`409 INVALID_STATE_TRANSITION`).

### Status changes

The table is `nextStatus` in `games.publish-rules.ts`; anything else is `409 INVALID_STATE_TRANSITION`.
Every change runs under a lock on the game row, so two publishes at once cannot both pass.

| Action | From | To |
|---|---|---|
| Send for review | `DRAFT` | `IN_REVIEW` |
| Publish | `DRAFT`, `IN_REVIEW`, `SCHEDULED`, `HIDDEN`, `ARCHIVED` | `PUBLISHED` |
| Schedule | `DRAFT`, `IN_REVIEW`, `SCHEDULED` (moves the time), `HIDDEN`, `ARCHIVED` | `SCHEDULED` |
| Cancel schedule | `SCHEDULED` | `DRAFT` |
| Hide (unpublish) | `PUBLISHED` | `HIDDEN` |
| Archive | every status but `ARCHIVED` | `ARCHIVED` |

- Publish and schedule check the publish requirements (`422 GAME_NOT_READY`) and the disable switch. An
  archived game can be published again: archiving retires a game without losing it.
- `published_at` keeps the first publish time, so a game hidden and published again is not shown as new.
  Leaving `SCHEDULED` clears `scheduled_publish_at`.
- Entering or leaving `PUBLISHED` recounts the published games of the game's categories and tags.
- **Scheduled publish.** Every minute the worker's `publish-scheduled-content` job asks the API
  (`POST /internal/publish-scheduled`, [BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)).
  The API publishes each due game with the same functions and checks as the publish button, as the system
  (no admin in the audit entry). A game that is no longer ready, or is disabled, goes back to `DRAFT` with a
  `games.schedule_cancelled` audit entry that lists what is missing.

### Removing builds

Built in P2-BE-23.

- The active build cannot be deleted, nor a build that is `QUEUED`, `SCANNING` or `PROCESSING` (cancel it
  first). The API and the `delete-build-files` job both check.
- `DELETE …/builds/{buildId}` takes the game's row lock, the same lock activate takes, so a build cannot be
  activated while it is deleted, or the reverse. In that transaction it sets `files_deleted_at`, so preview,
  activate and retry refuse the build at once, and records `game_builds.deleted`. After the commit it
  queues `delete-build-files`, which deletes the build's prefix, its manifest and what is left of its upload
  in quarantine. The row stays, so the version history is complete.
- The daily `purge-inactive-builds` does the same delete, with no admin, for the `READY` inactive builds
  beyond the newest `keptInactiveBuilds` of each game (default 5) that are at least
  `inactiveBuildMinAgeDays` old (default 7), both in settings group `games`. Failed and rejected builds keep
  no stored files, so they are not counted. Games in the bin are left alone. Each run also queues the file
  delete again for every build deleted in the last two days, so a job the queue refused is not lost.

### Emergency disable

`POST /v1/admin/games/{gameId}/disable` sets `is_disabled`. From that moment:

1. The website stops showing and embedding the game (cache tags refreshed, `/play` answers `404`).
2. `game-origin-check` refuses the game's HTML documents at once: the API clears the cached answer after
   the commit.
3. The `disable-game-origin` job purges the game's host (`{gameKey}.{GAME_DOMAIN}`) from Cloudflare's cache
   if the game is still disabled (`apps/worker/src/common/edge-cache.ts`, P8-PL-05). Without
   `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_PURGE_TOKEN` it logs that no CDN is configured and purges nothing;
   the HTML expires from any cache within 60 seconds either way ([../deployment.md](../deployment.md)
   section 5).

The switch does not change the status, and the reason is kept in the audit entry. `POST …/enable` undoes it,
also with a reason. Disabling an already disabled game, or enabling one that is not, is `409`.

## 12. External game URL (Method C)

No files are stored. The admin gives a URL and we check it.

| Check | Rule |
|---|---|
| Scheme | `https://` only |
| Allowed domain | The host must be on the trusted external domains list (a setting managed by admins). The website's CSP allows frames from the same list, read from `GET /v1/settings` ([../frontend/decisions/FE-0016-external-frame-hosts-from-public-settings.md](../frontend/decisions/FE-0016-external-frame-hosts-from-public-settings.md)) |
| Safe fetch | The API requests the URL through `safe-fetch.ts` with one 10-second deadline, reading only the status and headers. It refuses private and internal addresses, also after redirects (at most 5), so the check cannot be used to reach our own network ([security.md](./security.md) section 10). |
| Availability | Final status must be `200` and the content type HTML (`text/html` or `application/xhtml+xml`) |
| Embedding | `X-Frame-Options` and `Content-Security-Policy: frame-ancestors` must allow our website (`WEB_ORIGIN`). If they do not, the game cannot be used. **We never try to get around a third party's embedding rules.** |

How the embedding headers are read (`external-source.check.ts`), as a browser reads them:

- `frame-ancestors` wins when present. Every enforced policy that has it must allow us (several policies
  arrive joined by commas). A source allows us when it is `*`, our scheme (`https:`; `http:` also matches an
  `https` page), or our host with a matching scheme, port and `*.` wildcard; `'none'` and `'self'` never do.
  A report-only policy changes nothing.
- Otherwise `X-Frame-Options`: `DENY`, `SAMEORIGIN` and an `ALLOW-FROM` for another origin refuse; other
  values are ignored, as browsers ignore them.

What the result is, with the `failure` code the admin panel shows a message for:

| Outcome | Status | `failure` |
|---|---|---|
| Passed every check | `VALID` | `null` |
| `http://`, a user name or password, another port | `INVALID` | `NOT_HTTPS` |
| Host not on the trusted list (also after a redirect) | `INVALID` | `DOMAIN_NOT_ALLOWED` |
| A private or reserved address (also after a redirect) | `INVALID` | `PRIVATE_ADDRESS` |
| More than 5 redirects | `INVALID` | `TOO_MANY_REDIRECTS` |
| Final status not `200` | `INVALID`; `UNREACHABLE` for `5xx` and `429` | `BAD_STATUS` |
| Not HTML | `INVALID` | `NOT_HTML` |
| Framing refused | `INVALID` | `EMBEDDING_REFUSED` |
| No answer in time, unknown name, TLS failure, connection refused | `UNREACHABLE` | `UNREACHABLE` |

The result (`VALID`, `INVALID`, `UNREACHABLE`, reason, time) is saved on the game by
`PUT /v1/admin/games/{gameId}/external-source`, which checks at once. It is a game edit: it sends the
`updatedAt` the admin loaded, a stale one is refused before the remote site is asked (`409 STALE_UPDATE`),
and the answer gives the game's new `updatedAt`. Saving a new address replaces the old
result, so an old `VALID` never covers a new address; publishing needs `VALID`
([section 11](#11-preview-publish-versions-rollback)). A published game keeps its working address: a new address that fails is
refused (`422 EXTERNAL_URL_INVALID`). A duplicated game keeps the address with an empty check.

The daily `check-external-urls` job (05:00 UTC) has the API queue one `check-external-url` job per
published external game; each asks the API to check that game again
([BE-0010](./decisions/BE-0010-worker-starts-scheduled-publish-through-the-api.md)). A recheck saves only
the result (not `updatedAt`, so an open edit form does not go stale), only if the address is still the one
checked, and writes an audit entry (`games.external_check_changed`, no admin) only when the status changes.
A failing game is not unpublished automatically. Failures in a row are counted (P6-BE-15):
`games.external_check_failures` goes up by one with each failed recheck and back to 0 with a `VALID` result
or a new address (an admin's check of the same address that fails keeps the count). From
`EXTERNAL_CHECK_ALERT_AFTER` (3) the admin game table can filter the game (`externalCheckFailing=true`) and,
for a published game, every staff address (settings group `email`) gets the "published external game is
failing" email after the commit, at most once per game and day (`dedupeKey`
`external-game-failing:{gameId}:{date}`). The admin panel also shows the saved status and reason, and the
audit log lists every change of status.

### Candidate external game sources from the owner

The owner supplied these on 2026-12-04 as places to get iframe games from, and on 2026-12-05 confirmed that
**permission to embed their games has been given for all of them** (the owner checked). The owner keeps the
proof (the email, licence or terms page) in case a game's rights are ever questioned. The technical
`Embedding` check above still runs automatically for every game URL an admin adds: if a page's headers
refuse framing, that game cannot be used.

| Source | Link the owner gave | Permission to embed |
|---|---|---|
| Gamezop — Sudoku Classic (one game page) | `https://www.gamezop.com/en/game/sudoku-classic/SJgx126Qc0H` | Confirmed by the owner, 2026-12-05 |
| Gamezop Business — embeddable HTML5 games | `https://business.gamezop.com/html5-games/` | Confirmed by the owner, 2026-12-05 |
| HTML5Games.com | `https://html5games.com/` | Confirmed by the owner, 2026-12-05 |
| MadKidGames — embeddable HTML5 games | `https://www.madkidgames.com/html5-games/14` | Confirmed by the owner, 2026-12-05 |
| MarketJS — iframe games | `https://www.marketjs.com/iframe-games/` | Confirmed by the owner, 2026-12-05 |

"Online Games.io" was on the owner's first list without a link; the owner dropped it on 2026-12-04.

An admin may put these sources' domains on the trusted external domains list. If a page does not allow
embedding, we do not use it — we never work around it.

## 13. Custom configuration (Method D)

Advanced settings live in `game_runtime_configs` and are edited with
`PUT /v1/admin/games/{gameId}/runtime-config`.

| Setting | Notes |
|---|---|
| Custom entry point | Stored on the build. Must exist in the build. |
| Runtime parameters | Key/value pairs added to the entry URL's query string, for every hosted game, by the player's frame builder (`buildGameUrl`, P2-FE-09) |
| Aspect ratio, orientation | Used by the game player |
| Fullscreen allowed | Controls the iframe permission |
| Browser capabilities | From an allowlist: `MOTION_SENSORS` (accelerometer, gyroscope), `MICROPHONE`, `CAMERA`, `CLIPBOARD_WRITE`. Gamepad and autoplay are always on; pointer lock is a base sandbox token; fullscreen follows "Fullscreen allowed" |
| Sandbox flags | From an allowlist: `allow-popups`, `allow-forms`. `allow-top-navigation` (and its variants), `allow-popups-to-escape-sandbox`, `allow-modals` and `allow-downloads` are never allowed |
| Extra security headers | Structured choices only (isolation on/off, extra CSP sources). No free-text header injection |
| External network allowlist | Hosts the game may contact. Becomes CSP `connect-src` |
| SDK capabilities | Which SDK features the game may use: `ADS_INTERSTITIAL`, `ADS_REWARDED`, `PROGRESS`, `LIFECYCLE` |
| Loading timeout | Seconds before the player shows the error state |

Every value is validated by a Zod schema. Unknown keys are refused.

## 14. Failures, retries, cancel, cleanup

| Situation | What happens |
|---|---|
| Storage, database or ClamAV temporarily down | The job throws and BullMQ retries with exponential backoff. The saved stage means no finished work is redone. |
| All retries used | Build is `FAILED` with `error_code` and a readable `error_message`: `SCAN_UNAVAILABLE` (ClamAV), `STORAGE_UNAVAILABLE` (storage), `PROCESSING_TIMEOUT` (the 60-minute limit) or `PROCESSING_ERROR` (anything else, such as the database or a full disk). The job stays in the failed set and is logged at `error`. A worker shutting down is not a failure: the build stays where it was and the job runs again. |
| Admin presses Retry | `POST …/retry` queues a `FAILED` build again while the quarantined upload still exists and the build was not deleted. Its work folder was deleted when it failed, so the job starts again at `DOWNLOAD` (resuming at the saved stage only helps a job BullMQ retries itself). |
| Invalid ZIP, missing entry point, unsupported build | `FAILED` with a clear reason. No retry until the admin changes something. |
| Unsafe content | `REJECTED`. Final. |
| Admin cancels | `POST …/cancel` sets `cancel_requested`. The job checks it between stages and between file batches, cleans up, and marks the build `FAILED` with `error_code = CANCELLED`. |
| Worker crashes mid-job | BullMQ marks the job stalled and runs it again. The job is idempotent. |
| Interrupted upload | The session stays open until `expiresAt`. The browser resumes with the parts list. After that, `cleanup-upload-sessions` (hourly) aborts the multipart upload, deletes what arrived and marks the session `EXPIRED`. |
| Build left `QUEUED` | The upload succeeded but its `process-build` job could not be added (Redis down). `requeue-stuck-builds` (every 5 minutes) queues it again once the build has been `QUEUED` for 5 minutes; a build that has a job keeps it. |
| Build left `SCANNING` or `PROCESSING` with no job | Redis lost its data while the build was being processed. The same sweep gives it `process-build` again once it has not changed for 90 minutes (longer than one try's 60-minute limit); the job resumes from the saved stage, or ends the build if an admin asked to stop it. A finished job is kept, not replaced, so a build whose tries all ended is not started over (P8-BE-13). |
| Two builds processed at once | Allowed. Each has its own temp folder and its own storage prefix. |
| Temp files | The work folder is deleted when the build ends `READY`, `FAILED` or `REJECTED` (cancel included). A run of the job on a build that has already ended removes any work folder a stopped run left behind, and the quarantined upload of a `READY` or `REJECTED` build. `cleanup-temp-files` (hourly) removes work folders untouched for 6 hours whose build is not waiting or being processed, in case a crash skipped that step. |
| Partly stored build | Its prefix is deleted when the build ends `FAILED`, `REJECTED` or cancelled. |
| Quarantined upload | Deleted when the build ends `READY` or `REJECTED`. Kept when it ends `FAILED`, so Retry can use it; `cleanup-upload-sessions` removes it once the session is past `expiresAt` (`sessionLifetimeHours`), as it removes any quarantine folder whose session is gone, cancelled or expired. A deleted build's upload goes with its files. |

Error codes used by builds: `INVALID_ARCHIVE`, `ARCHIVE_TOO_LARGE`, `TOO_MANY_FILES`, `ZIP_BOMB_SUSPECTED`,
`UNSAFE_PATH`, `UNSAFE_FILE_TYPE`, `MALWARE_DETECTED`, `SCAN_UNAVAILABLE`, `ENTRY_POINT_NOT_FOUND`,
`UNSUPPORTED_BUILD`, `STORAGE_UNAVAILABLE`, `CHECKSUM_MISMATCH`, `CANCELLED`, `PROCESSING_TIMEOUT`,
`PROCESSING_ERROR`.

## 15. What must be proven with real builds

Filled in during Phase 2 and closed on 2026-12-19. Two rows are **not verified**: no build exists for them,
and the owner chose to launch with the tested open-source samples
([decision 0038](../decisions/0038-owner-launch-answers.md) point 14). Do not tick a row without running a
real build end to end through the proxy.

| Engine / case | Uploaded | Processed | Previewed | Played on the game domain | Date | Notes |
|---|---|---|---|---|---|---|
| Unity WebGL, Brotli | Yes | Yes | Yes | Yes | 2026-12-15 | Open-source sample (decision 0023): the published build of `JohannesDeml/UnityWebGL-LoadingTest` (MIT), Unity 6 `6000.0.74f1`, WebGL 2, Brotli, no decompression fallback (`unitySamplePath()`, 8 files, a 2.9 MB `.wasm.br`). Detected as Unity WebGL from its loader, the `createUnityInstance` start-up and its framework file; the worker's pipeline test checks that `.wasm.br`, `.framework.js.br` and `.data.br` are stored with `Content-Encoding: br`, the type of what is inside and `no-transform`, the loader without encoding, and the memory hint (4 MB). Previewed in the admin panel and played on the game page: the sample's page marks its loading screen finished once `createUnityInstance` has started, so the browser decoded each file once and Unity ran it (the sample has no fallback: a file sent without the encoding, or twice compressed, stops it with an error). Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Desktop Firefox has no WebGL, where the test checks the player's "does not support WebGL 2" message and is skipped. CI passed all of it on 2026-12-15 (commit cf021d3) |
| Unity WebGL, Gzip | Yes | Yes | Yes | Yes | 2026-12-15 | Re-packed from the open-source Unity 6 Brotli sample (decision 0023): its three `.br` files decompressed (checked against pinned hashes) and written as `.gz` (gzip), with `index.html` loading the new names; **not a Unity export**. Detected as Unity WebGL with the same evidence; the worker's pipeline test checks that `.wasm.gz`, `.framework.js.gz` and `.data.gz` are stored with `Content-Encoding: gzip`, the type of what is inside and `no-transform` and the memory hint (5 MB). Previewed in the admin panel and played on the game page until `createUnityInstance` has started, with each `.gz` file served `Content-Encoding: gzip` and no loader warning about streaming or compressed data, in Desktop Chromium and WebKit and Phone Chromium and WebKit (headless Firefox: the "WebGL 2" message, skipped). A Unity export in this mode is still welcome from the owner |
| Unity WebGL, uncompressed | Yes | Yes | Yes | Yes | 2026-12-15 | Re-packed from the open-source Unity 6 Brotli sample (decision 0023): its three `.br` files decompressed (checked against pinned hashes) and written with no suffix, with `index.html` loading the new names; **not a Unity export**. Detected as Unity WebGL with the same evidence; the worker's pipeline test checks that `.wasm`, `.framework.js` and `.data` are stored with their own types (`application/wasm` for streaming compilation), no encoding and the immutable cache rule and the memory hint (15 MB). Previewed in the admin panel and played on the game page until `createUnityInstance` has started, with no `Content-Encoding` and no loader warning about streaming or compressed data, in Desktop Chromium and WebKit and Phone Chromium and WebKit (headless Firefox: the "WebGL 2" message, skipped). A Unity export in this mode is still welcome from the owner |
| Unity WebGL, decompression fallback (`.unityweb`) | — | — | — | — | 2026-12-19 | Not verified: no build; the owner chose to launch with the open-source samples (decision 0038 point 14). No open-source build exists in this mode and one cannot be re-packed (its loader carries Unity's own decompressor). Detection and headers are implemented and unit-tested only. If the owner sends a build later, it is tested like the Brotli one |
| Phaser | Yes | Yes | Yes | Yes | 2026-12-12 | Our Phaser 4 examples (P2-FE-12). `example-phaser-sdk.zip`: uploaded in the admin panel, processed (ClamAV included), detected as Phaser, previewed through the game host (scenario 13) and played on the public game page in Desktop Chromium, Firefox and WebKit and Phone Chromium and WebKit (`tests/e2e/real-builds/game-page.spec.ts`). Both Phaser examples: status, engine, entry point and every file's stored headers in the worker's pipeline test |
| HTML5 Canvas | Yes | Yes | Yes | Yes | 2026-12-12 | Our Canvas examples (P2-FE-12). `example-canvas-plain.zip` previewed through the game host (scenario 14); `example-canvas-sdk.zip` and `example-canvas-plain.zip` played on the public game page in the five browser projects, with SDK progress, the time limit and fullscreen (`tests/e2e/real-builds/game-page.spec.ts`). Both: status, engine, entry point and every file's stored headers in the worker's pipeline test |
| Godot Web | Yes | Yes | Yes | Yes | 2026-12-14 | Open-source sample (decision 0023): the official Godot "Pong" demo (MIT), exported by the Godot 4.8 editor with the single-threaded web template (`godotSamplePath()`, 9 files, a 32 MB `index.wasm`). Detected as Godot from `index.pck`, the `new Engine(` start-up and the `.wasm` beside the pack; stored headers checked per file in the worker's pipeline test. Previewed in the admin panel and played on the game page (the engine prints its version, its loading screen goes, its canvas shows) in Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Desktop Firefox has no WebGL (in the development sandbox and in CI), so there the test checks the player's "does not support WebGL" message and is skipped. CI passed all of it on 2026-12-14 (`tests/e2e/real-builds/`) |
| Construct | — | — | — | — | 2026-12-19 | Not verified: no build; the owner chose to launch with the open-source samples (decision 0038 point 14). Construct's runtime is not open source and an export needs the Construct editor, so no open-source sample exists (decision 0023). Detection is implemented and unit-tested only. If the owner sends a build later, it is tested like the others |
| PlayCanvas | Yes | Yes | Yes | Yes | 2026-12-14 | Open-source sample (decision 0023): `sample-playcanvas-orbs.zip`, our small game on the PlayCanvas engine 2.24.4 (MIT) from npm, not an editor export. Detected as PlayCanvas from `lib/playcanvas.min.js`; headers per file in the worker's pipeline test. Previewed and played (it draws more than 30 frames) in Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Desktop Firefox has no WebGL (in the development sandbox and in CI), so there the test checks the player's "does not support WebGL" message and is skipped. CI passed all of it on 2026-12-14 |
| Three.js | Yes | Yes | Yes | Yes | 2026-12-14 | Open-source sample (decision 0023): `sample-threejs-cubes.zip`, our small game on Three.js 0.187.0 (MIT) from npm, as ES modules. Detected as Three.js from the file name, the licence banner in `lib/three.core.js` and `new THREE.WebGLRenderer(` in `game.js`; headers per file in the worker's pipeline test. Previewed and played (more than 30 frames) in Desktop Chromium and WebKit and Phone Chromium and WebKit; headless Desktop Firefox has no WebGL (in the development sandbox and in CI), so there the test checks the player's "does not support WebGL" message and is skipped. CI passed all of it on 2026-12-14 |
| Cross-origin isolation (threads and shared memory) | Yes | Yes | — | Yes | 2026-12-19 | Our threaded test game (`sample-threaded-worker.zip`, P8-FE-12): uploaded and made live in the admin panel, processed by the worker, the option saved on or off through the admin API (which queues `apply-build-headers`), published, and played on the public game page in Desktop Chromium, Firefox and WebKit and Phone Chromium and WebKit (`tests/e2e/real-builds/cross-origin-isolation.spec.ts`). On: the page and the game are isolated and the worker answers through shared memory. Not previewed: the admin preview is not isolated (FE-0035). A real threaded Unity or Godot export has not been tried |
| External iframe URL | — | Checked | — | Loaded | 2026-12-14 | A MarketJS demo game (`cdn-factory.marketjs.com`, scenario 15, runs only in CI, decision 0022). In CI the API's real check passes (address, page answers, embedding allowed), the game is published and the website's frame loads the game's own page (its title and canvas) through the trusted-domain CSP, in all five browser projects. Not proven: that this game's own script starts inside a frame on our test site; it leaves its canvas unsized there, which is the game site's choice. Nothing is uploaded or previewed for an external game |
