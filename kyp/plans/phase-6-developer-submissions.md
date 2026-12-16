# Phase 6 — Developer Submission System · Platform overview

| | |
|---|---|
| **Status** | Blocked (built and tested, CI green on 6279a81; real email delivery waits for the owner's Gmail address and app password) |
| **Area** | Platform (cross-area overview) |
| **Depends on** | Phase 2 (upload pipeline) and Phase 4 (CMS pages for terms and guidelines) done |
| **Last updated** | 2026-12-16 |

## Goal

At the end of Phase 6 an outside developer can submit a game through `/submit-game`, verify their email, and
have the build scanned in quarantine; reviewers handle it in the admin panel — notes, request changes,
approve or reject, with emails to the developer — and turn an approved submission into a draft game. The
contact form and game reports work the same managed way.

## Read first

- [../project-understanding.md](../project-understanding.md) — sections 5.7 and 5.9
- [../backend/game-pipeline.md](../backend/game-pipeline.md) — the pipeline that submissions reuse
- [../security.md](../security.md) — sections 4.2 and 4.3
- [../backend/jobs-and-worker.md](../backend/jobs-and-worker.md) — the email queue

## Area plans for this phase

| Area | Plan | Builds |
|---|---|---|
| Backend | [backend/plans/phase-6-developer-submissions.md](../backend/plans/phase-6-developer-submissions.md) | Submissions, developers, email verification, review workflow, conversion to a draft game, email jobs, contact messages, game reports |
| Frontend | [frontend/plans/phase-6-developer-submissions.md](../frontend/plans/phase-6-developer-submissions.md) | The `/submit-game` page and form with resumable upload, verification pages, contact form, game report dialog |
| Admin panel | [adminpanel/plans/phase-6-developer-submissions.md](../adminpanel/plans/phase-6-developer-submissions.md) | Submissions queue and review screen, conversion to draft, developer emails, contact and game-report inboxes |

## In scope / Out of scope

- **In:** the public submission path, email sending, bot protection on public forms, end-to-end scenarios 16
  and 17.
- **Out:** a developer login or dashboard and revenue sharing. The data model keeps a `developers` record
  separate from the submission so these can be added later without a rewrite.

## Order of work

```text
1. Platform: PL-01 → PL-03     (phase review, mail catcher, bot protection)
2. Backend: email jobs → submissions and verification → pipeline reuse → review workflow → conversion → contact and reports
3. Frontend: submit page and form → verification pages → contact form → report dialog
   Admin panel: submissions queue → review screen → conversion → inboxes
4. Platform: PL-04 → PL-05     (e2e, phase review)
```

## Review notes from P5-PL-05 (2026-12-16)

The Phase 5 phase review checked this plan against the code. P6-PL-01 settles each note below (in a decision record where it is a choice) and moves it into its step before any code is written.

**Settled in P6-PL-01 (2026-12-16):** every note below is decided in [decision 0028](../decisions/0028-phase-6-submission-rules.md) and moved into its step.

- **P6-PL-01, page texts:** `submit-game` and `contact-us` are in `RESERVED_SLUGS` (`packages/validation/src/routes/public-paths.ts`), so no CMS page can live at those addresses; the seeded drafts are `developer-terms` and `submission-guidelines` (`packages/database/src/seed/policy-pages.ts`) and the FAQ scope `DEVELOPER` exists. Name the CMS page and FAQ group each form page reads.
- **P6-PL-01, terms version:** decide whether the accepted "terms version" is the `developer-terms` page's revision or a settings value.
- **P6-PL-03, registration:** `kyp/security.md` gives player registration a bot check "from Phase 6", but this step lists only the submission, contact and report forms. Add registration here or change security.md.
- **P6-PL-04 and P6-AD-09:** both write scenario 17. P6-PL-04 owns it (as P5-PL-04 owned 19 and 23); P6-AD-09 refers to it.

## Steps

- [x] **P6-PL-01 — Review this phase's plans**
  - **Do:** Read all four Phase 6 plans against the code from Phases 1–5 and correct them. Confirm the
    `Proposed` decisions this phase depends on. Confirm with the owner the submission limits (file size,
    submissions per email per day) and the developer terms page content.
  - **Where:** `kyp/plans/`, area `plans/` folders.
  - **Depends on:** Phase 4.
  - **Done when:** each plan's change log has a "reviewed at phase start" line.
  - **Tests:** none (documentation step).
  - **Done (2026-12-16):** the four plans were read against the code; [decision 0028](../decisions/0028-phase-6-submission-rules.md) settles every P5-PL-05 note. The owner's limits are recorded as panel settings with defaults (0028 section 3) that the owner can change; the developer terms keep their Blocked row (legal review), and submissions stay closed on the site until that page is published.

- [x] **P6-PL-02 — Local mail catcher**
  - **Do:** Add a mail-catching SMTP service (for example Mailpit) to Docker Compose and point the
    development and CI `SMTP_*` variables at it, so emails can be read by tests and never leave the machine.
  - **Where:** `docker-compose.yml`, `.env.example`, [../getting-started.md](../getting-started.md).
  - **Depends on:** P6-PL-01.
  - **Done when:** an email sent by the worker appears in the mail catcher's inbox and its API.
  - **Tests:** an integration test sends a test email and reads it back through the mail catcher's API.
  - **Built (2026-12-16):** Mailpit `v1.28.0` in `docker-compose.yml` (SMTP 1025, inbox and API 8025, both on
    127.0.0.1); `.env.example` points `SMTP_*` at it and adds `MAILPIT_URL` (test only, never passed to the
    app containers by the image smoke test, which sends a local `SMTP_HOST` to the `mailpit` service). The
    worker tests get it through `inject('mailpit')` and read emails with `test/helpers/mailpit.ts`.
  - **Tests (passed, 2026-12-16):** `apps/worker/src/email/mailpit.integration.test.ts` queues an invite, the
    worker sends it over SMTP, and the test reads subject, sender, recipient, link and escaped HTML back
    through Mailpit's API; `scripts/src/docker/smoke-plan.test.ts` covers the mail server mapping.

- [x] **P6-PL-03 — Bot protection for public forms**
  - **Do:** Add Cloudflare Turnstile (or the equivalent chosen by the owner) to the submission, contact,
    report and player registration forms (decision 0028 section 7): a widget in the browser and token verification in the API. Provide a test mode with the
    provider's always-pass and always-fail keys. Record the choice as a decision.
  - **Where:** `apps/web` forms, `apps/api` common, `.env.example`, `kyp/decisions/`.
  - **Depends on:** P6-PL-01.
  - **Done when:** a form post without a valid token is refused, and the content security policy allows only
    the widget's own domain.
  - **Tests:** integration tests for missing, invalid and valid tokens; rate-limit test for repeated posts
    from one address.
  - **Built, API side (2026-12-16):** `apps/api/src/common/bot-check/` (`turnstile.ts` maps Cloudflare's
    `siteverify` answer; `bot-check.ts` fails closed and adds the route switch `config: { botCheck: true }`),
    `BOT_CHECK_MODE` and `BOT_CHECK_SECRET_KEY` in the API config (test mode refused in production; the secret
    required in Turnstile mode), `.env.example` (test mode, Cloudflare's always-pass test secret and site
    key), `botCheckToken` in `PlayerRegisterBodySchema` and the check on `POST /v1/auth/register`; the
    Playwright API servers run `BOT_CHECK_MODE=test` and the website test helper `registerPlayer` sends the
    dummy token. The submission, contact and report routes turn it on as they are built. **Left for the
    website step:** the widget on `/register` and the other forms, and the CSP sources (decision 0028 section 8);
    until the register form sends `botCheckToken`, the API refuses it with `403 BOT_CHECK_FAILED`.
  - **Tests (passed, 2026-12-16), API side:** unit `apps/api/src/common/bot-check/bot-check.test.ts`
    (siteverify request, every error-code mapping, HTTP error, unreadable answer, network error, timeout,
    test mode) and `src/config/config.test.ts` (modes, required secret, test mode refused in production);
    integration `src/modules/player-auth/player-auth.routes.integration.test.ts` (missing and wrong token
    `403`, nothing created; the dummy token passes; the existing `register` rate-limit test) and
    `account.integration.test.ts`.
  - **Built, register form (2026-12-16):** `/register` renders the widget (`features/bot-check`, FE-0030) and
    sends `botCheckToken`; it waits for the check, maps `BOT_CHECK_FAILED`/`BOT_CHECK_UNAVAILABLE` to plain
    messages and runs the check again after any refused send. The contact, report and submission forms add
    it with their own steps (P6-FE-02, P6-FE-07, P6-FE-08).
  - **Tests (passed, 2026-12-16), register form:** `features/account/components/register-form.test.tsx`
    (sends the token, waits for the check, a refused token resets it) and the "Accounts Chromium" Playwright
    project (14 passed; the sign-up test runs with `fakeBotCheck`).
  - **Built (2026-12-16):** the last form: the submission form and its "send the link again" (on
    `/submit-game` and `/submit-game/verify`) render the widget and send `botCheckToken` (P6-FE-02,
    P6-FE-04, P6-FE-05). Every protected API route (`register`, contact, game report, submission create
    and resend) now has its form, and the bot-check sources are only on the pages with those forms
    (FE-0030).
  - **Tests (passed, 2026-12-16):** `features/submissions/components/submission-details-form.test.tsx`
    and `submission-verify-result.test.tsx` (the token sent, the check reset after a refused send);
    `tests/site-wide/submit-game.spec.ts` and `tests/submit-game-verify.spec.ts` with `fakeBotCheck` (no
    CSP violation, nothing sent to Cloudflare); the API side's tests listed above and
    `submissions.routes.integration.test.ts`.

- [x] **P6-PL-04 — End-to-end scenarios for submissions**
  - **Do:** Write Playwright scenario 16 (a developer fills in the form, uploads a real build, receives the
    verification email, clicks the link, and the submission enters scanning then pending review) and
    scenario 17 (owned here; P6-AD-09 only refers to it) (a reviewer opens it, reads the scan result, previews it in isolation, adds a note, requests
    changes, then approves; a draft game is created and is **not** public; the developer receives each
    email). Add: an unverified submission never reaches the review queue; a malicious archive submitted
    publicly is rejected and never served; a rejected submission emails the reason; a contact message and a
    game report appear in their inboxes.
  - **Where:** `tests/e2e/`.
  - **Depends on:** all backend, frontend and admin steps of this phase.
  - **Done when:** the scenarios pass in CI, reading emails from the mail catcher.
  - **Tests:** the scenarios themselves.
  - **Built (2026-12-16):** `tests/e2e/scenarios/16-a-developer-submits-a-game.spec.ts` (a developer fills in
    `/submit-game` on the e2e website, uploads the plain Canvas example from `@zappyo/test-fixtures` with an
    icon and a screenshot, confirms from the email in Mailpit, and the submission goes through scanning to
    pending review, with the status page and the two emails; an unconfirmed submission stays out of the
    reviewer's queue and gets no "We received" email; the fixtures package's EICAR archive is refused by the
    scan, the developer is told "Not accepted" without an email, nothing is in the games bucket and no preview
    address is given or served by the real game proxy), `17-admin-reviews-the-submission-and-converts-it.spec.ts`
    (the Submission Reviewer finds it in the queue, reads the clean scan, plays the private preview through the
    real proxy on its own `preview-…` host with no panel cookie and no access to the panel, adds an internal
    note, requests changes; the developer reads the message on the status page and uploads a new build there;
    the reviewer approves with a note and makes a draft game that the public API and website answer 404 for;
    each email arrives with the reviewer's words quoted and never the internal note; a second test rejects
    with a common reason, emailed and shown on the status page) and
    `public-site/public-forms-reach-the-inboxes.spec.ts` (a contact message and a game report sent on the
    website appear in the admin inboxes, as text). `tests/e2e/fixtures/submissions.ts` holds the shared steps:
    `takeTurn` (a PostgreSQL advisory lock that lets one test at a time use a per-address rate limit, after
    forgetting its counters) and `withSubmissionsOpen` (submissions open, with published developer terms, only
    while a test fills in the form, then put back as they were), so the scenarios run in every browser
    project rather than the one-at-a-time project; `fixtures/mail-catcher.ts` gains `caughtEmails`. The upload
    CORS rule now admits the e2e website (`STORAGE_UPLOAD_TEST_ORIGINS` gains `http://localhost:3102`,
    `.env.example` and `scripts/src/garage/upload-cors.test.ts`); CI copies `.env.example` and runs
    `pnpm run setup`, so it applies there too.
  - **Tests (passed, 2026-12-16):** locally, the three files on Desktop Chromium, Desktop Firefox, Desktop
    WebKit, Phone Chromium and Phone WebKit with five workers and `--repeat-each=2`: 70 passed. Every
    scenario and public-site test on Desktop Chromium: 43 passed, 2 skipped (scenario 15 without
    `E2E_EXTERNAL_GAMES`, a phone-only test). "Site-wide Chromium" with `--no-deps`: 21 passed; the homepage
    Featured test failed, twice, only because the local database holds the demo catalogue
    (`pnpm db:seed:demo`: 40 published games ahead of a new one in the Popular order), which CI's e2e job
    does not add. `scripts/src/garage/upload-cors.test.ts` passed.
  - **Tests (passed in CI, 2026-12-16):** run 49926811709 on `6279a81`, the "Browser tests (scenarios, all
    browsers)" job: the three files' 7 tests passed in all five browser projects (35 passed).

