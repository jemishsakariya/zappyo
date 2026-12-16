# BE-0003 — Sessions are stored in PostgreSQL and cached in Redis

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Affects** | `admin-auth`, `player-auth`, `common/auth`, `packages/database` |

## Context

We build session authentication ourselves
([decision 0007](../../decisions/0007-self-built-session-auth.md)). The tech stack sheet lists Redis for
"caching, rate limits, sessions". Every authenticated request must check its session, so the check has to be
fast. But sessions are also security records: an admin must be able to list and revoke them, they must
survive a Redis restart, and we want to audit them.

## Decision

- The **record of truth** for a session is a row in PostgreSQL (`admin_sessions`, `player_sessions`).
- **Redis holds a short-lived copy** of the session (and, for admins, the permission set) to make the
  per-request check fast.
- The cookie holds a random 256-bit token. Only its SHA-256 hash is stored, in both places.
- Ending a session writes `revoked_at` in PostgreSQL **and** deletes the Redis copy.
- If Redis is unavailable, the check falls back to PostgreSQL.

Cache lifetime is short (60 seconds for admins and for players, as built in Phase 1 and P3-BE-09), so a
missed deletion heals itself quickly.

## Why

- Sessions survive a Redis restart or flush. Nobody is logged out and no revoked session comes back to life.
- "Show my sessions" and "log out everywhere" are simple queries.
- Revocation takes effect at once because we delete the cache entry, and within 60 seconds in the worst case
  for admins.
- The common request touches only Redis, so the database is not hit on every call.
- Hashing the token means a database or Redis leak does not hand out working sessions.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| PostgreSQL + Redis cache (chosen) | Durable, revocable, fast | Two places to keep in step (solved by short TTL and delete-on-revoke) |
| Redis only | Simplest, fastest | Sessions lost on Redis data loss; listing and auditing sessions is awkward; Redis persistence becomes critical |
| PostgreSQL only | One place | A database query on every request |
| Signed stateless tokens (JWT) | No lookup | Cannot be revoked at once; unsuitable for admin sessions that must end immediately |

## Consequences

- Any change that affects a session's validity or an admin's permissions must clear the Redis copy: logout,
  password change, two-factor reset, account disabled, role or permission change.
- `last_seen_at` is written to PostgreSQL at most once per minute per session to avoid a write on every
  request.
- A maintenance job deletes long-expired session rows.
- Tests must cover: revoked session refused immediately; Redis down still works; permission change takes
  effect.

## When to revisit

If session checks show up as a real cost in profiling, or if the API is split across regions where a single
PostgreSQL is too far away.
