# Storage

How Zappyo stores and serves files: game builds, images and uploads waiting to be checked. Files live in
**Garage**, a self-hosted server that speaks the Amazon S3 protocol
([decision 0004](../decisions/0004-garage-storage-with-keys-only.md)).

> **Status:** planned. The storage package is built in Phase 1; game and media flows in Phase 2.

## 1. Rules

1. **One door.** Only `packages/storage` talks to Garage. Only it imports `@aws-sdk/client-s3`.
2. **Keys, not URLs.** The database stores storage keys. A URL is built at the last moment from the key and a
   configured base URL. Moving to Amazon S3 later is a config change plus one file copy.
3. **Keys are built by functions,** never typed by hand in a service or job.
4. **File bytes never pass through the API.** Browsers upload with signed URLs. The worker moves files.
5. **Buckets are private.** Nothing is public in Garage itself. The proxy decides what the outside world can
   read.

## 2. Buckets

| Bucket | Holds | Who writes | Who reads | Public? |
|---|---|---|---|---|
| `zappyo-quarantine` | Uploads that have not passed checks yet; submission files | Browsers (signed URLs), worker | Worker only | Never |
| `zappyo-games` | Processed, immutable game builds | Worker only | The proxy, for the game domain | Only through the proxy on `{gameKey}.<GAME_DOMAIN>` |
| `zappyo-media` | Images and other trusted media, with their variants | Worker only | The proxy, for the assets host | Only through the proxy on the assets host |

Bucket names come from environment variables (`STORAGE_BUCKET_QUARANTINE`, `STORAGE_BUCKET_GAMES`,
`STORAGE_BUCKET_MEDIA`) with the names above as defaults.

Access keys follow least privilege:

| Key | Used by | May do |
|---|---|---|
| API key | `apps/api` | Start, sign and complete multipart uploads in quarantine; sign uploads; `head` objects. No reads of game or media content. |
| Worker key | `apps/worker` | Read and delete in quarantine; read, write and delete in games and media |
| Proxy key | Reverse proxy | Read-only on games and media |

## 3. Key layout

```text
zappyo-quarantine/
└── uploads/{uploadSessionId}/
    ├── archive.zip                         ZIP uploads
    └── files/<relative path>               Folder uploads and single files

zappyo-games/
├── games/{gameKey}/builds/{buildId}/<original relative path>
└── manifests/{buildId}.json                File list with sizes and checksums. Never served.

zappyo-media/
└── media/{yyyy}/{mm}/{assetId}/
    ├── original.<ext>                      Kept for re-processing. Never served.
    ├── w320.webp   w320.avif
    ├── w640.webp   w640.avif
    └── w1280.webp  w1280.avif
```

- `{gameKey}` is the permanent random key of the game. `{buildId}`, `{assetId}`, `{uploadSessionId}` are UUIDs.
- `<original relative path>` is the path inside the uploaded build, after the safety checks. It is never
  changed, so the game's own relative links keep working.
- File names from users never become keys in `zappyo-media`. Variants have fixed names.

## 4. The storage package interface

These are the functions `@zappyo/storage` exposes. Other code never calls the S3 SDK.

| Function | Purpose |
|---|---|
| `keys.uploadArchive(uploadSessionId)` | Key of an uploaded ZIP |
| `keys.uploadFile(uploadSessionId, relativePath)` | Key of one file of a folder upload |
| `keys.buildFile(gameKey, buildId, relativePath)` | Key of one file of a build |
| `keys.buildPrefix(gameKey, buildId)` | Prefix of a whole build |
| `keys.buildManifest(buildId)` | Key of a build's manifest |
| `keys.mediaVariant(assetId, createdAt, variant, ext)` | Key of one media variant |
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
| `publicUrls.gamePreview(gameKey, buildId, entryPoint)` | The preview-host URL (the token is added by the API) |
| `publicUrls.media(key)` | The assets-host URL of a media variant |
| `checkStorageHealth()` | Used by `/health/ready` |

Rules for the package:

- Every function takes and returns plain typed values. It throws a typed `StorageError` with a `code`
  (`NOT_FOUND`, `UNAVAILABLE`, `ACCESS_DENIED`). Callers decide whether to retry.
- The client is created once from config (`STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY_ID`,
  `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_FORCE_PATH_STYLE`).
