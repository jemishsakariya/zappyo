# 0029 — Cloudflare Turnstile for public forms, with a test mode that never calls Cloudflare

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-16 |
| **Decided by** | Team (P6-PL-01 and P6-PL-03). Turnstile was already the planned tool in [tech-stack.md](../tech-stack.md); production keys come from the owner (Blocked item of P6-BE-02). |
| **Affects** | [security.md](../security.md), [tech-stack.md](../tech-stack.md), `.env.example`, `apps/api/src/common/bot-check/`, the website's forms and its content security policy |

## Context

Phase 6 opens forms to anyone: developer submissions, the contact form, game reports and (when it opens)
player registration. Rate limits per address stop one machine, not a spread-out bot. The site already sits
behind Cloudflare. The tests must never reach outside services (the same rule as the ad tests), and the
development container cannot reach Cloudflare at all.

Options looked at: Cloudflare Turnstile, hCaptcha, Google reCAPTCHA, and our own proof-of-work puzzle.

## Decision

Use **Cloudflare Turnstile**, behind a small adapter on both sides.

- **Browser.** The widget script (`https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`)
  is loaded on demand, only on a page with a protected form, and rendered explicitly into the form. Its
  token goes in the request body as `botCheckToken`. The site key is the website setting
  `BOT_CHECK_SITE_KEY` (public).
- **API.** `apps/api/src/common/bot-check/` verifies the token once, server side, with
  `POST https://challenges.cloudflare.com/turnstile/v0/siteverify` (secret, token, the caller's address, and
  an idempotency key). It maps the answer to pass or fail and **fails closed**: no token or a refused token
  answers `403 BOT_CHECK_FAILED`; a provider error or timeout (3 seconds) answers
  `503 BOT_CHECK_UNAVAILABLE`. The secret is `BOT_CHECK_SECRET_KEY` (environment only, never in settings).
- **Modes.** `BOT_CHECK_MODE` is `turnstile` (default) or `test`. In `test` mode the API never calls
  Cloudflare and accepts exactly Turnstile's published dummy token `XXXX.DUMMY.TOKEN.XXXX`; anything else
  fails. The API refuses to start with `test` mode when `NODE_ENV=production`. Development uses Cloudflare's
  published always-pass test site key (`1x00000000000000000000AA`), whose widget gives that same dummy token,
  so a developer with internet sees the real widget and the API agrees with it.
- **Tests.** Playwright replaces the widget script with a small fake through `page.route`, which returns
  the dummy token (pass) or another string (fail). No test reaches Cloudflare.
- **CSP.** `https://challenges.cloudflare.com` in `script-src` and `frame-src`, only on the pages that load
  the widget (decision 0028 section 8).
- **Privacy.** Turnstile sends browser signals to Cloudflare and sets no tracking cookie; it is a security
  measure, not advertising, so it is not behind the consent banner. The privacy policy names it.

## Consequences

- Easier: free, no image puzzles for most people, already our CDN provider; the adapter keeps a later
  switch to another provider to one file on each side.
- Harder: forms need the widget to finish before sending; a person whose browser blocks Cloudflare cannot
  send a form (the message says so and gives the contact email address).
- Remember: production site and secret keys from the owner before launch; the privacy policy line.

## When to revisit

If many real people are refused, or if Cloudflare's terms or pricing for Turnstile change.
