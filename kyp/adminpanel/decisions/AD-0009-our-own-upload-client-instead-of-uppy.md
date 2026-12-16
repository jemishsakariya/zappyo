# AD-0009 — Our own small upload client instead of Uppy

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | Team (P2-AD-02) |
| **Affects** | `packages/upload-client` (since 2026-12-16), `apps/admin/services/upload-client.ts`, `apps/admin/components/upload`, [AD-0005](./AD-0005-uploads-go-from-browser-to-storage.md), [../../tech-stack.md](../../tech-stack.md) |

## Context

[AD-0005](./AD-0005-uploads-go-from-browser-to-storage.md) sends every upload from the browser straight to
storage in parts, through an upload session the API opens. It named Uppy, from the tech stack sheet, as the
browser side.

The API side was built first (P2-BE-05). The API creates the multipart upload, signs each part's URL, and
completes the upload itself, only after it has listed the stored parts and checked them and the total size
against what the browser declared. The browser never creates or completes a multipart upload.

When the image upload widget was planned (P2-AD-02), Uppy did not fit that design:

- Uppy 6's S3 plugin creates and completes the multipart upload from the browser. Our API would have to
  hand over that step, and with it the size check that happens at completion.
- Uppy 5 still had hooks to call our own endpoints for each step, but it has had no release for a year.
- The parts of Uppy we would keep (the dashboard UI, the file sources such as Google Drive or a webcam) are
  not used by the panel; its look would also have to be restyled to our design system.

## Decision

The admin panel uses **its own small upload client**, `apps/admin/services/upload-client.ts` (about 270
lines with comments), built on `XMLHttpRequest` for upload progress:

1. Open the session with the API (`POST /upload-sessions`). The API answers the part size and part count.
2. Sign the part URLs in batches of up to `MAX_SIGNED_URLS_PER_REQUEST`.
3. Send the parts one after another to their signed URLs, reporting the bytes sent.
4. Retry a part that fails on the network, with 408, 429 or a 5xx, after 1, 3 and 9 seconds. Sign a part
   again once when storage answers 403 (an expired URL). Any other answer stops the upload.
5. Complete the session with every part's `ETag`, in part order.
6. When the upload fails or is cancelled, delete the session (best effort), so its parts do not wait in
   quarantine until the cleanup job.

The widgets in `components/upload` are our own React components on top of it, styled like the rest of the
panel. The image widget is the first (P2-AD-02); the game build widget (P2-AD-16) adds pause, resume from
the parts the session already holds, and folder uploads file by file.

## Why

1. **The API stays in charge.** It creates and completes every upload, so the size and part checks of
   P2-BE-05 cannot be skipped by a browser.
2. **Small and readable.** One file with one job, tested with a fake storage and a fake `XMLHttpRequest`,
   instead of a library with many plugins we would not use.
3. **No unmaintained dependency** in the one place that handles every file an admin sends.
4. **Our look.** The widgets use the design system directly.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Our own client | Fits the API exactly; small; no new dependency | We maintain the retry and progress code ourselves |
| Uppy 6 with its S3 plugin | Well known; many features | Creates and completes the upload in the browser, against our API design; restyling |
| Uppy 5 with custom hooks | Fits the API | No release for a year; we would ship an old major version |
| Our own client on `fetch` | No dependency | `fetch` does not report upload progress, so the bar could only move part by part |

## Consequences

- The tech stack's "Uppy" line is replaced by "our own upload client" for the admin panel. The public
  submission form (Phase 6) decides its own uploader when it is planned; this client is a good start.
- Parts go one after another, not in parallel. For images this changes nothing. If large game builds are
  too slow, P2-AD-16 may send two or three parts at once; the client's order and progress code allows it.
- The storage CORS rule must still expose `ETag` (AD-0005); without it the client stops with a clear
  message.
- AD-0005 stays in force for everything else: browser straight to storage, sessions, signed URLs, quarantine.

**Built (P2-AD-16).** The game build upload uses the same client, which gained what the plan named:

- `resumable: true` (the build upload only; the image upload keeps the behaviour above). A pause (the
  signal aborted with `UploadPausedError`) or a lost connection (`ConnectionLostError`: every try of a part
  failed with no answer, or an API call did not get through) keeps the session open; a cancel or any other
  failure still deletes it.
- `resumeFile` reads the session (`GET /upload-sessions/{id}`), refuses one that is no longer `OPEN`, and
  sends only the parts storage does not hold, completing with the held parts' `ETag`s.
- `services/folder-upload-client.ts` sends a folder file by file through a `FOLDER` session (P2-BE-06):
  the manifest first, up to 100 paths signed at a time, one `PUT` per file as
  `application/octet-stream`, complete with `{}`, and `resumeFolder` skips the files storage holds. It
  shares the retry and re-signing loop (`sendWithRetries`) with the ZIP path.
- Parts and files still go one after another. Against local storage a 20 MB ZIP takes about a second;
  sending several at once can come later if real builds are slow.

**Update 2026-12-16 (decision 0028 section 8).** The transport-free core moved into a workspace package,
`@zappyo/upload-client`, so the public submission form uses the same code: part slicing, progress,
retries and re-signing (`sendWithRetries`), pause, resume, cancel and `sendPartWithXhr`. The package knows
no API: `uploadFile` and `resumeFile` take the calls as an object (`signParts`, `completeSession`,
`abortSession`, `maxPartsPerSigning`, `isConnectionError`, plus `openSession` or `readSession`). The admin
panel's `services/upload-client.ts` is now its adapter over the admin API client, with the same
`uploadFile` and `resumeFile` as before; the folder client stays in the admin panel and uses the package's
retry loop. The package also gained `concurrentParts` (default 1, so the admin panel still sends one part
after another): several parts in flight at once, the first failure stopping the others.

## When to revisit

If the panel needs file sources other than the computer (a URL import, a cloud drive), or if a maintained
library appears that lets the server create and complete the upload.
