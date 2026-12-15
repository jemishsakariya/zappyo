# FE-0017 — The GamePlayer is a controller without React, a hook and a stage; a hidden page pauses the game

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | The team, at P2-FE-10 |
| **Affects** | `packages/game-adapters/src/player/` (`player-controller.ts`, `use-game-player.ts`, `use-fullscreen.ts`, `game-player-stage.tsx`, `game-player.tsx`), `HostMessenger.refuseOpenRequests`, `apps/web/features/player` (P2-FE-13), the admin preview (P2-FE-14), [../game-player.md](../game-player.md) sections 3, 8, 10 and 12 |

## Context

The player core joins the state machine (P2-FE-02), the checks (P2-FE-03), the frame builder (P2-FE-04),
the host messaging (P2-FE-05) and the adapters (P2-FE-06 to P2-FE-09) and draws them. Most of it is
decisions about what happens when, which are easy to get wrong and slow to test through a browser. The
website's action bar (Restart, Fullscreen) sits outside the stage, and the admin preview has none. React
runs every effect twice in development (StrictMode), so a machine that is disposed on unmount must be
replaceable. Section 12 also says a session ends when the page is hidden, which the machine has no input
for.

## Decision

- **`createPlayerController`** holds everything that is not drawing, with no React: it resolves the
  adapter and builds the frame once (a failure is a `problem`, shown as the error screen; Play is never
  offered), runs the checks at once on Play and in `rotate`, follows each frame through `adapter.attach`,
  maps the adapter callbacks to machine inputs, refuses every open request, and pauses the game while the
  page is hidden. `start` after `stop` makes a new machine, so StrictMode works.
- **`useGamePlayer`** makes one controller per mounted player, reads it with `useSyncExternalStore`,
  starts it on mount and stops it on unmount, and wires the page's events (visibility, orientation).
  It returns the view, the actions and fullscreen, so the website draws its own action bar from the same
  object. Event props are read from the latest render.
- **`GamePlayerStage`** draws the view: one screen per state, the iframe only in `loading` and `playing`
  (with a new React `key` per frame load), the fullscreen exit control and the rotate prompt.
  **`GamePlayer`** is both in one element, for a page without an action bar.
- **A hidden page pauses the game** (`host_pause` / `host_resume` with `reason: 'visibility'`) and does not
  end the play session. A session ends on Restart, on an error and when the player leaves the page
  (unmount). Sending a session's length when the tab is closed is the analytics client's job
  (P7-FE-03, `sendBeacon` on `pagehide`).
- **Requests are refused** with `HostMessenger.refuseOpenRequests()` after every message, until ads
  (Phase 5) and saved progress exist. (Since P3-FE-16, progress requests go to the page's handlers and
  each other request is refused with `HostMessenger.refuse`: [FE-0026](./FE-0026-account-library-sync-and-saved-progress.md).)

## Why

- The logic is tested in Node with fakes, fast and to 100% of lines and branches; the React layer is
  thin and tested in jsdom.
- One object serves the website (stage + its own action bar) and the admin preview (one element).
- Pausing keeps the game where the visitor left it when they come back; ending the session on every tab
  switch would cut one play into many short sessions.

## Other options

| Option | Why not |
|---|---|
| All logic in the React component | Every rule would need a rendered component to test; effects and StrictMode make the order of events hard to follow. |
| A machine input for "page hidden" that ends the session | A visitor switching tabs for a moment would lose their game state on return, or start a second session for one play. |
| An imperative `ref` handle for Restart and Fullscreen | The action bar also needs state (Restart only while playing); a hook gives both without a second source of truth. |

## Consequences

- The website keys the player by game (`key={game.gameKey}`): the controller is made once, for the first
  `game` it is given.
- `checking` lasts no time: the checks run as Play is pressed, so the stage draws it like `loading`.
- The session length the machine measures includes time the page was hidden.
