# Storage

How Zappyo stores and serves files: game builds, images and uploads waiting to be checked. Files live in
**Garage**, a self-hosted server that speaks the Amazon S3 protocol
([decision 0004](../decisions/0004-garage-storage-with-keys-only.md)).

> **Status (checked against the code at the final docs pass, P8-BE-14, 2026-12-17):** built and tested.
> The package `@zappyo/storage` (P1-BE-22); the game and media flows on it (Phase 2): browser uploads to
> quarantine, build processing into `zappyo-games`, media variants in `zappyo-media` and the cleanup jobs;
> the submission files (Phase 6); the daily storage measure (Phase 7); production storage set up by the
> `migrate` image (BE-0036) and the backups of decision 0033 (rehearsed locally by `pnpm backup:check`; the
> restore onto a clean server is **blocked** on staging, P8-BE-11).

## Storage architecture note (owner's rule)

This note comes from the owner. Everything else in this file must agree with it.

We use **Garage** (S3-compatible object storage) for **all** files and folders: game builds, images and
every other kind of media.

| # | Rule | How we meet it |
|---|---|---|
| 1 | The storage endpoint, domain and credentials are managed through **environment variables**. | The variable table below. Nothing about the storage location is written in code or in the database. |
| 2 | The database stores **only the object key (path)** — never a complete storage URL. | Every file column holds a key such as `media/2026/12/{assetId}/w640.webp`. See section 3. |
| 3 | File URLs are **generated at read time** from the key and the storage configuration. | The `publicUrls.*` and `sign*` functions in section 4 are the only places that build a URL. |
| 4 | The storage code is **modular**, so another S3-compatible provider can replace Garage with minimal code changes. | Only `packages/storage` talks to storage and only it imports the S3 client. See section 1. |
| 5 | A future migration needs only: new environment variables, minor code changes if the provider requires them, and copying the existing files across. | The migration steps in section 8. |

**Goal: no vendor lock-in.** Moving to another storage service must never require changing existing database
records.

### Environment variables for storage

| Variable | What it holds | Example (local development) |
|---|---|---|
| `STORAGE_ENDPOINT` | Address of the S3-compatible API | `http://localhost:3900` |
| `STORAGE_PUBLIC_ENDPOINT` | Address browsers use for signed upload URLs; differs from `STORAGE_ENDPOINT` when the API reaches storage on an internal address (Docker, production). Optional: empty means the same as `STORAGE_ENDPOINT`. Every signed URL carries it (P2-BE-05); production uses the upload host of [../deployment.md](../deployment.md) section 4 | `http://localhost:3900` |
| `STORAGE_REGION` | Region name the provider expects | `garage` |
| `STORAGE_ACCESS_KEY_ID` | Access key id. In production the API, the worker and the backup container each get their own key (`STORAGE_API_*`, `STORAGE_WORKER_*`, `STORAGE_BACKUP_*` in the environment file); the proxy needs none (section 2) | — |
| `STORAGE_SECRET_ACCESS_KEY` | Secret for that key. Never committed, never logged | — |
| `STORAGE_FORCE_PATH_STYLE` | `true` for Garage and most self-hosted stores; `false` for providers that use bucket subdomains | `true` |
| `STORAGE_BUCKET_QUARANTINE` | Bucket for uploads waiting to be checked | `zappyo-quarantine` |
| `STORAGE_BUCKET_GAMES` | Bucket for processed game builds | `zappyo-games` |
| `STORAGE_BUCKET_MEDIA` | Bucket for images and other media | `zappyo-media` |
| `STORAGE_MEDIA_PUBLIC_BASE_URL` | Public base URL that media keys are joined to | `http://localhost:8080` |
| `STORAGE_UPLOAD_TEST_ORIGINS` | Local and CI only, read by `pnpm storage:bootstrap`: comma-separated browser origins added to the quarantine CORS rule, for the browser tests' own admin origin (3101) and website origin (3100, the developer submission form, Phase 6), and the end-to-end scenarios' website (3102, scenarios 16 and 17). Never set in production | `http://localhost:3101,http://localhost:3100,http://localhost:3102` |
| `GAME_DOMAIN` | Domain that game subdomains are built on (may include a port locally). Production: `zappyo.games` ([decision 0039](../decisions/0039-game-hosts-one-label-under-zappyo-games.md)) | `games.localhost:8080` |
| `GAME_DOMAIN_PROTOCOL` | `https` in production, `http` locally | `http` |
| `GAME_KEY_PREFIX` | Read by the API only: the first letter of every new game key and submission preview key, so a game host shows its stack. `g` in production, `s` on staging ([decision 0039](../decisions/0039-game-hosts-one-label-under-zappyo-games.md)) | `g` (the default) |

