# 0013 — UUID v7 ids everywhere and a random, permanent game key for game subdomains

| | |
|---|---|
| **Status** | Proposed |
| **Date** | 2026-12-04 |
| **Decided by** | Team — needs owner confirmation before Phase 1 database work |
| **Affects** | `packages/database`, API contracts, game hosting; [api-design.md](../api-design.md), [glossary.md](../glossary.md) |

## Context

Two identifier questions must be settled before the first database migration, because changing them later
is very costly:

1. What kind of id does every record have?
2. What name does each game's subdomain use? (See [decision 0005](./0005-game-isolation-subdomain-per-game.md).)

## Decision

1. **Every table uses a UUID version 7 primary key.**
2. **Every game also has a `gameKey`**: a short, random, lowercase, DNS-safe string (for example
   `g7k2m9xq`), created once and never changed. The game's subdomain is `{gameKey}.<game-domain>`.
3. Slugs are for public page URLs only. They can change (with a 301 redirect); ids and game keys cannot.

## Why

**UUID v7**

- Not guessable, so ids are safe to show in URLs and nobody can count our records.
- Time-ordered, so database indexes stay efficient — unlike random UUIDs.
- Can be created anywhere (API, worker, tests) without asking the database first.

**A separate game key instead of the slug or the id**

- The browser ties saved game data (local storage, IndexedDB) to the origin. If the subdomain were the slug,
  renaming a game would silently wipe every player's progress. A permanent key avoids that.
- A UUID is too long and unfriendly for a hostname label. A short key is clean.
- A random key reveals nothing about the game before it is published.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| UUID v7 + random game key (chosen) | Safe to expose; index-friendly; stable game origin | Ids are longer than integers |
| Auto-increment integers | Short, simple | Guessable; reveal how many records exist |
| Random UUID v4 | Not guessable | Poor index locality on large tables |
| Slug as the subdomain | Readable | Renaming a game destroys players' saved data |

## Consequences

- Public page URLs use slugs; admin URLs and API bodies use ids; game hosts use game keys. Three different
  things — the glossary defines each.
- `gameKey` has a unique constraint and a reserved-word check (it must not collide with `preview-…` or other
  special hosts).
- Storage paths use `gameKey` and `buildId`, never the slug, so a rename moves no files.

## When to revisit

Not expected once the first migration is applied.
