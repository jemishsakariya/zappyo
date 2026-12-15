# FE-0025 — The player session lives in the browser, and closed registration hides every account page

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-FE-15 |
| **Affects** | `apps/web/features/account/`, `apps/web/app/(personal)/` (login, register, account, verify-email, forgot-password, reset-password), `lib/accounts.ts`, `services/api-client.ts`, `services/csrf-token.ts`, the header; [../routing-and-rendering.md](../routing-and-rendering.md) section 3, [../security.md](../security.md) |

## Context

Phase 3 adds optional player accounts ([BE-0020](../../backend/decisions/BE-0020-player-account-rules.md)).
Every page is cached by URL and served to everyone, so the server HTML cannot say who is logged in. Once a
player is logged in, the API refuses a request that changes something without the session's
`X-CSRF-Token` header, and a vote can be the first such request on a page. Registration is closed by
default; the API still lets existing players log in while it is closed, and the plan left open whether the
website should.

## Decision

- **Who is logged in is known only in the browser.** `features/account/lib/session-store.ts` asks
  `GET /v1/auth/session` once per page load and keeps `loading`, `visitor` or `player` for every component
  (`useSession`, `useSyncExternalStore`). The server snapshot is always `loading`, so the server HTML is the
  same for everyone. When the API cannot answer, the tab treats the visitor as logged out.
- **The CSRF token is kept in memory only** (`services/csrf-token.ts`), never in storage or a cookie the
  page reads. The session read, login and logout set it. `apiRequest` adds it to every browser request
  that changes something. When the API still answers `403 CSRF_FAILED` (the token was never read on this
  page, or the session changed in another tab), the client reads the session once more and repeats the
  request once with the new token, only if there is a new one.
- **The header's account corner has a fixed width** (`w-20`) and shows a placeholder while loading, then
  "Log in" or the player's initial (a link to `/account`). The header never moves.
- **Closed registration hides all account pages:** `/login`, `/register`, `/account`, `/verify-email`,
  `/forgot-password` and `/reset-password` answer 404 and the header has no account corner. Players who
  already exist cannot log in on the website until registration is opened again. One setting turns the
  whole feature on or off, which is what an admin expects from a switch called "registration".
- **`/account` is a client page:** a visitor is sent to `/login?next=%2Faccount`; a player who logs out or
  deletes the account goes to the homepage instead. `next` is followed only when it is a path on this site
  (`safeNextPath`, the same rule as the admin panel).
- After login and after saving the account, the player's theme preference is applied to the page and kept
  on the device, so the next page draws it at once.

## Consequences

- A logged-in player sees a short placeholder in the header on each page load. This is the price of
  cacheable pages.
- Turning registration off is also a way to pause accounts; the account data stays in the API.
- The browser tests that open registration run in a Playwright project of their own, after the others,
  because the setting changes every page's header (`playwright.config.ts`, "Accounts Chromium").

## Alternatives considered

- **Read the session on the server for every page:** every page would become personal and could not be
  cached by URL.
- **Keep `/login` while registration is closed:** existing players could still log in, but the switch
  would no longer mean "accounts off", and the header would need a second setting. Rejected for Phase 3.
- **Keep the CSRF token in `sessionStorage`:** it would survive a reload, but any script on the page could
  read it later; the session read on each load costs one small request.