All of them are listed in `.env.example`, validated at startup, and read only by the config module. The
admin panel also reads `STORAGE_ENDPOINT`, `STORAGE_PUBLIC_ENDPOINT` and `STORAGE_MEDIA_PUBLIC_BASE_URL`,
but keeps only their origins, for its content security policy (`apps/admin/lib/env.ts`); it never reads a
storage key. The website does the same for its developer pages (`STORAGE_UPLOAD_ORIGIN`, else those two;
`apps/web/lib/config.ts`, decision 0028 section 8).

### How a URL is made

```text
Database row            key = "media/2026/12/018f…/w640.webp"
Environment             STORAGE_MEDIA_PUBLIC_BASE_URL = "https://assets.zappyo.games"
publicUrls.media(key) → "https://assets.zappyo.games/media/2026/12/018f…/w640.webp"
```

If the storage provider or the public domain changes, only the environment value changes. The row stays as
it is, and every URL the API returns is correct again on the next request.

### What is forbidden

- A full URL (anything starting with `http://` or `https://`) saved in a column that refers to one of our
  stored files. External links that are not our files — a developer's website, an external game URL — are
  normal URL columns and are not affected by this rule.
- Building a storage URL by hand in a service, a job, the website or the admin panel. They receive ready-made
  URLs from the API.
- Reading `STORAGE_*` variables outside the config module, or importing `@aws-sdk/client-s3` outside
  `packages/storage`.
- Using a feature that only one provider has, without hiding it inside `packages/storage` and writing down
  the fallback.

## 1. Rules

1. **One door.** Only `packages/storage` talks to Garage. Only it imports `@aws-sdk/client-s3`.
2. **Keys, not URLs.** The database stores storage keys. A URL is built at the last moment from the key and a
   base URL from the environment. Moving to another S3-compatible provider later is a config change plus one
   file copy.
3. **Keys are built by functions,** never typed by hand in a service or job.
4. **File bytes never pass through the API.** Browsers upload with signed URLs. The worker moves files. The
   one exception is a server-side copy: when a media upload completes, the API asks Garage to copy the
   file from quarantine to `media/…/original.<ext>`; the bytes stay inside Garage.
5. **Buckets are private.** Nothing is public in Garage itself. The proxy decides what the outside world can
   read.

## 2. Buckets

| Bucket | Holds | Who writes | Who reads | Public? |
|---|---|---|---|---|
| `zappyo-quarantine` | Uploads that have not passed checks yet; submission files | Browsers (signed URLs), worker | Worker only | Never |
| `zappyo-games` | Processed, immutable game builds | Worker only | The proxy, for the game domain | Only through the proxy on `{gameKey}.<GAME_DOMAIN>` |
| `zappyo-media` | Images and other trusted media, with their variants | The API (the `original.<ext>` copy from quarantine), then the worker (variants) | The proxy, for the assets host | Only through the proxy on the assets host |

Bucket names come from environment variables (`STORAGE_BUCKET_QUARANTINE`, `STORAGE_BUCKET_GAMES`,
`STORAGE_BUCKET_MEDIA`) with the names above as defaults.

Each app has its own access key. Garage grants rights per bucket (read, write, owner), not per operation, so
the keys are granted what the buckets allow and the code limits itself to the operations below
([BE-0036](./decisions/BE-0036-the-migrate-image-prepares-storage-and-the-database.md)):

