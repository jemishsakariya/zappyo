# 0007 — Build session authentication ourselves

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) |
| **Affects** | `apps/api` auth module, web and admin login; [backend/auth-and-permissions.md](../backend/auth-and-permissions.md) |

## Context

Admins control the whole platform, so admin login must be strong and fully under our control. The spec asks
for secure session-based authentication, HTTP-only cookies, session expiry, brute-force protection and
optional admin two-factor.

## Decision

We build authentication ourselves:

- Passwords hashed with **argon2id**.
- **Server-side sessions**; the browser holds only a random session id in an HTTP-only, Secure cookie.
- **TOTP two-factor** for admins, with recovery codes. *Changed by [0019](./0019-optional-admin-two-factor.md):*
  optional and off by default; each admin turns it on from My account (it was required).
- Admins and players have separate accounts, sessions and cookies.
- No third-party login service for admins.

## Why

- The sheet says it: this "matches the spec's security requirements. Don't use a SaaS login service for
  admins."
- Server-side sessions can be ended instantly (logout everywhere, disable an account). Tokens stored in the
  browser cannot.
- An HTTP-only cookie cannot be read by JavaScript, so a script injection cannot steal the session.
- No outside service can lock us out, change its pricing, or see who our admins are.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Self-built sessions (chosen) | Full control; instant revocation; no vendor | We own the security of the code — it needs careful tests and review |
| A SaaS identity provider | Less code | Vendor dependency for the most sensitive part; ruled out by the owner for admins |
| JWTs in the browser | Stateless | Hard to revoke; easy to store unsafely |

## Consequences

- The auth module is security-critical code: every branch tested, reviewed against
  [security.md](../security.md).
- We use well-known libraries for the hard parts (argon2, TOTP) and never invent cryptography.
- Login, password reset and two-factor endpoints get strict rate limits.
- Social login for players can be added later as an extra way to create a player session, without changing
  admin login.

## When to revisit

If the owner wants single sign-on for a larger admin team.
