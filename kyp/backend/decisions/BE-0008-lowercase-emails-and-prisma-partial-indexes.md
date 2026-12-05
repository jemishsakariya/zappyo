# BE-0008 — Emails are stored lowercase; partial unique indexes are declared in the Prisma schema

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-05 |
| **Decided by** | Team |
| **Affects** | `packages/database` (schema, migrations, seed), every module that writes an email |

## Context

[database-design.md](../database-design.md) asks for a unique email per account "ignoring case and ignoring
soft-deleted rows" (`unique lower(email) where deleted_at IS NULL`). Prisma cannot declare an index on an
expression such as `lower(email)`. An index written only in migration SQL is unknown to the schema, so the
next `prisma migrate dev` would try to drop it. Many later tables need the same "unique where not deleted"
rule for slugs.

## Decision

- Emails are **stored lowercase**. Code lowercases (and trims) an email before every write and every lookup.
  A hand-written check constraint (`email = lower(email)`) makes the database refuse anything else.
- The unique index is a plain **partial unique index** on `email` `WHERE deleted_at IS NULL`, declared in
  `schema.prisma` with Prisma 7's `partialIndexes` preview feature:
  `@@unique([email], where: raw("deleted_at IS NULL"))`. Slugs use the same pattern.

## Why

- A lowercase column plus a normal index is case-insensitive in practice, and the check constraint makes it
  a guarantee rather than a habit.
- Declaring the partial index in the schema keeps `prisma migrate dev` free of drift: Prisma knows the index
  and never tries to remove it. Check constraints are not compared by Prisma, so the hand-written one is safe.
- No extension (`citext`) and no hand-maintained list of indexes Prisma must not touch.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Lowercase column + partial index in the schema (chosen) | No drift; plain SQL; one rule for emails and slugs | Uses a Prisma preview feature; code must lowercase first |
| Expression index `lower(email)` in migration SQL only | Matches the original wording | Prisma sees drift and tries to drop it on every new migration |
| `citext` column type | Case-insensitive without code | Extra extension; partial unique index still needs the preview feature |

## Consequences

- Every write and lookup of an email lowercases it first; the database refuses a mixed-case email with a
  check-constraint error, which shows a bug at once.
- We depend on a Prisma preview feature. It is used only for `where:` on indexes; if it changes, the
  generated SQL is still visible in each migration and can be kept by hand.
- Display names keep their case; only the email used for login is lowercased.

## When to revisit

When `partialIndexes` leaves preview or changes its syntax, or if we ever need to show an email exactly as
typed.
