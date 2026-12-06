# FE-0019 — The SDK examples are plain-script games built by copying, with Phaser 4, and run in the real player in a browser test

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | The team, at P2-FE-12 |
| **Affects** | `packages/game-sdk/examples/`, `packages/game-sdk/scripts/build-examples.mjs`, `packages/game-sdk/README.md`, `tests/fixtures` (`example-*.zip`), `apps/web/tests/player/` (the harness and `sdk-examples.spec.ts`), [../game-player.md](../game-player.md) sections 9 and 14, [../../tech-stack.md](../../tech-stack.md) |

## Context

P2-FE-12 asks for a small real game for plain JavaScript / HTML5 Canvas and for Phaser, each with and
without the SDK, a Unity WebGL bridge, a developer guide, and the built examples as test fixtures. The
phase review (P2-PL-01) made the Phaser and Canvas examples the real builds those engines are verified
with in P2-FE-15. The step is done when each example runs inside the player, but the game page that holds
the player comes only in P2-FE-13. Phaser is not in [../../tech-stack.md](../../tech-stack.md).

## Decision

- **Each example is a complete folder of plain browser scripts** (`examples/<name>/`: `index.html`,
  `game.js`, `style.css`, SVG assets), with no build tool, so a developer can read and copy one folder. The
  `-sdk` and `-plain` versions are the same game; the SDK calls are marked `SDK:`.
- **`scripts/build-examples.mjs` makes the builds** in `dist/examples/<name>/` by copying the folder and
  adding what a developer copies in: `zappyo-sdk.js` (built with esbuild, FE-0018) and Phaser's
  `dist/phaser.min.js` as `lib/phaser.min.js`. It runs in the package `build`.
- **Phaser 4.2.1** (MIT, the latest stable) is a development dependency of `packages/game-sdk` only. No
  Zappyo app or package ships it; it is copied into the Phaser example builds.
- **The fixtures are the built examples**: `tests/fixtures` zips `dist/examples/<name>` into
  `example-canvas-sdk.zip`, `example-canvas-plain.zip`, `example-phaser-sdk.zip` and
  `example-phaser-plain.zip`. It depends on `@zappyo/game-sdk`, so Turborepo builds the examples first. The
  worker's pipeline test processes them like every other fixture.
- **The browser check uses the real player controller now.** `apps/web/tests/player/sdk-examples.spec.ts`
  bundles a bare harness page around `createPlayerController` (esbuild, at test time), answers the page's
  origin and a game host with `page.route`, and serves each build with a policy that forbids inline
  scripts. It runs on the website's desktop and phone Chromium projects in CI. `apps/web` gets
  `@zappyo/game-adapters`, `@zappyo/game-sdk` and esbuild as development dependencies for it. P2-FE-15
  adds the full path (upload, processing, the proxy and the real game page).
- **The Unity bridge** (`ZappyoSdk.jslib`, plain ES5, and `ZappyoSdk.cs`) is tested against a stand-in for
  the Unity runtime. It is checked in a real Unity build when the owner supplies one (P2-FE-15).

## Why

- Plain scripts are what most HTML5 game developers start from and what the guide can explain line by line.
- One build script keeps the examples, the fixtures and the browser test on exactly the same files.
- Phaser is the most used HTML5 game framework, and the plan names it; the latest major version is what a
  new developer installs.
- A browser test with the real controller proves the examples, the SDK and the player work together now,
  rather than waiting two steps for the page, and catches a broken example in CI.

## Other options

| Option | Why not |
|---|---|
| Examples written in TypeScript with a bundler | A build step between the reader and the code; most developers copy plain scripts. |
| Phaser 3 | Still widely used, but Phaser 4 is the current stable version. A Phaser 3 game uses the SDK the same way. |
| Phaser from a CDN in the example page | A game can load scripts only from its own host (`script-src 'self'`). |
| Commit the built examples (with Phaser and the SDK script) | 2.8 MB of generated code in Git (Phaser is 1.4 MB, copied into two builds) that can fall behind the sources. |
| Wait for P2-FE-13 to test the examples in a browser | Leaves the "runs inside the player" condition of this step unproven. |

## Consequences

- `pnpm install` fetches Phaser (about 110 MB unpacked, cached by pnpm) for every workspace install.
- A new example needs an entry in `EXAMPLES` (build script), `EXAMPLE_NAMES` and the catalogue
  (fixtures), the browser test and the README; the README test lists the example folders.
