# Phase 6 — Developer Submission System · Frontend

| | |
|---|---|
| **Status** | In progress |
| **Area** | Frontend |
| **Depends on** | Frontend Phases 1, 3 and 4 done (shell, forms, rich text, CMS content). Backend Phase 6: submission, upload session, email verification, contact and game report endpoints. SMTP details from the owner for real emails. |
| **Last updated** | 2026-12-16 |

## Goal

At the end of this plan a game developer can open `/submit-game`, read what Zappyo expects, fill in the
submission form, upload a large game ZIP in resumable chunks straight to private storage, and confirm their
email. Visitors can send a message through the contact form and report a problem with a game.

## Read first

- [../prototype-reference.md](../prototype-reference.md) (the "Make games?" block and "Report a problem")
- [../ui-ux-design-system.md](../ui-ux-design-system.md) (inputs, dialog, states)
- [../conventions.md](../conventions.md) (section 4, forms)
- [../security.md](../security.md) (sections 5, 6 and 11)
- [../../backend/api-design.md](../../backend/api-design.md), [../../backend/game-pipeline.md](../../backend/game-pipeline.md)

## In scope / Out of scope

- **In:** the `/submit-game` page and form, resumable upload with Uppy, bot protection, the email
  verification pages, the submissions-closed state, the `/contact-us` form, the game report dialog.
- **Out:** reviewing submissions (admin panel plan); scanning and processing uploads (backend); a developer
  dashboard and revenue sharing (future — nothing here should block it); emails themselves (backend).

## Review notes from P5-PL-05 (2026-12-16)

The Phase 5 phase review checked this plan against the code. P6-PL-01 settles each note below (in a decision record where it is a choice) and moves it into its step before any code is written.

**Settled in P6-PL-01 (2026-12-16):** every note below is decided in [decision 0028](../../decisions/0028-phase-6-submission-rules.md); the steps follow it where they differ.

- **P6-FE-01 and P6-FE-07:** the homepage's "Make games?" block already links to `/submit-game` (`DeveloperBlock`); `STATIC_SEO_ROUTE_KEYS` (`packages/validation/src/seo/seo.schemas.ts`) and `STATIC_SITEMAP_PATHS` (`apps/api/src/modules/seo/sitemap.service.ts`) leave out `submit-game` and `contact-us`; remove `KNOWN_PHASE_6_GAPS` from `apps/web/tests/site-wide/crawl.spec.ts` and add `/submit-game/verify` to its unindexed paths.
- **P6-FE-03:** the website's `connect-src` is `'self'` plus the ad sources (`apps/web/lib/security-headers.ts`) and `apps/web/lib/config.ts` has no storage upload address, so direct part uploads would be refused: allow the storage origin on `/submit-game` only. The admin upload client (`apps/admin/services/upload-client.ts`) is tied to the admin API client: share it through a package or copy it, and say which.
- **P6-FE-04 and P6-FE-08:** the report endpoint needs the bot check too (P6-BE-14), but the widget and its CSP are planned only for the submission and contact pages. Since Phase 5 the proxy passes per-request sources (`adSources` in `proxy.ts`) and the policy is still report-only: add a bot-check source for the pages that need it, game pages included, and the widget to P6-FE-08.
- **P6-FE-06:** the footer comes only from the admin menus (`features/navigation/components/site-footer.tsx`) and the developer block is an admin-placed `DEVELOPER_CTA` section, so a setting cannot hide them without new code: decide how they follow the setting. A test that flips a site-wide setting goes in `apps/web/tests/site-wide/` or `SITE_WIDE_TESTS`.
- **Missing step:** no step builds the developer's status page (P6-BE-07's emailed link) or the re-upload page after "changes requested" (P6-BE-10).
- **P6-FE-08:** the player's error and timeout screens are in the shared `packages/game-adapters/src/player/game-player-stage.tsx` (the admin preview uses it too), not `features/game`: add an optional "Report" action to it.

## Steps

### Submission page

- [ ] **P6-FE-01 — `/submit-game` page content**
  - **Do:** Build the page: why publish on Zappyo, supported game technologies, submission and technical
    requirements, the review process, intellectual property requirements, monetization note, developer
    contact, and developer FAQs. Text comes from the CMS page and FAQ group, the allowed game types and
    size limits come from settings. Link the homepage "Submit your game" button and the footer link here.
  - **Where:** `apps/web/app/(content)/submit-game/`, `apps/web/features/submissions/`.
  - **Decided (P6-PL-01):** text from the `submission-guidelines` page and the `DEVELOPER` FAQ scope, a link to `developer-terms`; add `submit-game` and `contact-us` to `STATIC_SEO_ROUTE_KEYS` and `STATIC_SITEMAP_PATHS`; remove `KNOWN_PHASE_6_GAPS` from the crawl test (0028 section 3).
  - **Depends on:** Phase 4 CMS and FAQ; backend settings.
  - **Done when:** the page is server-rendered, indexable, and shows the current limits without a code
    change.
  - **Tests:** Playwright — content present with JavaScript disabled; limits match settings; metadata and
    breadcrumb present; axe passes.

