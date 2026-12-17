# FE-0030 — The bot-check adapter, its per-page CSP sources and the upload origin

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | The team, while building the first part of P6-FE-03, P6-FE-04 and P6-FE-08 |
| **Affects** | `apps/web/features/bot-check/`; `apps/web/lib/page-csp-sources.ts`, `lib/security-headers.ts`, `proxy.ts`; `apps/web/lib/config.ts`; `packages/game-adapters/src/player/game-player-stage.tsx`; [../security.md](../security.md) section 3; refines [0028](../../decisions/0028-phase-6-submission-rules.md) section 8 and [0029](../../decisions/0029-cloudflare-turnstile-for-public-forms.md) |

> **Changed by [FE-0034](./FE-0034-enforced-content-security-policy.md) (2026-12-17):** the policy is
> enforced, and the widget's origin and the upload origin are on every page, not per page: a page reached
> by a link keeps the first page's policy. `pageCspSources` became `formCspSources`. The adapter is
> unchanged.

## Context

Decisions 0028 and 0029 chose Cloudflare Turnstile for the public forms, a small adapter loaded on demand,
and per-page CSP sources: the storage upload origin in `connect-src` on the developer pages, and
`https://challenges.cloudflare.com` in `script-src` and `frame-src` on the pages with a protected form and
on game pages. They leave open how the adapter is shaped, which exact paths get the sources, how the
website learns the upload origin and the site key, and how the player asks for a report.

## Decision

- **A hook and a component.** `useBotCheck(siteKey)` loads the script on first use
  (`api.js?render=explicit`, one `<script>` per page, given up after 15 s), renders the widget explicitly in
  the element given to `placeWidget`, and exposes `token`, `status` (`loading`, `ready`, `passed`,
  `failed`, `unavailable`), `reset()` and `retry()`. `<BotCheck check contactEmail>` draws it with a status
  line while loading, a "did not pass" message, and, when the script cannot load, a message naming
  `challenges.cloudflare.com` with "Try again" (and the contact address when given). Forms call `reset()`
  after the API refuses the token: a Turnstile token is good for one check only.
- **The widget follows the site theme** (`data-theme` on `<html>`), uses `size: 'flexible'` and no hidden
  response field: the form sends `botCheckToken` itself.
- **Exact paths for the CSP sources** (`lib/page-csp-sources.ts`): the bot-check origin on `/submit-game`,
  `/submit-game/verify` (its resend is bot-checked, 0028 section 7), `/contact-us`, `/register`,
  `/games/{slug}` (the report dialog) and the gallery demo `/internal/gallery/bot-check` (it answers only
  when the gallery is on); the upload origin on `/submit-game` and `/submit-game/status`. Every other page
  keeps the Phase 5 policy.
- **Config:** `STORAGE_UPLOAD_ORIGIN`, falling back to `STORAGE_PUBLIC_ENDPOINT` then `STORAGE_ENDPOINT`
  (the admin panel's rule), and refused when none is set. `BOT_CHECK_SITE_KEY` defaults to Cloudflare's
  always-pass test key `1x00000000000000000000AA`; in production the API, in Turnstile mode, refuses the
  dummy token that key returns, so a missing key fails closed.
- **The player's report action** is an optional `onReport(reason)` on `GamePlayerStage` (renamed from the
  unused `onReportProblem`), called with `NOT_LOADING` from the problem, timeout and error screens. The
  admin preview passes none and shows no report button.
- **Browser tests never reach Cloudflare:** `fakeBotCheck(page, 'pass' | 'fail' | 'unreachable')`
  (`apps/web/tests/support/bot-check-fake.ts`) answers the script URL with a small fake widget and aborts
  any other request to `challenges.cloudflare.com`.

## Consequences

- One adapter serves the submission, verification, contact, registration and report forms; changing the
  provider touches `features/bot-check/` and the CSP source list only.
- The shared `.env` and older setups keep working without `STORAGE_UPLOAD_ORIGIN`.
- A page that later needs the widget or uploads must be added to `lib/page-csp-sources.ts` and its test.
