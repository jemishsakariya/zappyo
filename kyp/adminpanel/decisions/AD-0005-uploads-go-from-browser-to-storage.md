# AD-0005 — Uploads go from the browser straight to storage with Uppy multipart

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) |
| **Affects** | `apps/admin/components/upload`, `apps/admin/features/game-builds`, `apps/admin/features/media` |

> **Amended by [AD-0009](./AD-0009-our-own-upload-client-instead-of-uppy.md) (2026-12-06):** the browser
> side is our own small upload client, not Uppy, because our API creates and completes each multipart
> upload itself. Everything else here stands.

## Context

Admins upload game builds that can be hundreds of megabytes (large Unity WebGL exports), and many images.
Uploads can be slow and connections can drop. The API server must not become a bottleneck or run out of
memory because of file transfers.

The tech stack sheet says: "Uppy with S3 multipart uploads — files upload in resumable chunks straight to
Garage, never through your API server."

## Decision

All file uploads from the admin panel go **directly from the browser to storage**:

1. The UI asks the API to create an **upload session**. The API checks the permission and the limits, picks
   the storage key in the private quarantine area, and returns what Uppy needs.
2. Uppy uploads the file in parts, using short-lived signed URLs the API issues for that session.
3. When the last part is done, the UI tells the API to complete the session. The API starts the processing job.
4. The UI then follows the build status by polling.

Rules that follow:

- File bytes never pass through the API server or through the Next.js server.
- The browser never holds storage credentials, only signed URLs.
- A **folder upload** is sent as one session containing many files with their relative paths kept. How the
  folder is packaged for storage is defined in [../../backend/game-pipeline.md](../../backend/game-pipeline.md).
- Small images use the same mechanism with a single-part upload, so there is only one upload path to secure.
- Limits are shown in the UI before the upload and enforced again on the server.

## Why

1. **The API stays small and fast.** It handles metadata, not gigabytes.
2. **Resumable.** A dropped connection continues from the last finished part instead of starting again.
3. **Progress is real.** Uppy reports bytes sent, so the progress bar is honest.
4. **Safer.** The server chooses the destination; the upload lands in quarantine; nothing is public until processed.
5. **One mechanism** for all uploads means one thing to test and harden.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Browser → storage, multipart, signed URLs | Scales, resumable, API not loaded | More moving parts: sessions, part signing, cleanup of abandoned uploads |
| Browser → API → storage | Simple to reason about | API memory and bandwidth bottleneck; no resume; long requests |
| Browser → storage, single request | Fewer steps | Fails badly on large files and weak connections |

## Consequences

- The admin site's content security policy must allow connections to the storage upload host.
- Storage must allow cross-origin `PUT` requests from the admin origin, and expose the response header Uppy
  needs to confirm each part. This is configured in `infrastructure/garage`.
- Abandoned upload sessions leave parts behind. A cleanup job removes them (backend).
- The UI needs clear states for paused, resumed, cancelled and failed uploads. See [../ui-ux.md](../ui-ux.md).

## When to revisit

If storage moves from Garage to another S3-compatible service, the browser code should not change. Revisit
only if that service does not support multipart uploads with signed URLs.
