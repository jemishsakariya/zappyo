# Admin Panel — Decisions

Technical decisions that affect **only** the admin panel (`apps/admin`). Decisions that affect more than one
area live in [../../decisions/README.md](../../decisions/README.md).

The rules for when to write a record, the status values and the template are in the root
[decisions README](../../decisions/README.md). Use that template. File names here are
`AD-NNNN-short-title.md`. Numbers go up by one and are never reused.

## Index

| # | Decision | Status |
|---|---|---|
| [AD-0001](./AD-0001-separate-next-app-on-its-own-subdomain.md) | The admin panel is a separate Next.js app on its own subdomain | Accepted |
| [AD-0002](./AD-0002-client-rendered-screens-behind-a-server-guard.md) | Data screens are client-rendered behind a server-side guarded layout | Accepted |
| [AD-0003](./AD-0003-table-state-lives-in-the-url.md) | Table state (page, sort, filters, search) lives in the URL | Accepted |
| [AD-0004](./AD-0004-one-form-pattern-with-stale-update-handling.md) | One shared form pattern, with stale-update handling | Accepted |
| [AD-0005](./AD-0005-uploads-go-from-browser-to-storage.md) | Uploads go from the browser straight to storage with Uppy multipart (the uploader itself: see AD-0009) | Accepted |
| [AD-0006](./AD-0006-untrusted-game-preview-on-the-game-domain.md) | Untrusted game preview runs on the game domain with a signed token | Accepted |
| [AD-0007](./AD-0007-tanstack-query-for-server-state.md) | Use TanStack Query for server state in the admin panel | Accepted |
| [AD-0008](./AD-0008-sortable-list-and-tree-on-dnd-kit-core.md) | Sortable list and tree on dnd-kit core, with our own keyboard handling | Accepted |
| [AD-0009](./AD-0009-our-own-upload-client-instead-of-uppy.md) | Our own small upload client instead of Uppy | Accepted |
| [AD-0010](./AD-0010-tiptap-editor-and-dompurify-viewer-on-shared-rules.md) | TipTap editor and DOMPurify viewer, on rich-text rules shared with the server | Accepted |
| [AD-0011](./AD-0011-build-preview-loaded-in-full.md) | The build preview is always a page loaded in full, with its own frame policy | Accepted |
| [AD-0012](./AD-0012-featuring-a-game-is-a-game-edit.md) | Featuring a game is a game edit (`games.edit`), for published games | Accepted |

Every record here is `Accepted` (checked 2026-12-17); none is `Proposed` or `Superseded`. AD-0005 stands with
the amendment of AD-0009: the browser side of the uploads is our own client, not Uppy.
