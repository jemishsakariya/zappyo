# BE-0002 — Admin accounts and player accounts are separate tables, sessions and cookies

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `packages/database`, the `admin-auth`, `admin-users`, `player-auth` and `player-library` modules, the admin panel and the public website |

## Context

Two very different kinds of people log in:

- **Admins** run the platform. An admin account can publish executable game content to every visitor, change
  ad settings and read private data. It must have two-factor (optional per admin since decision 0019) and short sessions.
- **Players** are optional, self-registered, and only keep favorites, history and progress.

The original spec lists one `users` table with roles. With one table, a bug in a role check, a registration
form or a session lookup could turn a player into an admin.

## Decision

Admins and players are stored and handled completely apart:

| | Admin | Player |
|---|---|---|
| Account table | `admin_users` | `player_users` |
| Session table | `admin_sessions` | `player_sessions` |
| Cookie | `__Host-zappyo_admin` (admin site only) | `__Host-zappyo_session` (public site only) |
| Routes | `/v1/admin/…` | `/v1/auth/…`, `/v1/me/…` |
| Session plugin | `adminSession` | `playerSession` |
| Roles and permissions | Yes | None |

No code path reads one kind of session to authorise the other kind of route. Developers who submit games are
a third, separate record (`developers`) with no login at launch.

## Why

- **A whole class of privilege-escalation bugs cannot happen.** There is no `role` column on a player row to
  get wrong and no shared session to confuse.
- Different rules are simple to express: two-factor, lockout and session lifetime differ per table instead
  of per `if`.
- Public registration never touches the table that holds administrators.
- The admin cookie exists only on the admin host, so a problem on the public site cannot leak it.
- Player data can be deleted or exported for privacy requests without any risk to staff accounts.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Separate tables, sessions and cookies (chosen) | Strong isolation, simple rules per kind | Some shared code (password hashing, token handling) must be written as shared helpers |
| One `users` table with a `kind` column and roles | Fewer tables, matches the spec list | One mistake in a check gives admin power to a player; mixed lifetimes and two-factor rules |
| One table, separate session tables | Half the isolation | The risky part (the account row) is still shared |

## Consequences

- The spec's `users` and `user_roles` tables become `admin_users`, `admin_user_roles` and `player_users`.
- Password hashing, token generation and session mechanics are shared helpers in `common/`, used by both
  auth modules, so the logic is written once.
- An admin who wants to test the player experience registers a normal player account.
- If a developer dashboard is added later, developers get their own account type the same way, or become a
  flagged kind of player account. That will be a new decision.

## When to revisit

When a developer dashboard or revenue sharing is planned, or if the product ever needs one person to hold
both an admin and a player identity under one login.