- [x] **P6-PL-05 — Phase review and kyp update**
  - **Do:** Update the roadmap and "Current state". Review the Phase 7 plans.
  - **Where:** `kyp/`.
  - **Depends on:** all other Phase 6 steps.
  - **Done when:** `kyp` matches the code.
  - **Tests:** none (documentation step).
  - **Done (2026-12-16):** the roadmap, "Current state" in `kyp/README.md`, the four Phase 6 plans and the
    area plan READMEs say what was built; every step of the phase is ticked and the whole phase passed CI
    (run 49926811709 on `6279a81`, all nine jobs green). The Phase 7 plans were checked against the code
    (`2b834b0`): each has a "Checked against the code (P6-PL-05)" section, and the overview lists the owner's
    open questions for P7-PL-01. The phase is `Blocked` only by real email delivery (the owner's Gmail
    address and app password, see Blocked items); everything else is done.

## Testing summary

| Level | What is covered | Tool |
|---|---|---|
| Unit | Submission status transitions, duplicate detection, email template rendering, token expiry (in the area plans) | Vitest |
| Integration | Verification flow, quarantine isolation of submitted files, conversion to a draft game in one transaction, email jobs with retry | Vitest + real services + mail catcher |
| End-to-end | Scenarios 16 and 17; bot protection; contact and report flows | Playwright |
| Manual checks | Real email delivery through the owner's SMTP server on staging | — |

