# 0036 — On the release stack the admin gallery stays shut, and the upload host passes signed downloads

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Phase** | 8 (P8-AD-10, P8-PL-11) |
| **Related** | [0035](./0035-admin-suite-on-the-release-images.md) (replaces its point 1), [0034](./0034-scenarios-on-the-release-images.md), [AD-0005](../adminpanel/decisions/AD-0005-uploads-go-from-browser-to-storage.md), [deployment.md](../deployment.md) section 4, [security.md](../security.md) section 9 |

## Context

The first nightly run of the admin panel's suite on the release images (run 50097391870) found two things.

1. **The gallery cannot be reached there.** Decision 0035 point 1 opened the admin's building-blocks gallery
   in the release stack (`ADMIN_ENABLE_GALLERY: 'true'` in `compose.e2e.yml`). But the production proxy
   refuses every `/internal/*` path on every host (`snippets/refused-paths.conf`), the admin host included,
   so every test that opens `/internal/gallery` failed (about 40 per engine). Letting `/internal/gallery`
   through the proxy would mean a proxy that differs from production, for tests of shared components that
   run unchanged on every pull request.
2. **A reviewer could not download a submission file in production.** The API gives a reviewer a
   five-minute signed `GET` link to a clean file in the quarantine bucket (`submission-review.service.ts`,
   audit logged), on the address browsers use for storage, the upload host. The production proxy let only
   `PUT` and `OPTIONS` through there, so every download was refused with `405`. Locally the signed address
   is Garage's own port, so no test had seen it.

## Decision

1. **The gallery stays shut on the release stack.** `compose.e2e.yml` no longer sets `ADMIN_ENABLE_GALLERY`,
   so the admin image runs exactly as on a server, and the proxy is unchanged. The tests that open the
   gallery (`data-table`, `form`, `gallery`, `gallery-screenshots`, `image-upload`, `rich-text`,
   `sortable`, and two tests in `media`) skip themselves when `E2E_EXTERNAL_SERVERS=true`
   (`apps/admin/tests/support/gallery.ts`), and `security-headers.spec.ts` checks there that the proxy
   refuses the gallery and the internal routes. This replaces decision 0035 point 1; its other points stand.
2. **The upload host passes a signed read.** On the quarantine bucket it lets through `PUT` and `OPTIONS`
   as before, and `GET` or `HEAD` only when the query carries an `X-Amz-Signature` (64 hex characters);
   anything else is still `405`. Garage checks every signature, so a read with an upload's signature, or a
   made-up one, is refused by storage. The host's policy gains `sandbox` and every answer `Cache-Control:
   private, no-store`, so a downloaded file shown in place can run nothing and is never kept by a cache.

## Options considered

| Option | Good | Bad |
|---|---|---|
| Skip the gallery tests on the release stack (chosen) | The admin image and the proxy run exactly as on a server | Twelve component files never run on the release image; they run on every pull request |
| Let the proxy pass `/internal/gallery` in the release stack only | Every admin test runs there | A proxy that differs from production, in the one place the stack is meant to match it |
| Signed reads through the upload host (chosen) | No new host or route; storage checks the signature; the link stays five minutes and audit logged | The upload host now reads as well as writes, for signed addresses only |
| The API streams the file to the reviewer | Nothing new on the upload host | Large archives through the API process; a second way to read quarantine |

## Consequences

- The release stack now differs from a server only by the settings `compose.e2e.yml` lists, and the gallery
  is not one of them.
- A reviewer's Download button works in production; `storage-access.outside.test.ts` checks that a signed
  read reaches storage and an unsigned one does not.
- [deployment.md](../deployment.md) section 4 and [security.md](../security.md) section 9 describe the upload
  host's new rule.

## When to revisit

When the gallery's component checks move to component tests that need no running panel, or when submission
downloads move to their own host.
