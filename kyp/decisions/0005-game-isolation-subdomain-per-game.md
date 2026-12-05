# 0005 — Serve every game from its own subdomain on a separate game domain

| | |
|---|---|
| **Status** | Superseded by [0016](./0016-game-hosts-under-play-zappyo-games.md) |
| **Date** | 2026-12-04 |
| **Decided by** | Owner (tech stack sheet) |
| **Affects** | Proxy, Cloudflare, `packages/game-adapters`, game pipeline; [security.md](../security.md), [architecture.md](../architecture.md) |

> **Superseded on 2026-12-05.** The owner decided that games use a subdomain of the main domain instead of a
> separate domain. Points 2–4 below carry over unchanged into [decision 0016](./0016-game-hosts-under-play-zappyo-games.md), which also lists
> the extra protections this needs. Kept for history; do not follow point 1.

## Context

A game is JavaScript written by someone else. If it ran on our main domain it could read cookies, call our
API as the visitor, or read data saved by other games. The spec forbids serving untrusted game content from
the same origin as the site or the admin panel.

## Decision

1. Games are served from a **separate registered domain** used for nothing else. The name is the owner's
   choice and is not chosen yet; the owner does not want the sheet's example name used (2026-12-05). It is
   read from the `GAME_DOMAIN` environment variable, never written into code.
2. **Each game gets its own subdomain**: `{gameKey}.<game-domain>`.
3. Unpublished builds are reachable only on a preview host, `preview-{gameKey}.<game-domain>`, with a
   short-lived signed token.
4. The game always runs inside a sandboxed iframe on the game page.

## Why

- A different registered domain means the browser will never send our site's cookies to a game, and a game
  can never set a cookie for our site.
- A subdomain per game means an origin per game. The browser then keeps each game's local storage,
  IndexedDB and cache separate, so games cannot read or damage each other's saved data.
- Isolation by origin is enforced by the browser itself. It still protects us when a malware scan misses
  something.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Separate domain + subdomain per game (chosen) | Strongest practical isolation; per-game storage | Needs wildcard DNS and a wildcard certificate |
| One shared game domain for all games | Simpler DNS | All games share one origin and can read each other's data |
| A path on the main domain | Simplest | Games would share our origin — unacceptable |
| Sandboxed iframe without `allow-same-origin` only | No extra domain | Breaks games that need storage; a single layer of defence |

## Consequences

- Cloudflare and the proxy handle a wildcard host. A one-level wildcard certificate covers every game.
- The subdomain uses a permanent random **game key**, not the slug, so renaming a game does not wipe
  players' saved progress ([decision 0013](./0013-uuid-v7-ids-and-random-game-keys.md)).
- Host and game can only talk through `postMessage`, which we validate.
- The game domain should be added to the Public Suffix List when traffic grows, for stricter cookie
  isolation between subdomains; until then games must not rely on cookies. This is noted for Phase 8.
- Local development mimics this with `{gameKey}.games.localhost`.

## When to revisit

Not expected. This is a core security boundary.