- [ ] **P6-FE-02 — Submission form**
  - **Do:** Build the form with React Hook Form and the shared Zod schema: developer or studio name,
    contact name, email, website, game title, description, game type, proposed categories, external game
    or demo URL, supported devices, controls, licensing information, existing ads or third-party SDKs,
    notes, the distribution-rights confirmation and the agreement to the developer terms (both required,
    with links). Group fields into clear sections; show errors next to fields; keep entered data if a
    request fails; send an `Idempotency-Key`.
  - **Where:** `apps/web/features/submissions/components/`.
  - **Depends on:** P6-FE-01; `@zappyo/validation` submission schema.
  - **Done when:** a valid form creates a submission and an invalid one explains exactly what to fix.
  - **Tests:** component — each required field's message; URL and email validation; both checkboxes
    required; submit disabled while sending; focus moves to the first error. Playwright — fill and submit
    successfully; a double click creates one submission; a server validation error is shown on the right
    field.

- [ ] **P6-FE-03 — Resumable file uploads**
  - **Do:** Add Uppy with S3 multipart upload for the game ZIP, the icon and screenshots. The API issues
    the upload session and signed part URLs; bytes go straight to quarantine storage. Show per-file
    progress, pause, resume, retry and cancel. Check type and size in the browser first for a quick
    message. Load the uploader code only on this page, on demand.
  - **Where:** `apps/web/features/submissions/components/`, `apps/web/features/submissions/lib/`.
  - **Decided (P6-PL-01):** the shared `@zappyo/upload-client` package (moved out of the admin), no Uppy; the storage upload origin in `connect-src` on the developer pages only (0028 section 8).
  - **Depends on:** P6-FE-02; backend upload session endpoints.
  - **Plan change (P2-AD-02):** the admin panel chose its own small upload client over Uppy, because the
    API creates and completes each multipart upload itself and Uppy 6 does both in the browser
    ([AD-0009](../../adminpanel/decisions/AD-0009-our-own-upload-client-instead-of-uppy.md)). Review this
    choice when the phase starts; that client (`apps/admin/services/upload-client.ts`) is a good model.
  - **Partly built (2026-12-16):** the shared client, `packages/upload-client` (`@zappyo/upload-client`):
    `uploadFile` and `resumeFile` take the app's API calls (`openSession` or `readSession`, `signParts`,
    `completeSession`, `abortSession`, `maxPartsPerSigning`, `isConnectionError`) and do the slicing,
    `concurrentParts` parts in flight at once (default 1; the first failure stops the others and aborts the
    session), progress over the whole file, retries with pauses, re-signing an expired URL once, pause
    (`UploadPausedError` as the abort reason) and a lost connection (`ConnectionLostError`) keeping a
    `resumable` session, and cancel aborting it. The admin panel uses it through its adapter
    (`apps/admin/services/upload-client.ts`). The storage upload origin is in `connect-src` on
    `/submit-game` and `/submit-game/status` (see P6-FE-04). Still to build: the website's adapter over the
    public submission upload routes (upload token), the form's upload areas and their browser checks.
  - **Tests (passed, 2026-12-16):** unit — `packages/upload-client`: `upload-file.test.ts` 21 (slicing and
    the short last part, progress totals, batches of signed URLs, retry after a network or server failure,
    giving up, a refused part not retried, re-signing, cancel calls abort, parallel parts in part order and
    a failure stopping the parts in flight, pause and a lost connection keeping the session, pause then
    resume to the end, resume of a closed session refused), `xhr-part-sender.test.ts` 4, `retry.test.ts` 3
    (the abortable wait, which failures are retried); coverage 97.7% of lines. The admin's unit
    tests (`services/`, `components/upload/`, 144) and its upload browser tests (Desktop Chromium, 20) pass
    on the package.
  - **Done when:** a large ZIP uploads with visible progress, survives a dropped connection, and no file
    byte goes through the website or API server.
  - **Tests:** unit — client checks for type and size against the settings. Playwright — upload the small
    fixture ZIP and see 100%; an oversized file is refused with the limit in the message; a wrong file type
    is refused; a simulated network drop then resume completes; cancel stops the upload and tells the API;
    requests for file parts go to the storage host, not to `/api`.