## Exit criteria — Phase 6 is done when

- [ ] All steps in this plan and the three area plans are ticked.
- [ ] A submitted file is never reachable publicly, at any stage, before an admin publishes the resulting game.
- [ ] Approval creates a draft only; publishing remains a separate, deliberate admin action.
- [ ] Every status change the developer should know about sends an email, from the worker, with retry.
- [ ] Public forms are rate limited and bot protected.
- [ ] Submissions can be switched off from settings and the page then says so clearly.

## Docs to update when this plan is finished

- [../backend/api-design.md](../backend/api-design.md), [../backend/database-design.md](../backend/database-design.md),
  [../backend/jobs-and-worker.md](../backend/jobs-and-worker.md), [../adminpanel/screens.md](../adminpanel/screens.md),
  [../getting-started.md](../getting-started.md), [../security.md](../security.md), [../tech-stack.md](../tech-stack.md)
  (bot protection), [../README.md](../README.md), [README.md](./README.md).

## Blocked items

| Step | Waiting for | Since |
|---|---|---|
| Real email delivery check | The owner's Gmail address and app password (Gmail is the chosen SMTP server) | 2026-12-04 |
| Publishing the developer terms and submission guidelines | Nothing blocks writing them. The owner delegated the policy text to the team: we write these pages from standard practice for a games site with ads. Pages with legal weight are published only after a professional legal review, decided on 2026-12-05 and done before launch (scope in `kyp/security.md` section 6). | 2026-12-04 |

