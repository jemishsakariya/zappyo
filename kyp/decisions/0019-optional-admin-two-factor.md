# 0019 — Admin two-factor is optional and off by default

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | Owner |
| **Affects** | `apps/api` admin-auth module, `packages/validation` admin-auth schemas, the admin session states (migration `20261205120000_remove_pending_enrolment_state`), `apps/admin` sign-in and My account; [backend/auth-and-permissions.md](../backend/auth-and-permissions.md), [adminpanel/roles-and-permissions.md](../adminpanel/roles-and-permissions.md), [security.md](../security.md). Changes part of [0007](./0007-self-built-session-auth.md) |

## Context

The owner's spec asks for "optional admin two-factor". Decision 0007 and the Phase 1 build made it
required: after the first password, every new admin was sent to a setup wizard and could open nothing
else until two-factor was set up.

On 2026-12-05 the owner asked for it the other way: two-factor off by default, so an admin normally signs
in with email and password only, and each admin turns it on (and sets it up) from their own profile
settings if they want it.

## Decision

- Two-factor (TOTP with recovery codes) stays fully built, but it is **optional** and **off** for every new
  admin.
- **Sign-in:** a right password gives a full session at once when two-factor is off (`next: SIGNED_IN`).
  When it is on, the session waits for the code as before (`next: VERIFY_TOTP`, state `PENDING_TOTP`).
- **Turning it on:** from a full session, on **My account** (`/account` → `/account/two-factor`): scan,
  confirm with a first code, save the recovery codes. Confirming ends the admin's other sessions, which were
  opened without the code.
- **Turning it off:** on My account, with the password again (`POST /v1/admin/auth/totp/disable`). The
  secret and the recovery codes are deleted and the change is audit-logged.
- **Status:** `GET /v1/admin/auth/totp` tells the panel whether it is on, since when, and how many recovery
  codes are left.
- The session state `PENDING_ENROLMENT` and the forced setup page `/two-factor/setup` are removed.
- A manager's "reset two-factor" (lost phone) now simply turns it off for that admin and ends their
  sessions; they sign in with the password and may turn it on again.
- The account lockout, rate limits, argon2id hashing and session rules are unchanged.

## Why

- It is the owner's decision, and it matches the original spec.
- A small team can start working without an authenticator app; whoever wants the extra protection can turn
  it on in a minute.
- Keeping the whole two-factor flow built means a later "required for some roles" rule is a small change.

## Options we considered

| Option | Pros | Cons | Why not chosen |
|---|---|---|---|
| Keep two-factor required (0007 as built) | Strongest default | Not what the owner wants; every admin needs an app before doing anything | Owner decision |
| Optional, off by default, set up on My account (chosen) | Owner's choice; simple sign-in; protection one click away | Accounts without it rely on the password alone | — |
| Optional, but required for Super Admins | Protects the most powerful accounts | Not asked for; more rules to explain | Can be added later if the owner wants it |

## Consequences

- A stolen or guessed admin password is now enough to sign in to an account without two-factor. The
  remaining protections are argon2id, the per-IP rate limit, the account lockout, short sessions, the audit
  log and the admin panel's separate host. The security docs list this as an accepted risk, and
  turning two-factor on is recommended to every Super Admin.
- One fewer session state; the panel has no page outside the shell for signed-in admins.

## When to revisit

- If the owner wants two-factor required for some roles (for example Super Admin) or for everyone.
- After any sign of password guessing or a leaked admin password in the audit log.