- [ ] **P6-FE-04 — Bot protection and friendly limits**
  - **Do:** Add the bot-protection widget chosen with the backend to the submission and contact forms,
    behind a small adapter and loaded on demand. Show clear messages for rate limits (`429` with the wait
    time) and for a failed bot check. Add the widget's hosts to the CSP only on these pages.
  - **Where:** `apps/web/features/submissions/`, `apps/web/features/contact/`, CSP builder.
  - **Decided (P6-PL-01):** Turnstile (decision 0029) on the submission, contact, registration and report forms; its origin added by the proxy on those pages and game pages (0028 section 8).
  - **Depends on:** P6-FE-02; backend choice of bot protection.
  - **Done when:** a normal person is not blocked and a rate-limited one is told when to try again.
  - **Tests:** component — the rate-limit message shows the wait time. Playwright — with the test key the
    form submits; a failed check shows a message and keeps the form data; no CSP violation.
  - **Partly built (2026-12-16):** the widget adapter, `apps/web/features/bot-check/` (`useBotCheck(siteKey)`
    and `<BotCheck>`; script loaded on demand, explicit render, token, `reset()` after a refused submit,
    a clear message with "Try again" when the script cannot load), the site key `BOT_CHECK_SITE_KEY` in
    `lib/config.ts` (default: the test key), a gallery demo `/internal/gallery/bot-check`, and the CSP per
    page (`lib/page-csp-sources.ts`, passed by `proxy.ts`): `https://challenges.cloudflare.com` in
    `script-src` and `frame-src` on `/submit-game`, `/submit-game/verify`, `/contact-us`, `/register` and game
    pages; the storage upload origin (`STORAGE_UPLOAD_ORIGIN`) in `connect-src` on `/submit-game` and
    `/submit-game/status` ([FE-0030](../decisions/FE-0030-bot-check-adapter-and-per-page-csp-sources.md)).
    Browser tests fake the widget with `fakeBotCheck` (`tests/support/bot-check-fake.ts`). Still to build:
    the widget in the forms, the rate-limit message.
  - **Tests (passed, 2026-12-16):** unit — `features/bot-check/lib/turnstile-script.test.ts` 5,
    `components/bot-check.test.tsx` 6 (explicit render with the site key and the token, reset after a
    refused submit, an expired token, the unavailable message and retry, a failed check, removal), `lib/page-csp-sources.test.ts`, `lib/security-headers.test.ts`, `proxy.test.ts`,
    `lib/config.test.ts` (upload origin fallback, site key). Playwright (Desktop and Phone Chromium) —
    `tests/bot-check.spec.ts` 4 (pass then reset, a failed check, an unreachable script then "Try again",
    axe in both themes; the bot-check sources in the header and no CSP violation) and
    `tests/security-headers.spec.ts` (each page kind gets exactly its own sources).