## Change log

| Date | Change |
|---|---|
| 2026-12-04 | Plan created. |
| 2026-12-04 | Recorded the owner's answers of 2026-12-04: Gmail is the SMTP server; policy text is written by the team. |
| 2026-12-05 | Recorded the owner's answer of 2026-12-05: the developer terms and submission guidelines get a professional legal review before launch. |
| 2026-12-16 | Reviewed in the Phase 5 phase review (P5-PL-05): notes for P6-PL-01 under "Review notes from P5-PL-05". |
| 2026-12-16 | P6-PL-01: reviewed at phase start against the code of Phases 1–5; decisions in 0028; PL-03 also covers player registration; PL-04 owns scenarios 16 and 17. |
| 2026-12-16 | P6-PL-02 done: Mailpit mail catcher in Docker Compose, `.env.example` and the worker tests. |
| 2026-12-16 | P6-PL-03, API side: Turnstile verifier with test mode in `apps/api/src/common/bot-check/`, the check on player registration; the website widget and CSP remain. |
| 2026-12-16 | P6-BE-01 done: the Phase 6 tables and contracts; `SUBMISSION_STATUSES` gains `AWAITING_FILES` and `EXPIRED` (the admin badges and the glossary follow). |
| 2026-12-16 | P6-BE-02 done: the idempotency helper; a public form turns on the bot check and idempotency with one config line each. |
| 2026-12-16 | P6-PL-03: the register form sends the bot-check token; the step stays open until the contact, report and submission forms have it. |
| 2026-12-16 | CI fix after the backend merge: the file-column test lists `GameSubmission.externalUrl` and `GameReport.pageUrl` as outside addresses, the admin status map loses a duplicate `EXPIRED` key, and `.gitleaksignore` names the sample Idempotency-Key in the contract tests. |
| 2026-12-16 | The gallery note test waits for hydration before its first click; WebKit could submit the note form the browser way and reload the page. |
| 2026-12-16 | Admin P6-AD-06, 07, 08, 10 and 11 done: the contact and game reports inboxes with Hide game, the sidebar counts and "Waiting for you" card, the Submissions, Email and Contact form settings, and the developers screens. |
| 2026-12-16 | Admin P6-AD-02 to P6-AD-05 and P6-AD-09 done: the submissions queue, the review screen with the private preview on its own route, the review actions with email previews, convert to draft game with the editor's banner (the admin game gains `sourceSubmissionId`), and the Phase 6 browser suite with the Submission Reviewer in the role matrix. Every admin step of Phase 6 is ticked. |
| 2026-12-16 | The notes thread hides its pending copy once the saved note arrives, so a note never shows twice (the contact inbox browser test caught it); the database design notes the converted build's link to the submission upload session. |
| 2026-12-16 | Website P6-FE-01, 02, 03, 04, 05, 06 and 09 done: `/submit-game` with the form, resumable uploads and the closed notice, `/submit-game/verify` and `/submit-game/status`; P6-PL-03 done, every protected form now has the bot check. |
| 2026-12-16 | P6-PL-04 done (CI still to confirm): scenarios 16 and 17 and the public forms test, run in every browser project with turns for the rate-limited forms and submissions opened only while a form is filled in; the upload CORS rule admits the e2e website. |
| 2026-12-16 | P6-PL-04 confirmed in CI (run 49926811709, 35 passed); P6-PL-05 done: Phase 7 plans checked against the code, roadmap and current state updated. Status `Blocked` only by real email delivery (the owner's Gmail details). |
