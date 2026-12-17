# FE-0034 — The website enforces its Content Security Policy

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Decided by** | The team, while building P8-FE-07 and P8-FE-03 |
| **Affects** | `apps/web/lib/security-headers.ts`, `apps/web/lib/page-csp-sources.ts`, `apps/web/proxy.ts`, `apps/web/tests/support/csp-test.ts` and every Playwright spec, `scripts/client-bundle-scan.ts`, `.github/workflows/ci.yml`; completes [FE-0032](./FE-0032-browser-error-tracking-after-consent-and-csp-reports.md) section 5; replaces the per-page part of [FE-0030](./FE-0030-bot-check-adapter-and-per-page-csp-sources.md) and of decision 0028 section 8; follows the rule in [security.md](../security.md) section 3 that the policy enforces before launch |

## Context

The website's policy has been report-only since Phase 1 (P1-FE-10, security.md section 3), with reports going to the API's
`POST /v1/security/csp-reports` since P8-FE-07's first part (FE-0032). P8-FE-07 asks to switch it to
enforced once nothing legitimate breaks it. There is no production traffic yet, so the reports to review are
those of our own test runs.

P8-FE-03 also asks that no third-party request is made before consent. Two third parties remain: Google
Analytics and Sentry load only after analytics consent (FE-0031, FE-0032); the bot-check widget
(Turnstile, decision 0029) loads on the pages with a protected form.

## Decision

1. **The policy is enforced** (`CONTENT_SECURITY_POLICY_REPORT_ONLY = false`): the header is
   `Content-Security-Policy`, there is no report-only copy, and violations are still reported to
   `/api/v1/security/csp-reports`. Setting the flag back to `true` is the one-line way back to
   report-only if a release breaks on the policy.
2. **`upgrade-insecure-requests` is sent only when the website's own address (`WEB_ORIGIN`) is HTTPS.** On
   a plain-HTTP local or CI run, the directive would make the browser ask for `https://localhost` and break
   every script.
3. **Every Playwright test fails on a policy violation.** `tests/support/csp-test.ts` extends Playwright's
   `test` with an automatic fixture that listens to `securitypolicyviolation` events in every page of the
   test, and fails the test if one happened. Every spec imports `test` and `expect` from it. A test that
   breaks the policy on purpose sets `test.use({ cspViolationsAllowed: true })`.
4. **The built client bundle is scanned in CI** (`pnpm web:bundle-scan`, after the build): no source map,
   no value of a secret environment variable, no secret-looking string (private keys, database URLs with
   passwords, storage and GitHub keys, the Turnstile secret) and no server-only module.
5. **The forms' sources are on every page.** The bot-check origin (`script-src`, `frame-src`) and the
   storage upload origin (`connect-src`) were added only on the pages with those forms ([decision
   0028](../../decisions/0028-phase-6-submission-rules.md) section 8, FE-0030). A policy belongs to the
   document, and a click on one of our links changes the page inside the same document (Next.js's client
   navigation), so a game page reached from the homepage keeps the homepage's policy and its report
   dialog's widget would be blocked; the same for contact, registration and the submission form's uploads.
   `formCspSources` (`apps/web/lib/page-csp-sources.ts`) now gives both origins to every page. The widget's
   script still loads only where a form needs it.
6. **The bot-check widget is the one third party allowed before consent**, and only on the pages with a
   protected form (submission, verify, contact, registration) and on the game page after the visitor opens
   the report dialog. It is strictly necessary for the form the visitor chose to use; the privacy page
   names Cloudflare (decision 0029). Every other page makes no request outside the website and the media
   host before consent (`tests/third-parties-and-images.spec.ts`).

## Why

- A report-only policy protects nothing; the reports from the whole Chromium suite (every page, the
  player, the SDK examples, consent with Google Analytics faked) showed no violation once the fixture was in
  place, so nothing legitimate is blocked.
- Turning every test into a policy check catches a new inline script or a new host as soon as it is
  written, before any visitor meets it.
- Per-page sources cannot follow client navigation: the only alternatives are full page loads for every
  link to a game, a form or the submission pages, which would throw away the client navigation the whole
  site relies on. Cloudflare's challenge host and our own storage host are narrow, trusted origins; adding
  them everywhere is a small widening. A test reaches a game page from the homepage by a link and opens
  the report dialog under the homepage's policy (`tests/security-headers.spec.ts`).

## Alternatives considered

- **Waiting for production reports before enforcing.** There will be no production traffic before launch,
  and launching report-only leaves the first visitors unprotected. Rejected; the flag is the way back.
- **A separate spec that visits each page and checks for violations.** Only covers the pages it visits,
  not the states tests reach (dialogs open, the game playing). Rejected in favour of the fixture.
- **Keeping per-page sources and forcing a full page load for links to those pages.** Every game card
  links to a game page; all of them would lose client navigation. Rejected.
- **Loading Turnstile only after consent.** Cloudflare's widget is needed to send the form at all; asking for
  analytics consent to send a contact message is wrong. Rejected.

## Consequences

- A new third-party script, frame or host must be added to the policy or the browser blocks it and the
  tests fail. A source for "only some pages" does not work for pages reached by a link: it must be on
  every page from which a visitor can get there.
- Production reports are reviewed after launch (owner, P8-FE-07 note); the plan's Blocked table keeps that.