| Key | Used by | Granted | What the code does with it |
|---|---|---|---|
| API key (`STORAGE_API_*`) | `apps/api` | Read and write on the three buckets; owner on none | Start, sign and complete multipart uploads in quarantine; sign uploads; `head`, list, delete and copy in quarantine; write in media (the `original.<ext>` copy); delete a game's files forever |
| Worker key (`STORAGE_WORKER_*`) | `apps/worker` | Read and write on the three buckets; owner on none | Read and delete in quarantine; read, write and delete in games and media |
| No key | Reverse proxy | — | Reads games and media through Garage's web endpoint, which needs no key (decision 0021) |

No standing key is owner of a bucket, so none can change a bucket's settings, CORS or website access.

**Local development and CI** use one key for all three buckets, so `.env` needs only one
`STORAGE_ACCESS_KEY_ID`. `pnpm storage:bootstrap` (code in `infrastructure/migrate/src/garage/`) prepares a fresh Garage
through its admin API: it gives the node a storage role, creates the three buckets, imports the key from
`.env` and lets it read, write and configure the buckets. It checks each step first, so it is safe to run
again. `GARAGE_ADMIN_URL` and `GARAGE_ADMIN_TOKEN` are used only by this script and never by the apps.
In production the `migrate` image does the same on every deploy (`setup`, BE-0036): it imports the two app
keys from the environment file with the grants above, and writes the quarantine CORS rule for the
production origins with a temporary owner key that it deletes afterwards (see
[../deployment.md](../deployment.md) section 3). The Garage code is in `infrastructure/migrate/src/garage/`.

## 3. Key layout

```text
zappyo-quarantine/
├── uploads/{uploadSessionId}/
│   ├── archive.zip                         ZIP uploads (admin builds and submission game ZIPs)
│   └── files/<relative path>               Folder uploads and single files (a submission image is
│                                           files/original)
└── submissions/{submissionId}/
    └── images/{fileId}.webp                The checked WebP copy of a submitted icon or screenshot
                                            (P6-BE-06), served only through the admin API

zappyo-games/
├── games/{gameKey}/builds/{buildId}/<original relative path>
├── submissions/{submissionId}/builds/{previewBuildId}/<original relative path>
│                                           A submission's private preview build (P6-BE-06). Served
│                                           only on a preview host after the preview check names it.
└── manifests/{buildId}.json                File list with sizes and checksums. Never served.

zappyo-media/
└── media/{yyyy}/{mm}/{assetId}/
    ├── original.<ext>                      Kept for re-processing. Never served. The API copies it here
    │                                       from quarantine when a media upload completes; the
    │                                       extension comes from the declared type, never the file name.
    ├── w320.webp   w320.avif
    ├── w640.webp   w640.avif
    └── w1280.webp  w1280.avif               An image narrower than 320 px gets one variant,
                                            w{its own width}, instead.
```

- `{gameKey}` is the permanent random key of the game. `{buildId}`, `{assetId}`, `{uploadSessionId}` are UUIDs.
- `<original relative path>` is the path inside the uploaded build, after the safety checks. It is never
  changed, so the game's own relative links keep working.
- File names from users never become keys in `zappyo-media`. Variants have fixed names.

## 4. The storage package interface

These are the functions `@zappyo/storage` exposes. Other code never calls the S3 SDK.

