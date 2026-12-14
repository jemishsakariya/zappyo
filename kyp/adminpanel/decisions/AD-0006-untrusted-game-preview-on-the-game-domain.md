# AD-0006 — Untrusted game preview runs on the game domain with a signed token

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-04 |
| **Amended** | 2026-12-05: reasons updated for [decision 0016](../../decisions/0016-game-hosts-under-play-zappyo-games.md) (game hosts under `play.zappyo.games`). The decision itself is unchanged |
| **Decided by** | Team; accepted by the owner on 2026-12-04 |
| **Built** | P2-AD-19 (the panel's preview screen) and P2-BE-19 (tokens and the preview host). Amended by [AD-0011](./AD-0011-build-preview-loaded-in-full.md): the preview screen is always loaded in full, so its CSP can allow the frame |
| **Affects** | `apps/admin/features/game-builds`, `apps/admin/features/submissions`, `packages/game-adapters`, [../security.md](../security.md) |

## Context

Admins must preview a build before it is published, and reviewers must preview games submitted by
strangers. These builds are untrusted executable content. The original spec requires that administrators can
preview untrusted games **without exposing privileged admin sessions**, and that draft builds stay private.

Project-wide, every game is already served from its own host under the game domain
([decision 0016](../../decisions/0016-game-hosts-under-play-zappyo-games.md)).

## Decision

The admin panel previews a build by embedding it in a **sandboxed iframe** whose address is on the game
domain, not on the admin site:

```text
https://preview-{gameKey}.<GAME_DOMAIN>/{token}/{buildId}/…
```

(The token is in the path since 2026-12-06; see BE-0007.)

- The API issues a **short-lived signed preview token** to an admin with `games.preview`. The token is valid
  for one build and expires quickly. Without a valid token the preview address refuses to serve.
- The admin screen asks for a new token when the old one is about to expire.
- The preview uses the **same game player and adapters** as the public site (`packages/game-adapters`), so
  what the admin sees is what players will get.
- The iframe uses the same `sandbox` and `allow` rules as the public player, defined once in
  [../../frontend/game-player.md](../../frontend/game-player.md).
- The admin page only accepts `postMessage` events from the expected preview origin and frame, validates
  them with the shared schema, and never sends session data to the game.
- The preview screen is the only admin route whose content security policy allows a frame, and only from the
  game domain.

## Why

1. **Different origin, no cookie to steal.** The preview host is a different origin from the admin site. The
   admin cookie is host-only, so the browser never sends it there, and the game cannot read or script the
   admin page. The preview host is the same *site* as the admin site, so requests the game sends to the
   admin site are stopped by the `Origin` check and the CSRF token, not by the site boundary.
2. **Private drafts.** A token is required, so an unpublished build cannot be opened by guessing its address.
3. **Honest preview.** Same origin model, same player, same headers as production. Problems show up before
   publishing, not after.
4. **Defence in depth.** Separate origin, sandbox, permissions policy, strict message checks. We do not rely
   on the malware scan or on the sandbox alone.

## Options we considered

| Option | Good | Bad |
|---|---|---|
| Preview on the game domain with a signed token | Real isolation; same as production | Needs token issuing and a private-serving path on the game domain |
| Serve the build from the admin site | Easy to build | The game would share the admin origin and could act as the admin. Unacceptable. |
| Open the preview in a new tab on the game domain | Simple isolation | No device frames, no event panel, weaker review experience; still needs the token |
| Publish first, then check | Nothing to build | Players see broken or unsafe builds |

## Consequences

- The backend must provide token issuing and the private preview serving path. See
  [../../backend/game-pipeline.md](../../backend/game-pipeline.md).
- Preview responses must not be cached by the CDN.
- The preview subdomain shares browser storage only with other previews of the same game, never with the
  live game or other games.
- Each issued token is recorded in the audit log (`game_builds.preview_issued`, with the build and the admin,
  never the token; added in the P2-PL-07 review, 2026-12-14).

## When to revisit

If the game-domain layout in decision 0016 changes, or if a stronger isolation tool becomes practical for
all target browsers.
