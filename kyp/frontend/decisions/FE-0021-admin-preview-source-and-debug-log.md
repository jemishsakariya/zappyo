# FE-0021 — The admin preview: the API's address checked by the player, a new address from the next frame, and a debug log in the package

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | The team, at P2-FE-14 |
| **Affects** | `packages/game-adapters/src/frame/frame-builder.ts` (`buildPreviewUrl`, `buildPreviewFrameSpec`), `src/player/player-controller.ts` and `use-game-player.ts` (`previewSource`, `setPreviewSource`), `src/player/player-debug-log.ts` and `player-debug-log-list.tsx`, [../game-player.md](../game-player.md) sections 5 and 13, the admin preview (P2-AD-19) |

## Context

The admin panel previews a build that is not published. The API gives a short-lived address with the
token in its path, `{protocol}://preview-{gameKey}.{GAME_DOMAIN}/{token}/{buildId}/{entryPoint}` (P2-BE-19,
[BE-0007](../../backend/decisions/BE-0007-proxy-served-game-files-and-preview-token.md)). The player must
use that address instead of building the public one, expect the game's messages from the preview host,
and keep the sandbox of public play. The token lasts 15 minutes, so the admin screen asks for a new address
while a preview may be running. The admin preview also shows a log of what the player and the game do.

## Decision

- **The player checks the API's address.** `buildPreviewUrl` accepts only this build's entry page on this
  game's preview host: the same protocol, host and port as `GAME_DOMAIN` with `preview-` before the game key,
  a token of the characters the API uses (16 to 1024 of `A-Z a-z 0-9 _ ~ . -`), the game's build id and its
  encoded entry point, and no user name, query or fragment. Anything else is the problem
  `invalid-preview-source` (the error screen). The runtime parameters are added as the query string, as for
  public play. The sandbox and `allow` list come from the same functions as public play.
- **`previewSource` is an option of the controller, `useGamePlayer` and `GamePlayer`.** Messages are
  expected from the origin of the frame's own address, so the preview host is the only one accepted. An
  external game has no preview (`not-hosted`).
- **A new address is used from the next frame on.** `setPreviewSource` (the hook calls it when the prop
  changes) changes the address at once while no game runs; while one loads or plays, it keeps its frame and
  the next one (Restart, Retry) loads the new address. A refused new address is a problem and removes the
  frame.
- **The debug log is in the package:** `usePlayerDebugLog` gives the player's `onEvent`, `onMessage`,
  `onDrop` and `onProblem` and keeps the last 200 lines; `PlayerDebugLogList` draws them. The admin panel
  places and styles the panel around it.

## Why

- The address comes from our own API, but the player is the last place that can stop a wrong frame: a bug or
  a changed address format would otherwise load another host with `allow-same-origin` inside the admin panel.
- Changing a running frame's address would reload the game under the admin with no player event; waiting
  for the next frame keeps the player's states true.
- One log in the package means the website's and the admin's player events read the same, and the wording
  is tested with the player.

## Other options

| Option | Why not |
|---|---|
| Trust the address as given | One wrong value would frame an unknown host with the game's sandbox and our page's messages. |
| Check only the host | A token or path from another build would still load; the full check costs nothing. |
| A new player (React `key`) for every new token | Reloads the running game every 15 minutes. |
| The admin panel builds its own log | The same event wording would be written twice and drift. |

## Consequences

- The admin panel needs `GAME_DOMAIN` and `GAME_DOMAIN_PROTOCOL` in its configuration and `siteOrigin` set to
  its own origin, so the check can rebuild the preview host (P2-AD-19).
- If the API changes the preview address format (packages/storage `gamePreview`), `buildPreviewUrl` and its
  tests change with it.