| Function | Purpose |
|---|---|
| `storageKeys.uploadArchive(uploadSessionId)` | Key of an uploaded ZIP |
| `storageKeys.uploadFile(uploadSessionId, relativePath)` | Key of one file of a folder upload |
| `storageKeys.uploadFilesPrefix(uploadSessionId)` | Prefix of a folder upload's files |
| `storageKeys.uploadPrefix(uploadSessionId)` | Prefix of everything of one upload (for cleanup) |
| `storageKeys.buildFile(gameKey, buildId, relativePath)` | Key of one file of a build |
| `storageKeys.buildPrefix(gameKey, buildId)` | Prefix of a whole build |
| `storageKeys.gamePrefix(gameKey)` | Prefix of every build of a game (for "Delete forever") |
| `storageKeys.buildManifest(buildId)` | Key of a build's manifest |
| `storageKeys.mediaVariant(assetId, createdAt, variant, ext)` | Key of one media variant (`original`, or `w` and a width) |
| `storageKeys.mediaPrefix(assetId, createdAt)` | Prefix of every file of one asset |
| `startMultipartUpload(bucket, key, options)` | Begin a multipart upload; returns the upload id |
| `signUploadPart(bucket, key, uploadId, partNumber, expiresInSeconds)` | Signed URL for one part |
| `listUploadedParts(bucket, key, uploadId)` | Parts that already arrived (for resume) |
| `completeMultipartUpload(bucket, key, uploadId, parts)` | Finish; returns size and ETag |
| `abortMultipartUpload(bucket, key, uploadId)` | Cancel and free the parts |
| `signPutObject(bucket, key, options)` | Signed URL to upload one small file |
| `signGetObject(bucket, key, expiresInSeconds)` | Signed URL to download one private file (admin downloads a quarantined file for review) |
| `putObject(bucket, key, body, headers)` | Store a file with its headers |
| `getObjectStream(bucket, key)` | Read a file as a stream |
| `headObject(bucket, key)` | Size, ETag and headers, or `null` if missing |
| `copyObject(source, target, headers?)` | Copy; optionally replace the stored headers |
| `deleteObject(bucket, key)` | Delete one file |
| `deletePrefix(bucket, prefix)` | Delete everything under a prefix, in batches |
| `listObjects(bucket, prefix)` | Async iterator over keys and sizes |
| `publicUrls.gameEntry(gameKey, buildId, entryPoint)` | The published URL of a build's entry point |
| `publicUrls.gamePreview(gameKey, buildId, entryPoint, token)` | The preview-host URL, with the API's preview token |
| `publicUrls.media(key)` | The assets-host URL of a media variant |
| `checkStorageHealth()` | Used by `/health/ready` |

Rules for the package:

- Every function takes and returns plain typed values. It throws a typed `StorageError` with a `code`
  (`NOT_FOUND`, `UNAVAILABLE`, `ACCESS_DENIED`). Callers decide whether to retry.
- The client is created once from config (`STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY_ID`,
  `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_FORCE_PATH_STYLE`). The `publicUrls.*` functions read
  `STORAGE_MEDIA_PUBLIC_BASE_URL`, `GAME_DOMAIN` and `GAME_DOMAIN_PROTOCOL` from the same config.
- The package uses only standard S3 operations, so it works with any S3-compatible provider. Anything
  provider-specific stays inside the package, behind the functions above.
- Uploads and downloads are streamed. A whole game file is never held in memory.
- Signed URLs are short-lived (15 minutes for upload parts by default) and allow exactly one action on one key.
- The package is tested against a real Garage container, not a mock ([testing.md](./testing.md)).

How it is built (`packages/storage/src/`):

| Piece | File |
|---|---|
| `parseStorageConfig(env)` (throws naming every bad variable) and `checkStorageConfig(env)` (returns the problems, so the API config reports them with its own) | `config.ts` |
| `storageKeys.*` and `checkRelativePath()`. Ids must be lowercase UUIDs; a game key 4 to 32 lowercase letters and digits (no `-`, so it never looks like `preview-…`); paths follow the "Path sanity" limits of [game-pipeline.md](./game-pipeline.md) section 6 | `keys.ts` |
| `createPublicUrls(config)`: each path part is percent-encoded; `media()` accepts only `media/…` keys | `public-urls.ts` |
| `createStorage(config)` returns every function of the table above plus `close()`. Buckets are named by role (`'quarantine'`, `'games'`, `'media'`) | `storage.ts` |
| `StorageError` with `NOT_FOUND`, `UNAVAILABLE`, `ACCESS_DENIED`, and `INVALID_KEY` for a key that breaks the key rules | `errors.ts` |

