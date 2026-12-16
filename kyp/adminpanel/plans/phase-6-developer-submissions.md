# Phase 6 — Developer Submission System · Admin panel

| | |
|---|---|
| **Status** | Blocked (only real developer emails wait for the owner's Gmail address and app password; every step is built and tested, CI green) |
| **Area** | Admin panel |
| **Depends on** | Admin Phase 5 done (Phase 2 is the hard requirement: preview and build components). Backend Phase 6 (submissions, review actions, conversion to draft, developer emails, contact submissions, game reports). Frontend Phase 6 (`/submit-game`, contact form, report-game form). |
| **Last updated** | 2026-12-16 |

## Goal

Reviewers work through developer submissions safely: see the developer and game details, read the scan
results, preview the game in isolation, leave internal notes, then request changes, approve or reject with
a reason. An approved submission becomes a **draft** game, never a published one. The same phase adds the
inboxes for contact messages and player reports about games.

## Read first

- [../screens.md](../screens.md) — Submissions and Inbox sections
- [../security.md](../security.md) — sections 7 and 8 (untrusted content, untrusted previews)
- [../conventions.md](../conventions.md), [../ui-ux.md](../ui-ux.md)
- [../../backend/api-design.md](../../backend/api-design.md), [../../backend/game-pipeline.md](../../backend/game-pipeline.md)
- [../../plans/phase-6-developer-submissions.md](../../plans/phase-6-developer-submissions.md) — the phase overview

## In scope / Out of scope

- **In:** submissions queue, review screen, review actions with email preview, convert to draft, notes and
  status timeline building blocks, contact inbox, game reports inbox, sidebar count badges, dashboard card.
- **Out:** a developer dashboard and revenue sharing — not planned; the data model leaves room for them.
  Editing email templates in the UI (the wording lives in server templates; settings for sender details come
  in Phase 7).

## Review notes from P5-PL-05 (2026-12-16)

The Phase 5 phase review checked this plan against the code. P6-PL-01 settles each note below (in a decision record where it is a choice) and moves it into its step before any code is written.

**Settled in P6-PL-01 (2026-12-16):** every note below is decided in [decision 0028](../../decisions/0028-phase-6-submission-rules.md); the steps follow it where they differ.

- **P6-AD-03:** the admin CSP allows a game frame only on the build preview route (`isBuildPreviewPath` in `apps/admin/lib/routes.ts`, AD-0011), so an inline preview on `/submissions/[id]` would be refused; give it its own route. `img-src` allows only the media host, so quarantined icons and screenshots need a decision (a signed URL with the storage host, or through the API).
- **P6-AD-05:** the Submission Reviewer role has `games.create` but not `games.edit` (`packages/validation/src/permissions/permissions.ts`), so the new game's editor opens read only for them: say so or change the role.
- **P6-AD-06 and P6-AD-07:** no step edits the inquiry types or the submissions open/closed switch (screens.md puts those settings in Phase 7): add a small settings step, or say the tests set them through the API.
- **P6-AD-07:** hiding a game is `POST /v1/admin/games/{gameId}/unpublish` (`PUBLISHED` → `HIDDEN`), which takes no reason; the emergency `disable` does. Use `disable`, keep the reason on the report, or add a reason to `unpublish`.
- **P6-AD-08:** there is no `components/layout/sidebar.tsx`: the sidebar is `panel-sidebar.tsx` and `sidebar-nav.tsx`, its items in `lib/navigation.ts`.
- **P6-AD-09:** there is no `tests/e2e/admin/` and the e2e config would not run it: admin checks go in `apps/admin/tests/` (the role matrix, `role-matrix.spec.ts`, already has `submission-reviewer`), scenarios in `tests/e2e/scenarios/` (scenario 17 is P6-PL-04's).

## Steps

### Building blocks

- [x] **P6-AD-01 — Notes thread and status timeline**
  - **Do:** Build `NotesThread` (internal notes with author and time, add a note, notes are plain text) and
    `StatusTimeline` (status changes with who, when and reason).
  - **Where:** `components/notes-thread/`, `components/status-timeline/`
  - **Depends on:** Phase 1 building blocks.
  - **Done when:** both can be reused by submissions, contact messages and game reports.
  - **Tests:** component — a note containing markup is shown as text; empty note rejected; timeline order is
    newest first.
  - **Built (2026-12-16):** `NotesThread` (`components/notes-thread/`) takes `ThreadNote`s (`id`, `message`, `authorName`, `createdAt`) in any order and shows them oldest first, each with its author ("A removed admin" when the account is gone) and time, the text as plain text with its line breaks; `maxLength` is the API's limit and `onAdd` saves (left out, the thread is read only, for an admin without the permission). The box "Add a note" trims the note and refuses an empty or too long one in place (`noteProblem`, `note-rules.ts`), adds with the button or Ctrl/⌘ + Enter, shows the note in the thread as "Adding…" at once and empties the box; a failed save gives the text back with the API's message and request id (`FormErrorBanner`), and a success is announced ("Note added."). `onAdd` should resolve after the query's invalidation, so the note does not blink. `StatusTimeline` (`components/status-timeline/`) takes `TimelineEntry`s (`createdAt`, `actorName`, `field`, `fromValue`, `toValue`, `reason`) and shows them newest first (`newestFirst`; the later of two at the same moment on top): what changed ("Priority:", for a history of several things), from → to (with "changed from … to" for screen readers; "set to" without a before value), who ("System" when `null`) and when, and the reason as plain text. `renderValue` draws a value (`StatusBadge` for a status). Both are generic: a submission maps its status history and `NOTE` reviews, a contact message or game report splits its events by kind (`NOTE` to the thread; `STATUS`, `PRIORITY`, `RESOLUTION` to the timeline, decision 0028 section 2). The gallery (`/internal/gallery`) shows both under "Notes and status history". Also for the later screens: `formatWaitingTime` (`lib/format.ts`: "under a minute", "12 minutes", "5 hours", "3 days", rounded down) and the badges of the two new statuses of decision 0028 section 1, `AWAITING_FILES` ("Awaiting files", neutral) and `EXPIRED` ("Expired", muted), in the status map ahead of `SUBMISSION_STATUSES` (a union that adds nothing once the backend adds them).
  - **Tests (passed, 2026-12-16):** `components/notes-thread/notes-thread.test.tsx` (a note containing markup is shown as text and makes no element; an empty note and a too long one are refused with the box marked and focused and nothing sent; the pending note shows while saving, then in the thread; a failed save gives the text back with the request id; Ctrl + Enter adds, Enter alone is a new line; no box without `onAdd`; the empty text), `components/status-timeline/status-timeline.test.tsx` (newest first whatever the order, ties included; who, when, from → to and reason; a reason with markup is text; a field name for inbox histories; the empty text), `lib/format.test.ts` (waiting time), `components/status-badge/status-badge.test.tsx` (the two new statuses), the gallery page test; the whole admin unit suite (222 files, 1,666 tests). Playwright `tests/gallery.spec.ts` on Desktop Chromium (8 passed): a note added with Ctrl + Enter and shown as text, the empty-note refusal keeping the focus, a failed save giving the text back; axe finds nothing on the gallery in either theme.

### Submissions

- [x] **P6-AD-02 — Submissions queue**
  - **Do:** Build `/submissions`: table (game title, developer, game type, status, scan result, submitted,
    waiting time). Default filter "Needs review". Filters: status, game type. Search by title, developer or email.
  - **Where:** `features/submissions/`, `app/(panel)/submissions/`
  - **Depends on:** Phase 1 `DataTable`; backend submissions list endpoint.
  - **Done when:** the queue works with server paging and URL state.
  - **Tests:** component — four states; status badges use the submission mapping; gated by `submissions.view`.
  - **Built (2026-12-16):** `/submissions` (`features/submissions/`, page gated by `submissions.view`): `DataTable` with the game title (linked to the review screen, with "Sent before by this developer" for a duplicate), the developer's name and email, game type, status (`submission` badges), scan (the new `scan` kind of the status map: Not scanned, Scanning, Clean, Clean with warnings, Unsafe, Scan failed), submitted, and **Waiting** (`formatWaitingTime` since the last status change, only while the submission waits for staff: `PENDING_REVIEW` or `APPROVED`). The status filter opens on **Needs review** (`PENDING_REVIEW`, what the sidebar counts; "Status: needs review" through `unsetLabel`, never written in the URL), with each status and "All statuses" (`?status=ALL`, no `status` sent; `lib/submissions-queue.ts`); a game type filter; search by title, developer or email; sort by submitted (oldest first by default) or title. Server paging and URL state through `useUrlTableState`. The empty queue says "Nothing needs review". The Developers detail (P6-AD-11) now links each submission to its review screen.
  - **Tests (passed, 2026-12-16):** `features/submissions/components/submissions-screen.test.tsx` (loading then the submissions that need review, oldest first; a title with markup as text and the sent-before marker; All statuses sends no status, a chosen status through the URL; empty; error with request id), `lib/submissions-queue.test.ts`, `api/submissions.api.test.ts`, `app/(panel)/submissions/page.test.tsx` (gated by `submissions.view`, the preview by `submissions.review`), `components/status-badge/status-badge.test.tsx` (the scan and preview kinds), `features/developers/components/developer-screen.test.tsx` (submissions linked). Playwright `tests/submissions.spec.ts` (the queue opens on Needs review, search finds the submission, the Rejected filter), the role matrix and the accessibility scan (`/submissions`).

- [x] **P6-AD-03 — Submission review screen**
  - **Do:** Build `/submissions/[submissionId]`: developer details (studio, contact, email with verified
    marker, website as an "Open" button), game details (description, type, proposed categories, devices,
    controls, licensing, existing ad or SDK details, rights confirmation), files and screenshots, scan result
    card with the log, private preview using the Phase 2 preview frame, notes thread, status timeline, emails
    sent. Every submitted text is rendered as plain text.
  - **Where:** `features/submissions/components/`, `app/(panel)/submissions/[submissionId]/`, preview on its own route `app/(panel)/submissions/[submissionId]/preview/`
  - **Decided (P6-PL-01):** the preview route joins the frame rule beside the build preview; images come from the API's re-encoded previews (0028 section 9).
  - **Depends on:** P6-AD-01, P6-AD-02; Phase 2 preview frame; backend submission detail and preview token.
  - **Done when:** a reviewer can judge a submission without leaving the screen.
  - **Tests:** component — text containing a script tag shows as text; preview is offered only when the scan
    passed and the build is `READY`; a rejected scan shows the reason and no preview. End-to-end — covered
    in P6-AD-09.
  - **Built (2026-12-16):** `/submissions/[submissionId]` (`submission-screen.tsx`, gated by `submissions.view`): the header (title, "From" the developer, status); **Developer** (studio, contact, email with a Verified or Not verified badge, website and the game's address as links opened in a new tab with `noopener noreferrer nofollow`, offered only for `http`/`https` addresses, `isWebAddress`; the studio links to the developer's page); **Game** (description, type, proposed categories, devices, controls, licensing, existing ads or SDKs, rights confirmation, the external address); **Icon and screenshots** as the API's re-encoded WebP copies (`GET /submissions/{id}/files/{fileId}/image`, on the panel's own origin, so `img-src` stays the media host); **Files** (`submission-files.tsx`: role, name, size, scan badge, the scan's problem, checks and log through `BuildLog`, a deleted-files note; **Download** only for a clean file and with `submissions.review`, through the short-lived link, `startDownload`); **Preview** (a link to the preview page, or why there is none: `previewProblemOf` — an external game, no ZIP, an unsafe or failed scan, converted, rejected or expired, files deleted, still scanning, preview failed or still being prepared); **Decision** (P6-AD-04); **Internal notes** (`NotesThread`, `NOTE` reviews, through `POST /submissions/{id}/notes`; read only without `submissions.review`); **Status history** (`StatusTimeline`, the developer's own moves shown as "The developer") and **Emails sent** (from the history's `emailKind`). The screen reads the submission again every 5 seconds while it is `SCANNING`. A converted submission links to its game. Every submitted text is plain text with its line breaks. The private preview is its own route, `/submissions/[submissionId]/preview` (`submission-preview.tsx`, gated by `submissions.review`; `isSubmissionPreviewPath` joins `isPreviewPath`, so `proxy.ts` adds the game hosts to `frame-src` only there and on the build preview; a full page load, AD-0011): it asks `POST /submissions/{id}/preview-token` for the signed address, checks it is on the configured game domain and reads the preview host and build from it (`lib/submission-preview.ts`), then plays the game in the Phase 2 `GamePreviewFrame` with the scan's runtime configuration (ads off) and renews the 15-minute address before it ends; a note above says the game is untrusted and cannot reach the panel.
  - **Tests (passed, 2026-12-16):** `features/submissions/components/submission-screen.test.tsx` (loading then the game, developer and files; only web addresses openable; every submitted text as text, a script tag included; the checked images and downloads only for clean files; preview offered only for a clean ZIP with a ready preview; a refused scan shows its reason and no preview link; no actions, downloads, preview or note box without `submissions.review`; an internal note added; unknown id; error with request id), `submission-preview.test.tsx` (the game played from its private address with the untrusted notice; no address asked when the scan refused the game; an address off the game domain refused; a refused address with Try again; unknown id), `lib/submission-review.test.ts` (notes, timeline, emails sent, the preview problems), `lib/submission-preview.test.ts`, `lib/routes.test.ts` (`isPreviewPath`). Playwright `tests/submissions.spec.ts` (below, P6-AD-09).

- [x] **P6-AD-04 — Review actions**
  - **Do:** Build the actions: **Request changes** (message to the developer, required), **Approve**,
    **Reject** (reason required, with common reasons to pick from plus free text). Each dialog shows a
    read-only preview of the email the developer will get. Actions follow the allowed status changes only.
  - **Where:** `features/submissions/components/review-actions.tsx`
  - **Depends on:** P6-AD-03; backend review endpoints and email preview endpoint.
  - **Done when:** each action changes the status, adds a timeline entry and sends the email.
  - **Tests:** component — reason required for reject; actions hidden without `submissions.review`; only
    valid transitions offered per status; `409` when another reviewer acted first.
  - **Built (2026-12-16):** `review-actions.tsx` shows a **Decision** card only with `submissions.review`: what happens next in words for each status, and only the decisions the shared transition table (`canMoveSubmission`, decision 0028 section 1) allows from the status (`reviewActionsFor`: Request changes, Approve and Reject on `PENDING_REVIEW`; Reject alone while `SCANNING` or `CHANGES_REQUESTED`; nothing once finished). `decision-dialog.tsx`, one dialog for the three: the text the developer reads, checked with the review routes' own schemas (`lib/decisions.ts`: a message required for Request changes, optional for Approve, up to 5,000 characters; a reason required for Reject, up to 2,000, with **Pick a common reason** from five that fill the box); a read-only **email preview** from `POST /submissions/{id}/email-preview` (asked 400 ms after typing stops, the subject and the plain-text part, never HTML); the confirm names the action; a toast after. A `409 SUBMISSION_STATUS_CHANGED` keeps the dialog open, sends nothing more and says the submission changed since it was opened ("it is now …", from the error's status; someone else may have decided first), with **Reload the submission**. Each decision changes the status, adds the timeline entry and queues the developer's email (the API's).
  - **Tests (passed, 2026-12-16):** `submission-screen.test.tsx` (request changes, approve and reject while it needs review; only reject while changes are requested, nothing once rejected; a reason needed to reject, common reasons, the email as text; a message needed to request changes and none to approve; the 409 with the current status and the reload), `lib/decisions.test.ts`, `lib/submission-review.test.ts` (each status's offer). Playwright `tests/submissions.spec.ts`: approve with the email preview, then the queued developer email; request changes then reject, with both emails; a second reviewer approving first gives the 409 and the reload.

- [x] **P6-AD-05 — Convert to draft game**
  - **Do:** Add **Convert to draft game** on an `APPROVED` submission: confirm dialog listing what will be
    copied (details, files as the first build, images), then open the new game's editor. Needs
    `submissions.review` and `games.create`. Show a clear banner on the new game: "Created from a
    submission — not published." Link each to the other.
  - **Where:** `features/submissions/`, `features/games/`
  - **Decided (P6-PL-01):** the reviewer role keeps no `games.edit`; the banner says an editor finishes the game (0028 section 9).
  - **Depends on:** P6-AD-04; backend convert endpoint.
  - **Done when:** the submission becomes `CONVERTED_TO_DRAFT` and a `DRAFT` game exists with the build ready
    to preview. Nothing is published automatically.
  - **Tests:** component — button needs both permissions; cannot convert twice. End-to-end — spec scenario 17.
  - **Built (2026-12-16):** **Convert to draft game** (`convert-action.tsx`) on an `APPROVED` submission for an admin with `submissions.review` and `games.create` (without `games.create` the card says so): a confirm that lists what is copied (`conversionCopiesOf`: the details, the ZIP as the first version checked again, the images into the media library, ads on or off from the declared SDKs), `POST /submissions/{id}/convert`, then the new game's editor. A `409` (converted already) reloads the submission, which then shows the link to its game and no action. The game's editor (`game-editor-shell.tsx`, `SubmissionOrigin`) shows "Created from a submission — not published." with **Open the submission** (for `submissions.view`), and, for an admin without `games.edit` such as the Submission Reviewer, "An editor with the permission to edit games finishes and publishes it."; once published it reads "Created from a developer submission.". The banner reads the new `sourceSubmissionId` of the admin game (`AdminGameSchema`, `toAdminGame`; backend change in this step).
  - **Tests (passed, 2026-12-16):** `submission-screen.test.tsx` (converted with both permissions and the editor opened; no convert without `games.create` nor twice; a converted submission links to its game; a 409 reloads), `features/games/components/game-editor-shell.test.tsx` (the banner with its link, the reviewer's wording, the published wording, none for a game made in the panel), `lib/submission-review.test.ts` (what is copied); API `apps/api/src/modules/submissions/submissions.admin.integration.test.ts` (the converted game's `sourceSubmissionId`). Playwright `tests/submissions.spec.ts`: a submission reviewer converts, the editor opens read only with the banner, the game is a `DRAFT`, its public page is 404 and `PATCH` is refused 403.

### Inboxes

- [x] **P6-AD-06 — Contact inbox**
  - **Do:** Build `/inbox/contact`: table (subject, name, inquiry type, status, priority, received) and a
    drawer with the full message, notes thread, status and priority controls, resolution history. A "Reply by
    email" button opens the admin's own mail app with the address filled in; replies are not sent from the panel.
  - **Where:** `features/contact/`, `app/(panel)/inbox/contact/`
  - **Depends on:** P6-AD-01; backend contact submissions endpoints.
  - **Done when:** a message can be triaged, noted and resolved.
  - **Tests:** component — four states; message text shown as plain text; status and priority changes save;
    gated by `contact.manage`.
  - **Built (2026-12-16):** `/inbox/contact` (`features/contact/`, page gated by `contact.manage`): `DataTable` with subject (a button that opens the drawer), sender name and email, inquiry type (its label from the current contact settings, the key when the type was removed), status, priority and received; search by name, email or subject; sort by priority or received. The status filter opens on **open** (`New` and `In progress`, what the sidebar counts; "Status: open" through the new `DataTableFilter.unsetLabel`), with each status and "All statuses" (`?status=ALL`, no `status` sent); a priority filter. Shared with P6-AD-07 in `components/inbox/`: `inbox-list.ts` (the filters, `apiStatusOf`, and the split of an item's events into notes and history), `InboxDrawer` (a right-hand `Dialog` drawer named in the URL, `?open={id}` through `hooks/use-open-item.ts`, kept with the list's filters; a missing item says so) and `InboxTriage` (status, priority, a reason shown while the status changes and the resolution, sent in one `PATCH` with the loaded `updatedAt`; `409 STALE_UPDATE` opens the stale-update dialog; BE-0028: the note sent with a status change is that change's reason). The drawer shows the message as plain text with its line breaks, the sender, the page it came from, **Reply by email** (`mailto:` with "Re: subject"), then the triage, `NotesThread` (notes through the same `PATCH`) and `StatusTimeline`. Status and priority badges from the status map (`inbox` and `priority` kinds).
  - **Tests (passed, 2026-12-16):** `features/contact/components/contact-inbox-screen.test.tsx` (loading then the open messages; All statuses sends no status; error with request id; empty; opens from the URL with the message as text and Reply by email; opens from a row and closes keeping the filters; status with reason and priority saved in one PATCH; a note saved and shown as text; the stale-update dialog), `features/contact/lib/contact-inbox.test.ts`, `components/inbox/inbox-list.test.ts`, `hooks/use-open-item.test.ts`, `app/(panel)/inbox/page.test.tsx` (gated by `contact.manage` and `reports.manage`), `status-badge.test.tsx`. Playwright `tests/inboxes.spec.ts` (a content manager finds a message sent through the public contact API, opens it, reads the text as text, saves status and priority, adds a note, resolves it with a reason, sees it leave the open list and come back under Resolved; axe on the list and the drawer), the role matrix and the accessibility scan.

- [x] **P6-AD-07 — Game reports inbox**
  - **Do:** Build `/inbox/game-reports`: table (game, reason, status, priority, received, number of similar
    open reports) and a drawer with the report text, link to the game editor and public page, notes thread,
    status and priority controls. Quick action **Hide game** (needs `games.publish`, confirm, reason
    required) for urgent cases such as copyright or inappropriate content.
  - **Where:** `features/game-reports/`, `app/(panel)/inbox/game-reports/`
  - **Decided (P6-PL-01):** Hide game calls `disable` with its reason and adds a `STATUS` event to the report (0028 section 9).
  - **Depends on:** P6-AD-01; backend game reports endpoints.
  - **Done when:** a report can be handled end to end, including hiding the game.
  - **Tests:** component — Hide game hidden without `games.publish`; reports for the same game are grouped
    in the count; gated by `reports.manage`.
  - **Built (2026-12-16):** `/inbox/game-reports` (`features/game-reports/`, gated by `reports.manage`): `DataTable` with the game (a button that opens the drawer, with a Disabled marker), reason, status, priority, **Open for this game** (the open reports of the same game, from the API) and received; filters status (open by default), priority and reason; search. The drawer (`InboxDrawer`, `?open={id}`): the game with its status, links to its editor and, while published and not disabled, its public page; the report (reason, reporter email when given, page, device and viewport, message as plain text); "N open reports for this game."; then the same triage, notes and history as the contact inbox. **Hide game** (`hide-game-action.tsx`, only with `games.publish`): a confirm dialog with a required reason (up to 500 characters) calls `POST /v1/admin/games/{id}/disable`, then `PATCH`es the report with `{ status: 'RESOLVED', note: reason }` so the reason is the resolving status event's; when only the first call succeeds the game stays hidden and the drawer offers "Update the report again". A disabled game shows "This game is disabled" with a pointer to its Publication tab instead of the button.
  - **Tests (passed, 2026-12-16):** `features/game-reports/components/game-reports-inbox-screen.test.tsx` (loading then the reports with the open count per game; error; empty; the report as text with the editor and public links; Hide game hidden without `games.publish`; a disabled game has no button and no public link; the reason is required, then disable and the resolving PATCH carry it; the retry when only the game was hidden), `app/(panel)/inbox/page.test.tsx`. Playwright `tests/inboxes.spec.ts` (a game manager opens a report from `?open=`, sees the game's two open reports, hides the game with a reason; the game is disabled in the API, the history shows the reason and Resolved, the other report's row shows Disabled; axe before and after).

### Awareness

- [x] **P6-AD-08 — Sidebar count badges and dashboard card**
  - **Do:** Show counts on the sidebar items: submissions needing review, open contact messages, open game
    reports. Add a "Waiting for you" card to the dashboard. Counts are shown only to users who can open the
    item. Refresh on navigation and at a calm interval.
  - **Where:** `lib/navigation.ts`, `components/layout/sidebar-nav.tsx`, `features/dashboard/`; counts from `GET /v1/admin/inbox-counts`
  - **Depends on:** P6-AD-02, P6-AD-06, P6-AD-07; backend counts endpoint.
  - **Done when:** counts match the default filters of each list.
  - **Tests:** component — no badge at zero; counts hidden without the permission.
  - **Built (2026-12-16):** built before P6-AD-02: the Submissions item and the card's submissions line link to `/submissions`, which P6-AD-02 builds. `lib/navigation.ts` adds the **Submissions** group (Submissions, `submissions.view`, counted; Developers) and the **Inbox** group (Contact messages, `contact.manage`; Game reports, `reports.manage`; both counted) through a `count` key on an item. `components/inbox-counts/`: `useInboxCounts` reads `GET /v1/admin/inbox-counts` when the panel opens, every 60 seconds and on each page change, and only for an admin who may open a counted list (`counted-lists.ts`, without `'use client'` so the server dashboard page can call `hasCountedList`); `CountBadge` shows the number after the label, "99+" past 99, nothing at zero or for a `null` (not allowed) count, and " (N waiting)" for screen readers. The dashboard's **Waiting for you** card (`features/dashboard/components/waiting-for-you.tsx`) lists the counts the admin may see in the sidebar's order, zeros included, each linked to its list; "Nothing is waiting. All done." when all are zero; loading and error with Try again. The counts are the lists' default filters (`PENDING_REVIEW` submissions, open messages and reports).
  - **Tests (passed, 2026-12-16):** `components/layout/sidebar-nav.test.tsx` (a count after a waiting item and none at zero; 99+; no request without a counted list; read again on a page change), `components/inbox-counts/counted-lists.test.ts`, `features/dashboard/components/waiting-for-you.test.tsx` (the counts kept and ordered; linked; nothing waiting; loading then error), `lib/navigation.test.ts`, `app/(panel)/page.test.tsx`. Playwright: the role matrix checks each role's sidebar with the badges (`counted(label)`), `tests/dashboard.spec.ts`, and the contact spec reads the badge's name "Contact messages (N waiting)".

### Settings and developers

- [x] **P6-AD-10 — Submissions, email and contact settings**
  - **Do:** Settings forms for the `submissions` group (open or closed, allowed game types, limits), the
    `email` group (sender name, reply-to, staff addresses, "Send a test email") and the `contact` group
    (inquiry types: add, rename, reorder, remove). Gated by `settings.manage`.
  - **Where:** `features/settings/`, `app/(panel)/system/settings/{submissions,email,contact}/`.
  - **Depends on:** backend P6-BE-03, P6-BE-13, P6-BE-15.
  - **Done when:** each value can be changed from the panel and the public site follows it.
  - **Tests:** component — invalid email addresses refused; inquiry keys unique; the closed switch explains
    that the terms page must be published too. Playwright — change and save each group; the test send
    shows its result.
  - **Added (P6-PL-01):** the P5-PL-05 review found no step that edits these settings.
  - **Built (2026-12-16):** three settings screens beside Games and Players (`SETTINGS_SECTIONS`), each a page gated by `settings.manage`, on the shared `SettingsGroupBody` (loading, error, stale-update dialog, field errors mapped back with `withFormFieldNames`). **Submissions** (`submissions-settings-screen.tsx`, `lib/submission-settings.ts`): "Where submissions stand" says whether developers can send games now (`submissionsStateOf`: open, switched off, or on but the `developer-terms` page not published), and, with `pages.manage`, the terms page's status with a link to it or to New page; the form has the switch, the allowed game types, file sizes, the most screenshots, the per-address limit and the expiry and retention days (each "Use a number from X to Y."). **Email** (`email-settings-screen.tsx`, `lib/email-settings.ts`): sender name, Reply-To (empty allowed) and the staff addresses one per line (up to 10; a bad or repeated line is named by its number); **Send a test email**, its own form, `POST /settings/email/test` to the address given or the admin's own, "Test email queued for …". **Contact form** (`contact-settings-screen.tsx`, `inquiry-types-editor.tsx`, `lib/contact-settings.ts`): the inquiry types in a `SortableList` (drag, keyboard or Move up and down), renamed, added (up to 20) and removed (not the last); a saved type's key is shown and kept; a new type's key is typed or made from its label (`keyFromLabel`: "Bug reports" → `BUG_REPORTS`); a repeated key is refused on its row. Also in this step, the games list part of the external check (P6-BE-15): the **Address check** filter (`externalCheckFailing`), "Address failing N days" in the status column from 3 failed days in a row, and the Game configuration tab's "The daily check has failed N days in a row."
  - **Tests (passed, 2026-12-16):** `features/settings/lib/{submission,email,contact}-settings.test.ts` (ranges; invalid and repeated addresses by line; keys made from labels; repeated keys refused), `features/settings/components/submissions-settings-screen.test.tsx` (loading then the group; open only with the switch on and the terms page published; an unpublished or missing terms page explained; no page question without `pages.manage`; saved with `updatedAt`; one game type needed and numbers kept in range), `email-settings-screen.test.tsx` (the addresses one per line; saved as a list; a wrong address refused by its line; a test send to the admin's own address and to one given; a failed send with its request id), `contact-settings-screen.test.tsx` (the types in order with kept keys; rename, reorder, remove and add saved in order; a repeated key and an empty label refused on their rows; the last type kept), `settings.api.test.ts`, `app/(panel)/system/settings/phase-6-pages.test.tsx`, `features/games/lib/game-labels.test.ts`, `games-screen.test.tsx`, `game-configuration-form.test.tsx`. Playwright `tests/phase-6-settings.spec.ts` (each group changed, saved and kept after a reload, with axe; the test email arrives in the mail catcher with a link to the email settings; the public `/v1/contact/config` follows the new inquiry types and order), the role matrix and the accessibility scan.

- [x] **P6-AD-11 — Developers list and detail**
  - **Do:** `/developers`: table (name, email with verified marker, submissions, games, last submission)
    and a detail page with the developer's submissions and games and editable internal notes.
  - **Where:** `features/developers/`, `app/(panel)/developers/`.
  - **Depends on:** backend P6-BE-12.
  - **Done when:** staff can see a developer's whole history.
  - **Tests:** component — four states; notes shown as plain text; edit hidden without
    `submissions.review`.
  - **Added (P6-PL-01):** backend P6-BE-12 had no screen.
  - **Built (2026-12-16):** `/developers` and `/developers/[developerId]` (`features/developers/`, gated by `submissions.view`; listed under Submissions in the sidebar). The list: developer (linked, with the contact name), email with a Verified or Not verified badge (the new `emailVerification` kind of the status map), submissions, games, last submission and first seen; search by name or email, a verified-email filter, sort by name, last submission or first seen; no New button, as a submission makes the developer. The detail: Details (contact, email, website opened in a new tab with `noopener noreferrer`, email verified, first seen, last submission), the submissions newest first with their status badges (linked once P6-AD-03 builds the review screen), the games made from them linked to their editors, and **Internal notes**: a form that sends `{ internalNotes, updatedAt }` (`PATCH /developers/{id}`, up to 10,000 characters) with `submissions.review`, plain text without. A missing id shows "This developer does not exist".
  - **Tests (passed, 2026-12-16):** `features/developers/components/developers-screen.test.tsx` (loading then the rows with counts and links; the verified filter and name sort through the URL; empty; error with request id), `developer-screen.test.tsx` (loading then who the developer is; submissions with their status and games linked to the editor; no submissions, games or notes; notes saved with the loaded `updatedAt`; notes as plain text and no form without `submissions.review`; an unknown id; error with request id), `app/(panel)/developers/page.test.tsx`. Playwright `tests/developers.spec.ts` (a submission reviewer finds a seeded developer, opens it, saves notes kept after a reload; a game manager sees them read only; axe on both screens), the role matrix and the accessibility scan.

### End-to-end

- [x] **P6-AD-09 — Phase 6 end-to-end suite**
  - **Do:** Spec scenario 17: a developer submits a game on the public site (frontend fixture), the reviewer
    opens it, previews it, approves it and converts it to a draft; the game is not public. Also: request
    changes and reject paths with their emails captured by the test mail catcher; a submission with a
    malicious archive shows as rejected by the scan; submitted text with a script tag renders as text;
    contact and game report triage; Hide game from a report. Extend the role matrix (Submission Reviewer).
    Accessibility scan of new screens.
  - **Where:** `apps/admin/tests/` (scenario 17 itself is P6-PL-04's, in `tests/e2e/scenarios/`)
  - **Depends on:** all steps above; frontend Phase 6.
  - **Done when:** the suite passes in CI.
  - **Tests:** this step is the tests.
  - **Built (2026-12-16):** `tests/submissions.spec.ts` with `tests/support/submissions.ts`, which sends a real submission the way the website does: it seeds the developer and a `PENDING_EMAIL_VERIFICATION` submission with its upload and email tokens (only their hashes stored), uploads each file through the public routes (`x-submission-token`, the signed `PUT`), confirms the email, finishes the uploads and waits for the worker's scan; it reads a developer email from the queued `send-email` job and, when `SMTP_HOST` is set, from the mail catcher too; it removes the submission, its developer and the link from a converted game's first build after each test. Four tests: (1) a Submission Reviewer finds the submission in the queue (Needs review, search), reads a `<script>` description as text, sees the WebP screenshot from the API, downloads the clean ZIP, opens the preview (the page's `frame-src` names the game hosts, the queue's does not; the game plays in the frame and its requests carry no panel cookie), approves with the email preview, the developer's approval email is queued, converts, lands on the read-only editor with the banner and its link back; the game is a `DRAFT`, its public page 404 and `PATCH` 403 for the reviewer; axe on the queue, review, preview and editor. (2) Request changes with the message, then reject with a common reason; both emails with their texts. (3) A second reviewer approves in another browser first: the first gets the 409 note ("it is now Approved"), reloads and is offered Convert. (4) `evil-path-traversal.zip` (the shared unsafe fixture) is rejected by the scan: under the Rejected filter with the Unsafe scan badge, the rejection note naming the automatic check of the file, no decision, no preview and the preview page frames nothing; a Game Manager reads it with no actions or downloads and is sent to the no-access page for the preview. The role matrix gains `/submissions`, a seeded submission's review and preview screens, an unknown submission and the two API routes for every role (the preview for `submissions.review` only); the accessibility scan gains `/submissions`. Contact and game report triage and Hide game are `tests/inboxes.spec.ts` (P6-AD-06, P6-AD-07). Scenario 17 through the public site and the real game proxy stays P6-PL-04's.
  - **Tests (passed, 2026-12-16):** `tests/submissions.spec.ts` on Desktop Chromium, Desktop WebKit and Desktop Firefox (4 passed on each). The whole admin Desktop Chromium project: 221 passed, 1 failed, `tests/inboxes.spec.ts` "a contact message is triaged…" (the new note showed twice for a moment, a strict-mode match; untouched by this work), which then passed 3 times out of 3 on its own (`--repeat-each 3`, 6 passed). The whole admin unit suite (250 files, 1,823 tests); the API's `submissions.admin.integration.test.ts` and `games.routes.integration.test.ts` (39 passed).

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Allowed submission transitions as seen by the UI, waiting-time formatting | Vitest |
| Integration | Review actions, conversion and inbox updates against the real API and mail catcher (through the end-to-end environment) | Playwright |
| End-to-end | Scenario 17; request-changes and reject paths; unsafe submission; inbox triage; role matrix | Playwright |
| Manual checks | Review a real developer-style submission from start to finish; read the emails as a developer would | — |

## Definition of done

- [x] All steps ticked.
- [x] All tests listed above pass in CI (CI run 49926811709 on `6279a81`, all nine jobs green, 2026-12-16).
- [x] Lint and type-check pass.
- [x] kyp docs updated: [../screens.md](../screens.md), [../roles-and-permissions.md](../roles-and-permissions.md),
      [../security.md](../security.md), [../folder-structure.md](../folder-structure.md).

## Docs to update when this plan is finished

- [../folder-structure.md](../folder-structure.md) — new shared components (`notes-thread`, `status-timeline`).
- [../README.md](../README.md), [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| Real developer emails (not the tests) | The owner's Gmail address and app password (Gmail is the chosen SMTP server) | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-16 | Reviewed in the Phase 5 phase review (P5-PL-05): notes for P6-PL-01 under "Review notes from P5-PL-05". |
| 2026-12-16 | P6-PL-01: reviewed at phase start against the code; "Decided (P6-PL-01)" lines from decision 0028; fixed the sidebar and test paths; added P6-AD-10 (settings) and P6-AD-11 (developers). |
| 2026-12-16 | P6-AD-01 done: `NotesThread` and `StatusTimeline`, with the waiting-time formatter and the `AWAITING_FILES` and `EXPIRED` badges for the later screens. |
| 2026-12-16 | P6-AD-06 and P6-AD-07 done: the contact and game reports inboxes with a shared drawer opened from `?open=`, triage, notes and history; Hide game disables the game and resolves the report with the same reason. |
| 2026-12-16 | P6-AD-08 done before P6-AD-02: the Submissions and Inbox sidebar groups with count badges and the dashboard's "Waiting for you" card; the Submissions links wait for `/submissions`. |
| 2026-12-16 | P6-AD-10 done: Submissions, Email (with the test send) and Contact form settings; the games list's Address check filter and failing marker. P6-AD-11 done: developers list and detail with internal notes. The whole admin Desktop Chromium project passes (217 tests). |
| 2026-12-16 | P6-AD-02 to P6-AD-05 and P6-AD-09 done: the submissions queue, the review screen with the private preview on its own route (`/submissions/[id]/preview`, the second route whose `frame-src` names the game hosts), the review actions with email previews and the 409 note, convert to draft game with the editor's banner (the admin game gains `sourceSubmissionId`), and `tests/submissions.spec.ts` with the role matrix and accessibility rows. Every step is ticked; CI is left. |
| 2026-12-16 | P6-PL-05: definition of done complete (CI run 49926811709 on `6279a81`, all nine jobs green, 2026-12-16); status `Blocked` only by real email delivery (the owner's Gmail details). |
