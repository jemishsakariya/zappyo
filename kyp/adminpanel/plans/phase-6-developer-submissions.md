# Phase 6 — Developer Submission System · Admin panel

| | |
|---|---|
| **Status** | In progress |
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

- [ ] **P6-AD-02 — Submissions queue**
  - **Do:** Build `/submissions`: table (game title, developer, game type, status, scan result, submitted,
    waiting time). Default filter "Needs review". Filters: status, game type. Search by title, developer or email.
  - **Where:** `features/submissions/`, `app/(panel)/submissions/`
  - **Depends on:** Phase 1 `DataTable`; backend submissions list endpoint.
  - **Done when:** the queue works with server paging and URL state.
  - **Tests:** component — four states; status badges use the submission mapping; gated by `submissions.view`.

- [ ] **P6-AD-03 — Submission review screen**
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

- [ ] **P6-AD-04 — Review actions**
  - **Do:** Build the actions: **Request changes** (message to the developer, required), **Approve**,
    **Reject** (reason required, with common reasons to pick from plus free text). Each dialog shows a
    read-only preview of the email the developer will get. Actions follow the allowed status changes only.
  - **Where:** `features/submissions/components/review-actions.tsx`
  - **Depends on:** P6-AD-03; backend review endpoints and email preview endpoint.
  - **Done when:** each action changes the status, adds a timeline entry and sends the email.
  - **Tests:** component — reason required for reject; actions hidden without `submissions.review`; only
    valid transitions offered per status; `409` when another reviewer acted first.

- [ ] **P6-AD-05 — Convert to draft game**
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

### Inboxes

- [ ] **P6-AD-06 — Contact inbox**
  - **Do:** Build `/inbox/contact`: table (subject, name, inquiry type, status, priority, received) and a
    drawer with the full message, notes thread, status and priority controls, resolution history. A "Reply by
    email" button opens the admin's own mail app with the address filled in; replies are not sent from the panel.
  - **Where:** `features/contact/`, `app/(panel)/inbox/contact/`
  - **Depends on:** P6-AD-01; backend contact submissions endpoints.
  - **Done when:** a message can be triaged, noted and resolved.
  - **Tests:** component — four states; message text shown as plain text; status and priority changes save;
    gated by `contact.manage`.

- [ ] **P6-AD-07 — Game reports inbox**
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

### Awareness

- [ ] **P6-AD-08 — Sidebar count badges and dashboard card**
  - **Do:** Show counts on the sidebar items: submissions needing review, open contact messages, open game
    reports. Add a "Waiting for you" card to the dashboard. Counts are shown only to users who can open the
    item. Refresh on navigation and at a calm interval.
  - **Where:** `lib/navigation.ts`, `components/layout/sidebar-nav.tsx`, `features/dashboard/`; counts from `GET /v1/admin/inbox-counts`
  - **Depends on:** P6-AD-02, P6-AD-06, P6-AD-07; backend counts endpoint.
  - **Done when:** counts match the default filters of each list.
  - **Tests:** component — no badge at zero; counts hidden without the permission.

### Settings and developers

- [ ] **P6-AD-10 — Submissions, email and contact settings**
  - **Do:** Settings forms for the `submissions` group (open or closed, allowed game types, limits), the
    `email` group (sender name, reply-to, staff addresses, "Send a test email") and the `contact` group
    (inquiry types: add, rename, reorder, remove). Gated by `settings.manage`.
  - **Where:** `features/settings/`, `app/(panel)/settings/`.
  - **Depends on:** backend P6-BE-03, P6-BE-13, P6-BE-15.
  - **Done when:** each value can be changed from the panel and the public site follows it.
  - **Tests:** component — invalid email addresses refused; inquiry keys unique; the closed switch explains
    that the terms page must be published too. Playwright — change and save each group; the test send
    shows its result.
  - **Added (P6-PL-01):** the P5-PL-05 review found no step that edits these settings.

- [ ] **P6-AD-11 — Developers list and detail**
  - **Do:** `/developers`: table (name, email with verified marker, submissions, games, last submission)
    and a detail page with the developer's submissions and games and editable internal notes.
  - **Where:** `features/developers/`, `app/(panel)/developers/`.
  - **Depends on:** backend P6-BE-12.
  - **Done when:** staff can see a developer's whole history.
  - **Tests:** component — four states; notes shown as plain text; edit hidden without
    `submissions.review`.
  - **Added (P6-PL-01):** backend P6-BE-12 had no screen.

### End-to-end

- [ ] **P6-AD-09 — Phase 6 end-to-end suite**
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

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Allowed submission transitions as seen by the UI, waiting-time formatting | Vitest |
| Integration | Review actions, conversion and inbox updates against the real API and mail catcher (through the end-to-end environment) | Playwright |
| End-to-end | Scenario 17; request-changes and reject paths; unsafe submission; inbox triage; role matrix | Playwright |
| Manual checks | Review a real developer-style submission from start to finish; read the emails as a developer would | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] kyp docs updated: [../screens.md](../screens.md), [../roles-and-permissions.md](../roles-and-permissions.md),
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