- Every key and prefix is checked again inside each function: `..`, `.`, empty parts, backslashes, control
  characters and absolute paths are refused. A prefix must end with `/` (`deletePrefix` refuses anything
  else, so it can never empty a bucket); `listObjects` also accepts `''` for a whole bucket.
- The S3 client sends checksums only where S3 requires them (`requestChecksumCalculation: 'WHEN_REQUIRED'`):
  the newer default checksums are not supported by every S3-compatible service, and a signed URL must not
  include a checksum the browser cannot know in advance.
- `putObject` with a stream uploads in 8 MiB parts (`@aws-sdk/lib-storage`), so the length need not be
  known and the file is never held in memory. `completeMultipartUpload` returns the size from a `head`.
- `signPutObject` signs the `Content-Type` (and `Content-Length`, when given): an upload with another type
  is refused (`403`).
- `checkStorageHealth()` sends `HeadBucket` to the three buckets with a 2-second limit.
- Guard: `packages/storage/test/file-columns.test.ts` reads the Prisma schema and fails when a column name
  ends in `url`, `uri`, `href` or `link`, unless it is listed there as an external link with a reason. Listed
  so far: `Game.externalUrl` (an external game, Method C). The schema is a Turbo input of the storage
  package's `test` task, so the guard reruns whenever the schema changes.

## 5. Headers stored with each object

The worker decides the headers once, when it stores a file. The proxy sends them as they are.

| Header | Game files | Media files |
|---|---|---|
| `Content-Type` | From our extension map ([game-pipeline.md](./game-pipeline.md)) | From the variant format (`image/webp`, `image/avif`) |
| `Content-Encoding` | `br` or `gzip` for pre-compressed files; otherwise not set | Not set |
| `Cache-Control` | `public, max-age=31536000, immutable` (plus `no-transform` when pre-compressed); HTML documents get `public, max-age=60` | `public, max-age=31536000, immutable` |
| Isolation headers | `Cross-Origin-Resource-Policy` and `Cross-Origin-Embedder-Policy` only for builds with cross-origin isolation on | Not set |
| Custom metadata | `checksum-sha256` | `checksum-sha256` |

Changing stored headers later (for example turning isolation on) is done by the `apply-build-headers` job,
which copies each object onto itself with new headers.

**Checked against Garage v2.6.0 (P1-BE-22, integration tests):**

- On put, Garage keeps `Content-Type`, `Content-Encoding`, `Cache-Control` and custom metadata
  (`x-amz-meta-*`), and returns them on `head` and `get`.
- A copy without new headers (`MetadataDirective: COPY`) keeps all of them. A copy with new headers
  (`REPLACE`), including a copy of an object onto itself, replaces all of them: a header that is not given
  again (for example `Content-Encoding`) is gone. So `apply-build-headers` must always send the full set.
- **Gap:** the isolation headers (`Cross-Origin-Resource-Policy`, `Cross-Origin-Embedder-Policy`) are not
  object headers in S3 or Garage; only the standard ones above (plus `Content-Disposition`,
  `Content-Language`, `Expires`) and metadata can be stored. The proxy therefore sets the isolation headers
  itself: every file of an isolated build is stored with the metadata `isolation: on`
  (`x-amz-meta-isolation`), from which the proxy adds CORP and COEP; on pages, the game-origin check can
  add COOP and COEP too (decided in P2-PL-03, [infrastructure/proxy/README.md](../../infrastructure/proxy/README.md)).

## 6. How the proxy serves files

```text
Browser ──► Cloudflare ──► reverse proxy ──► Garage
```

| Host | Request path | Storage object |
|---|---|---|
| `{gameKey}.<GAME_DOMAIN>` | `/{buildId}/<path>` | `zappyo-games` → `games/{gameKey}/builds/{buildId}/<path>` |
| `preview-{gameKey}.<GAME_DOMAIN>` | `/{token}/{buildId}/<path>` | Same object, after the preview token check |
| `preview-{previewKey}.<GAME_DOMAIN>` | `/{token}/{previewBuildId}/<path>` | `zappyo-games` → `submissions/{submissionId}/builds/{previewBuildId}/<path>`, after the preview check (a token of kind `submission`) |
| Assets host | `/media/…` | `zappyo-media` → `media/…` |

