# FE-0022 — After the frame's `load`, wait half a second for a late SDK hello

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-12 |
| **Decided by** | The team, at P2-FE-15 (found by the real-build tests) |
| **Affects** | `packages/game-adapters/src/adapters/hosted-html5.adapter.ts` (`attachFrame`, `SDK_HELLO_GRACE_MS`), so the hosted HTML5, Unity WebGL, external and custom adapters; [../game-player.md](../game-player.md) sections 4, 9 and 11; `packages/game-sdk/README.md` |

## Context

The player decides when a game is ready. A game with the SDK is ready when it sends `game_ready`; a game
without it is ready at the frame's `load` event. A game counted as "with the SDK" only if its `sdk_hello`
had arrived **before** `load` (P2-FE-06).

The real-build tests (P2-FE-15) play the Canvas SDK example on the website's game page and hold back its
images, so it never sends `game_ready`. Chromium and Firefox showed the loading screen and then the timeout,
as they should. WebKit (Safari, and every browser on an iPhone) showed the game as playing. Tracing the
page showed why: the game posts its hello while its scripts run, before its `load`, but WebKit delivers that
message to the page about 5 ms **after** the frame's `load` event. In Chromium the hello came only 3 ms
before `load`, so the order is a race in every browser, not only in WebKit. Losing the race means an SDK
game is shown before it is ready (a blank or half-drawn canvas) and its progress is ignored.

## Decision

- After the frame's `load`, when no hello has arrived yet, the adapter waits `SDK_HELLO_GRACE_MS`
  (500 ms) before it treats the game as one without the SDK. A hello within that wait means the game uses
  the SDK: it is ready on `game_ready`, and the loading time limit still covers a game that never sends it.
- A hello after the wait changes nothing: the game is already playing, as before.
- The wait is cancelled when the frame is left (`detach`).
- The SDK's rule for game makers does not change: start the SDK at once, before the page's `load`.

## Alternatives considered

- **Use the game's `LIFECYCLE` capability as the sign of the SDK.** The admin can turn it off, a game can
  use the SDK with it off, and the capability means "record lifecycle events", not "wait for ready". Not
  chosen.
- **Wait for the hello with no time limit.** A game without the SDK would then wait for the loading time
  limit and time out. Not chosen.
- **A shorter wait.** The measured delay was a few milliseconds, but it grows on a busy phone. Half a
  second is short enough not to be noticed at the end of loading and long enough for a slow device.

## Consequences

- A game without the SDK leaves the loading screen half a second after its `load`.
- Unit tests in `hosted-html5.adapter.test.ts` cover a hello just after `load`, a hello after the wait and
  the cancelled wait; the controller, component and admin preview tests run the wait on fake timers.
- `tests/e2e/real-builds/game-page.spec.ts` checks it in real browsers: the never-ready test fails in
  Desktop WebKit without the wait.
