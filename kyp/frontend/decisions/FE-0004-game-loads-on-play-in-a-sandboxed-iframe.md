# FE-0004 — A game loads only on Play, inside a sandboxed iframe on the game domain

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Decided by** | Owner |
| **Affects** | `packages/game-adapters`, `apps/web/features/player`, `apps/admin` (preview), [game-player.md](../game-player.md), [security.md](../security.md) |

## Context

The spec says uploaded games are untrusted executable content, must be served from isolated origins, must
run in sandboxed iframes, and must load "only when required, not while browsing the homepage or category
listings". The tech stack sheet fixes the isolation model: a separate game domain with a subdomain per game
(root decision [0005](../../decisions/0005-game-isolation-subdomain-per-game.md)). Game builds can be very
large (Unity WebGL), and the page's Core Web Vitals are measured separately from the game download.

## Decision

The website never embeds or downloads a game until the visitor presses Play. On Play, the player creates an
iframe that points at `https://{gameKey}.<GAME_DOMAIN>/{buildId}/<entryPoint>`, with a `sandbox` attribute
and an `allow` list built from that game's permissions. The host and the game talk only through validated
`postMessage`.

Rules that follow:

1. Before Play there is no iframe element and no request to the game domain.
2. The iframe URL is built only from data returned by the API. Never from user input.
3. The sandbox never includes `allow-top-navigation`, `allow-modals`, `allow-downloads` or
   `allow-popups-to-escape-sandbox`.
4. `allow-same-origin` is given so games can use their own storage. This is safe only because the game
   domain is a different registered domain. If the game domain is not configured, the player refuses to
   load.
5. Fullscreen is applied to the player container, not the iframe.
6. One player core in `packages/game-adapters` serves both the public site and the admin preview.
7. Every incoming message is checked for origin, source, schema, session id, capability and rate.

## Why

- **Security:** a game cannot read the visitor's session, the website's storage or another game's storage,
  and cannot navigate the visitor away.
- **Speed:** browsing stays fast because no game bytes are downloaded until asked for.
- **Cost:** bandwidth is spent only on games people actually start.
- **Honest analytics:** a play is counted when someone pressed Play, not when a page was opened.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Iframe on Play, separate game domain (chosen) | Strong isolation; fast pages; clear analytics | A click is needed before the game starts; needs wildcard DNS and TLS on the game domain |
| Iframe loaded with the page (lazy attribute) | Game starts sooner | Downloads large builds for visitors who only read the page; hurts page speed; inflates play counts |
| Game on a path of the main site | Simple hosting | The game could reach the site's cookies and storage. Not acceptable. |
| Sandbox without `allow-same-origin` | Even stricter | Breaks storage for most engines (Unity caching, save games) |

## Consequences

- The game page must look complete and useful before Play: artwork, title, device line, description.
- Game URLs are immutable per build, so the CDN can cache them forever.
- The player needs clear loading, timeout and error states, because the game is outside our control.
- A real build of each engine must be tested before that engine is called "verified".

## When to revisit

If browsers change how sandboxed cross-site iframes get storage (storage partitioning rules), or if a
provider's in-game ad policy needs the ad code to run inside the game document.