- On a game host the proxy takes `{gameKey}` from the host name and builds the key itself. A request can never
  name another game's files or a path outside `games/…`, so a game host can never reach `submissions/…`.
- On a preview host the folder comes from the preview check's `X-Zappyo-Preview-Prefix` (P6-BE-09). The proxy
  accepts only `games/{the host's key}/builds/{the URL's build id}` or
  `submissions/{uuid}/builds/{the URL's build id}`; anything else serves nothing (`404`).
- `uploads/…` and every quarantine object are never reachable through the proxy; submission images reach the
  admin panel only through `GET /v1/admin/submissions/{id}/files/{fileId}/image`, and downloads through a
  five-minute signed URL (`…/download`).
- Only `GET` and `HEAD` are allowed. Directory listing is off. A path that ends in `/` serves nothing.
- The proxy does not compress responses on the game domain; the stored `Content-Encoding` is passed through.
- HTML documents go through `game-origin-check` (gate plus per-game headers). Other files do not.
- `manifests/…` and `original.*` are never reachable.
- Range requests are supported for large media and data files.
- The exact proxy configuration lives in `infrastructure/proxy/` (its README holds the contract of the API
  checks) and is described in [../deployment.md](../deployment.md). The proxy reads the files through
  Garage's web endpoint, which serves only the games and media buckets and is never published
  ([decision 0021](../decisions/0021-proxy-reads-files-through-the-garage-web-endpoint.md)).

## 7. Local development

Garage runs in Docker on port 3900 with the same three buckets, created by `pnpm storage:bootstrap`
(`infrastructure/migrate/src/garage/`). The bootstrap also turns on website access for the games and media buckets and
gives the quarantine bucket its CORS rule (`PUT` from `ADMIN_ORIGIN`, `WEB_ORIGIN` and the browser-test
origins in `STORAGE_UPLOAD_TEST_ORIGINS`, `ETag` exposed). The
local proxy (`infrastructure/proxy/`, port 8080) serves `{gameKey}.games.localhost` game hosts, preview
hosts and `/media/` from Garage's web endpoint ([decision 0021](../decisions/0021-proxy-reads-files-through-the-garage-web-endpoint.md)),
so per-game origins behave like production. See [../getting-started.md](../getting-started.md).

## 8. Moving to another storage provider later

The target can be Amazon S3, Cloudflare R2, Backblaze B2, another Garage cluster or any other S3-compatible
service. Because the database holds only keys and all access goes through one package, the move is:

1. **Create the buckets** at the new provider, with the same names or new names.
2. **Copy every object with its headers** (`Content-Type`, `Content-Encoding`, `Cache-Control`, custom
   metadata) in one sync run. Keys stay exactly the same.
3. **Check the copy:** object count and checksums match the build manifests.
4. **Update the environment variables:** `STORAGE_ENDPOINT`, `STORAGE_REGION`, the access keys,
   `STORAGE_FORCE_PATH_STYLE`, and the bucket names if they changed. Update
   `STORAGE_MEDIA_PUBLIC_BASE_URL` and `GAME_DOMAIN` only if the public addresses change too.
5. **Point the proxy (or the CDN) at the new origin** and restart the apps.
6. **Run the storage tests and the game header test** against the new provider, then keep the old storage
   read-only for a while as a fallback before deleting it.

**What does not change:** no database migration and no edit to any existing row. Keys are the same before
and after.

**Minor code changes that a new provider may need** — all of them inside `packages/storage`:

| Possible difference | Where it is handled |
|---|---|
| Path-style or bucket-subdomain addressing | `STORAGE_FORCE_PATH_STYLE` (configuration only) |
| Multipart limits (minimum part size, maximum number of parts) | Constants in the package |
| Which headers and metadata survive a copy | `copyObject` and the `apply-build-headers` job |
| Signed-URL details (maximum lifetime, signature version) | The `sign*` functions |
| Listing behaviour and page size | `listObjects` and `deletePrefix` |

