# BE-0020 — Player accounts: one answer for every email, unconfirmed accounts may log in, a guard per route

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-15 |
| **Decided by** | The team, at P3-BE-09 (player authentication) |
| **Affects** | `apps/api/src/modules/player-auth/`, `apps/api/src/common/auth/player-session.ts`, `apps/api/src/common/auth/csrf.ts`, `apps/api/src/common/auth/session-cookie.ts`, `packages/validation/src/player-auth/`, the `registration` settings group, the player email templates (now in `packages/email-templates/`, P6-BE-15), [../auth-and-permissions.md](../auth-and-permissions.md) section 11, [../api-design.md](../api-design.md) |

## Context

Players register themselves on the public website, unlike admins, who are invited. The plan lists the
routes and asks that a duplicate email is answered "without revealing it exists", that registration
follows the `registration` setting, and that admin and player sessions stay apart (BE-0002). Open points:
what register answers for a used email, whether an unconfirmed account may log in, how a route says it
reads the player session, and what the CSRF check does with it.

## Decision

- **One answer for every email.** `POST /v1/auth/register` answers `202` with the same message whether the
  email is new or used. A new email gets an account (unconfirmed) and a confirmation link valid for
  24 hours. A used email gets no second account: its owner gets an email saying an account exists, with
  links to log in and to reset the password (at most one an hour). The password is hashed before the
  lookup in both cases, so the time taken does not tell either. Registering never logs in.
- **Unconfirmed accounts may log in** (as auth-and-permissions.md section 11 says). The session carries
  `isEmailVerified`; the features that need a confirmed email (cloud favorites, saved progress) check it.
  `POST /v1/auth/verify-email/resend` sends a new link (older links stop working). Resetting the password
  through the emailed link also confirms the email.
- **Login** gives one answer (`401 INVALID_CREDENTIALS`) for an unknown email, a wrong password and a
  disabled account, and always runs the hash (a dummy one for unknown emails). It is limited per address
  (route bucket) and per email (in the service). There is no lockout for players: the per-email limit
  plays that part. A new login ends the session the browser already had.
- **Sessions** reuse the admin design (BE-0003): 256-bit token, only hashes stored, a 60-second Redis copy,
  touched at most once a minute; 30 days idle and 90 days absolute. The cookie is
  `__Host-zappyo_session` (`zappyo_session` over plain http), `Max-Age` the time left.
- **A guard per route.** A public route that reads the player session says so in `config.player`:
  `'required'` (401 without a session) or `'optional'`. Only those routes read the cookie, and their answers
  are `Cache-Control: no-store`. Startup checks: every `/v1/me/` route must be `'required'`, and no
  `/v1/admin/` route may read the player session. The player cookie is never read on an admin route, and
  the admin cookie is never read on a player route.
- **CSRF**: the existing hook now checks the player session's CSRF token on non-admin routes that have one,
  exactly as for admins. Register, login, forgot, reset and verify have no session and rely on the origin
  check and rate limits.
- **Password change** needs the current password, ends the player's other sessions and gives this one a new
  token. **Reset** ends every session. **Log out everywhere** (`POST /v1/auth/logout-everywhere`) ends all.
- **Registration closed** (`registration.isOpen`, off by default) refuses register with
  `403 REGISTRATION_CLOSED`; existing players still log in. The public settings carry `registrationOpen`
  so the website can hide the form.
- **No bot check yet.** Turnstile arrives in Phase 6 (submissions); until then the `register` bucket (5 an
  hour per address) and the per-email limit protect registration. Phase 6 must add the bot check to
  register too.
- Player actions are not written to the audit log, which records admin actions.

## Why

- Telling "this email is taken" lets anyone test which emails have an account. The email to the owner keeps
  the honest user informed instead.
- Blocking login until the email is confirmed would strand players who mistype nothing but never open the
  email; the docs already say only some features need a confirmed email.
- Declaring access on the route, with startup checks, matches the admin guard: a forgotten declaration
  stops the API from starting instead of leaking data.

## Consequences

- Every Phase 3 `/v1/me/` route declares `player: 'required'` and filters by the session's player id.
- The website needs `/verify-email`, `/reset-password` and `/forgot-password` pages for the emailed links.
- Real email delivery waits for the owner's Gmail app password; tests use the capturing outbox.