- [ ] **P6-FE-05 — Email verification pages**
  - **Do:** After submitting, show a "Check your email" state with the address and a resend action. Build
    `/submit-game/verify`: reads the token from the URL, asks the API, and shows success ("Your game is in
    the review queue"), expired (with resend) or invalid. `noindex`.
  - **Where:** `apps/web/app/(content)/submit-game/verify/`, `apps/web/features/submissions/`.
  - **Depends on:** P6-FE-02; backend verification endpoint.
  - **Done when:** a developer who clicks the email link sees a clear result in every case.
  - **Tests:** Playwright — valid token shows success; expired token shows resend and resend works; garbage
    token shows invalid; the page is `noindex`; the token is not kept in any link on the page.

- [ ] **P6-FE-06 — Submissions closed state**
  - **Do:** When submissions are turned off in settings, the page still explains the programme but replaces
    the form with a clear notice; the homepage "Make games?" block and footer link follow the same setting.
  - **Where:** `apps/web/features/submissions/`, `apps/web/features/home/`, `features/navigation/`.
  - **Decided (P6-PL-01):** `submissionsOpen` in the public settings; `DeveloperBlock` renders nothing and the footer drops `/submit-game` links when closed; the test goes in `apps/web/tests/site-wide/` (0028 sections 3 and 8).
  - **Depends on:** P6-FE-01.
  - **Done when:** one setting opens and closes submissions everywhere on the site.
  - **Tests:** Playwright — with the setting off, no form is rendered and the notice shows; the home block
    is hidden; turning it on restores both after revalidation.

- [ ] **P6-FE-09 — Developer status and re-upload page**
  - **Do:** Build `/submit-game/status`: reads the status token from the emailed link, removes it from the
    address, and shows the submission's public status, dates and the reviewer's change request. When changes
    are requested it offers the upload area again (a fresh upload token from the API) and "Send for review"
    (uploads finished). `noindex`, no referrer.
  - **Where:** `apps/web/app/(content)/submit-game/status/`, `apps/web/features/submissions/`.
  - **Depends on:** P6-FE-03; backend P6-BE-07 and P6-BE-10.
  - **Done when:** a developer can follow their submission and answer a change request from the email link.
  - **Tests:** Playwright — a valid token shows the status; a bad token shows "link not valid"; with changes
    requested the message shows and a new upload returns the submission to scanning; the token is not in
    the address or any link afterwards; the page is `noindex`.
  - **Added (P6-PL-01):** the P5-PL-05 review found no step for this page.

### Contact and reports

- [ ] **P6-FE-07 — Contact form**
  - **Do:** Build `/contact-us`: page text from the CMS, then the form with name, email, subject, message
    and the inquiry type list from settings. Success state, error state, idempotency, bot protection.
  - **Where:** `apps/web/app/(content)/contact-us/`, `apps/web/features/contact/`.
  - **Depends on:** P6-FE-04; backend contact endpoint.
  - **Done when:** a visitor can send a message and gets a clear confirmation.
  - **Tests:** component — validation messages; inquiry types from data. Playwright — send successfully;
    rate limit message; markup in the message is sent as plain text.

- [ ] **P6-FE-08 — Game report dialog**
  - **Do:** Build `ReportGameDialog`, opened from "Report a problem" on the game page and from the player's
    error and timeout states (with "Game not loading" pre-selected). Reasons: game not loading, broken
    controls, inappropriate content, copyright concern, misleading content, advertising concern, other.
    Optional details and email. It attaches the game id, the active build id and basic browser information
    automatically. Show the link now that the dialog exists. Confirm with a toast.
  - **Where:** `apps/web/features/game/components/`, `packages/game-adapters/src/player/game-player-stage.tsx` (optional `onReport`).
  - **Depends on:** backend game report endpoint; Phase 3 game page.
  - **Done when:** a report made on the site appears for admins with the game and reason attached.
  - **Tests:** component — reason required; pre-selection from the player error; dialog focus trap and Esc.
    Playwright — open from the game page, send, see the confirmation; open from a timeout state with the
    reason pre-selected; rate limit message.
  - **Partly built (2026-12-16):** `GamePlayerStage` and `GamePlayer` take an optional
    `onReport(reason)` (renamed from the unused `onReportProblem`); the problem, timeout and error screens
    show "Report a problem", which calls it with `NOT_LOADING` (`NOT_LOADING_REPORT_REASON`). The admin
    preview passes none and is unchanged. Still to build: the dialog, and passing `onReport` from
    `features/game/components/player-frame.tsx`.
  - **Tests (passed, 2026-12-16):** component — `packages/game-adapters/src/player/game-player.test.tsx`
    (report on the timeout, error and set-up-wrong screens with `NOT_LOADING`, Retry before Report, no
    report button without `onReport`); package coverage 99.9% of lines.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Client file checks, form schema use | Vitest |
| Component | Submission form, contact form, report dialog, messages and states | Vitest + Testing Library |
| End-to-end | Full submission with upload, resume after a drop, verification pages, closed state, contact form, report dialog, rate limits | Playwright (desktop and phone) |
| Manual checks | Upload a ZIP of several hundred megabytes on a slow connection; submit from a phone; read the verification email on a real mailbox | — |

## Definition of done

- [ ] All steps ticked.
- [ ] All tests listed above pass in CI.
- [ ] Lint and type-check pass.
- [ ] The spec scenario "Developer submits a game" passes from the public side.
- [ ] kyp docs updated (see below).

## Docs to update when this plan is finished

- [../routing-and-rendering.md](../routing-and-rendering.md) — submission and contact routes.
- [../security.md](../security.md) — upload and bot-protection notes.
- [../ui-ux-design-system.md](../ui-ux-design-system.md) — upload and form components.
- [../prototype-reference.md](../prototype-reference.md) — "Report a problem" as built.
- [README.md](./README.md) and the root roadmap — status.

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| P6-FE-05 (real email check only) | The owner's Gmail address and app password (Gmail is the chosen SMTP server) (open question 5). Until then, tests read the verification link from the test mail catcher. | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-06 | P2-AD-02: note on P6-FE-03 (the admin panel's own upload client instead of Uppy, AD-0009). |
| 2026-12-16 | Reviewed in the Phase 5 phase review (P5-PL-05): notes for P6-PL-01 under "Review notes from P5-PL-05". |
| 2026-12-16 | P6-PL-01: reviewed at phase start against the code; "Decided (P6-PL-01)" lines from decision 0028; added P6-FE-09 (developer status and re-upload page). |
| 2026-12-16 | P6-FE-03 partly built: the shared `@zappyo/upload-client` package (moved out of the admin panel, with parallel parts) and its unit tests; the admin panel switched to it. |
| 2026-12-16 | P6-FE-08 partly built: the player's optional `onReport` ("Report a problem" on its problem, timeout and error screens) and its component tests. |
| 2026-12-16 | P6-FE-04 partly built: the bot-check adapter and its browser-test fake, the CSP sources per page (bot check on the protected-form and game pages, the upload origin on the developer pages); FE-0030. |