Anything that would break this — a URL stored in the database, an S3 call outside the package, a
provider-only feature used directly — is a bug.

## 9. Backups

The games exist only in Garage, so it must be backed up.

| Data | Backup |
|---|---|
| `zappyo-games` and `zappyo-media` | Daily `rclone sync --metadata` into the backup store, with changed or removed files kept under `deleted/<date>`, by the backup container with its own key (read and write on these two buckets only), at 03:15 UTC ([decision 0033](../decisions/0033-backups-from-one-container.md), [../deployment.md](../deployment.md) section 11). The off-server store is the owner's choice and not chosen yet. |
| `zappyo-quarantine` | Not backed up. It holds temporary files only. |
| Garage metadata and layout | Not copied. A restore starts an empty Garage and runs the `migrate` step, which makes the layout, buckets, keys and website access again; each object's own metadata (its stored headers) travels with it (`--metadata`), which `pnpm backup:check` checks |

A restore must be tried at least once before launch: restore one game's builds to a clean Garage and play it.
`pnpm backup:check` does this on one machine (a stack with a published game is backed up, removed and
restored into a new one, and checked); the restore onto a clean server is **blocked** on staging (P8-BE-11).
The runbook is "Restore a backup" in [../runbooks.md](../runbooks.md).

## 10. Housekeeping

| Job | What it removes |
|---|---|
| `cleanup-upload-sessions` | Hourly. Expired open sessions: their multipart parts (aborted) and what arrived. Quarantine folders `uploads/{sessionId}/` nothing will read again: the session is gone, cancelled or expired, or completed past `expiresAt` with no build waiting or being processed. A completed submission upload without a build is left alone. **Built** (P2-BE-23; submission exemption P6-BE-05). |
| `expire-submissions` | Hourly. A submission that expires (decision 0028 section 1): its uploads (open ones aborted), `uploads/{sessionId}/` of each session, and `submissions/{submissionId}/` in quarantine and in `zappyo-games`. **Built** (P6-BE-04). |
| `purge-submission-files` | Daily. The same files of a `REJECTED` submission after `rejectedRetentionDays`, and anything an `EXPIRED` one still has; never a converted submission. **Built** (P6-BE-16). |
| Conversion (`POST …/convert`) | After the commit, once the images are copied to `zappyo-media` as originals: `submissions/{submissionId}/` in both buckets and the images' uploads. The ZIP upload stays for the new game's `process-build`, which deletes it when it ends. **Built** (P6-BE-11). |
| `delete-build-files` | A deleted build's prefix `games/{gameKey}/builds/{buildId}/`, its manifest and its quarantine upload; never the live build's. A failed or rejected build's stored files are deleted by `process-build` when it ends. **Built** (P2-BE-23). |
| `delete-game-files` | A game deleted forever: its whole prefix `games/{gameKey}/` and each build's manifest, once the game row is gone; its uploads are then removed by `cleanup-upload-sessions`. **Built** (P2-BE-29, [BE-0012](./decisions/BE-0012-delete-forever-queues-the-file-job-first.md)). |
| `purge-inactive-builds` | Daily. Starts `delete-build-files` for inactive builds beyond the retention settings (settings group `games`). **Built** (P2-BE-23). |
| `cleanup-temp-files` | Hourly. Work folders on the worker's own disk left by a crash (not storage). **Built** (P2-BE-23). |
| `delete-media-files` | Variants of hard-deleted media assets. **Built** (P2-BE-07). |

`apply-build-headers` (P2-BE-23) removes nothing: it copies each file of a build onto itself with the full
header set (section 5), from the type and encoding in the manifest, keeping `checksum-sha256`.

Storage use per bucket is measured daily by `measure-storage-usage` and shown by
`GET /v1/admin/system/storage-usage` and the dashboard's storage part. **Built** (P7-BE-08).