- Uploads and downloads are streamed. A whole game file is never held in memory.
- Signed URLs are short-lived (15 minutes for upload parts by default) and allow exactly one action on one key.
- The package is tested against a real Garage container, not a mock ([testing.md](./testing.md)).

## 5. Headers stored with each object

The worker decides the headers once, when it stores a file. The proxy sends them as they are.

| Header | Game files | Media files |
|---|---|---|
| `Content-Type` | From our extension map ([game-pipeline.md](./game-pipeline.md)) | From the variant format (`image/webp`, `image/avif`) |
| `Content-Encoding` | `br` or `gzip` for pre-compressed files; otherwise not set | Not set |
| `Cache-Control` | `public, max-age=31536000, immutable` (plus `no-transform` when pre-compressed); HTML documents get a short lifetime | `public, max-age=31536000, immutable` |
| Isolation headers | `Cross-Origin-Resource-Policy` and `Cross-Origin-Embedder-Policy` only for builds with cross-origin isolation on | Not set |
| Custom metadata | `checksum-sha256` | `checksum-sha256` |

Changing stored headers later (for example turning isolation on) is done by the `apply-build-headers` job,
which copies each object onto itself with new headers. Whether Garage supports every header we need on copy
is confirmed in Phase 1 when the package is tested; if a gap is found, record it here.

## 6. How the proxy serves files

```text
Browser ──► Cloudflare ──► reverse proxy ──► Garage
```

| Host | Request path | Storage object |
|---|---|---|
| `{gameKey}.<GAME_DOMAIN>` | `/{buildId}/<path>` | `zappyo-games` → `games/{gameKey}/builds/{buildId}/<path>` |
| `preview-{gameKey}.<GAME_DOMAIN>` | `/{buildId}/<path>` | Same object, after the preview token check |
| Assets host | `/media/…` | `zappyo-media` → `media/…` |

- The proxy takes `{gameKey}` from the host name and builds the key itself. A request can never name another
  game's files or a path outside `games/…`.
- Only `GET` and `HEAD` are allowed. Directory listing is off. A path that ends in `/` serves nothing.
- The proxy does not compress responses on the game domain; the stored `Content-Encoding` is passed through.
- HTML documents go through `game-origin-check` (gate plus per-game headers). Other files do not.
- `manifests/…` and `original.*` are never reachable.
- Range requests are supported for large media and data files.
- The exact proxy configuration lives in `infrastructure/proxy/` and is described in
  [../deployment.md](../deployment.md).

## 7. Local development

Garage runs in Docker on port 3900 with the same three buckets, created by a setup script in
`infrastructure/garage/`. The local proxy serves `*.localhost`-style game hosts so per-game origins behave
like production. See [../getting-started.md](../getting-started.md).

## 8. Moving to Amazon S3 later

Because the database holds only keys and all access goes through one package:

1. Create the buckets in S3 with the same names (or new names in the environment variables).
2. Copy every object with its headers (one sync run).
3. Point `STORAGE_ENDPOINT`, region and credentials at S3.
4. Point the proxy (or the CDN) at the new origin.

No table changes and no code changes outside configuration. Anything that would break this (a URL stored in
the database, an S3 call outside the package) is a bug.

## 9. Backups

The games exist only in Garage, so it must be backed up.

| Data | Backup |
|---|---|
| `zappyo-games` and `zappyo-media` | Regular incremental copy to a second location (another server or an off-site S3-compatible bucket). Frequency and target are set in Phase 8. |
| `zappyo-quarantine` | Not backed up. It holds temporary files only. |
| Garage metadata and layout | Backed up with the data, following Garage's own guidance |

A restore must be tried at least once before launch: restore one game's builds to a clean Garage and play it.
The runbook lives in [../deployment.md](../deployment.md).

## 10. Housekeeping

| Job | What it removes |
|---|---|
| `cleanup-upload-sessions` | Expired upload sessions, their multipart parts and quarantine files |
| `delete-build-files` | Files of a deleted or failed build |
| `purge-inactive-builds` | Old inactive builds beyond the retention count |
| `delete-media-files` | Variants of hard-deleted media assets |

Storage use per bucket is measured by a scheduled job and shown on the admin dashboard (Phase 7).
