# FE-0015 — The SDK's message schemas use `zod/mini`, bundled into the SDK

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | The team, at P2-FE-01 |
| **Affects** | `packages/game-sdk/src/messages.ts`, the SDK script built in P2-FE-11, `packages/game-adapters` (the host side), [../game-player.md](../game-player.md) section 10, [../folder-structure.md](../folder-structure.md) section 4 |

## Context

The protocol between a game and the player must have one definition that both sides import
(game-player.md section 10), and the plan asks for one Zod schema per message type: Zod is our contract
language ([decision 0006](../../decisions/0006-zod-schemas-are-the-single-contract.md)). But the SDK runs
inside other people's games and is loaded as one small script "with no dependencies" (folder-structure.md
section 4). The full Zod build is large for that, and its chained methods cannot be tree-shaken.

## Decision

`messages.ts` uses `zod/mini`, the functional build that ships inside the Zod 4 package we already use
(same version, no new library). The SDK script bundles the parts of it the messages use; "no dependencies"
means a game developer installs or loads nothing besides the SDK. The host side imports the same schemas;
`zod/mini` schemas are ordinary Zod 4 schemas, so they work beside the full build in the website and admin
panel.

`@zappyo/game-sdk` imports nothing from our other packages (the same rule as `validation` and `utilities`):
it is published to game developers. The list of SDK capabilities is therefore defined in the SDK and in
`@zappyo/validation` (`SDK_CAPABILITIES`, which the API stores per game); `packages/game-adapters`, which
reads both, tests that the two lists hold the same values.

## Why

- One contract language across the project, and one definition of every message for both sides.
- `zod/mini` keeps the SDK script small: only the checks the messages use are bundled.
- No new library to choose, pin or audit.

## Other options

| Option | Why not |
|---|---|
| Full `zod` in the SDK | A larger script for every game, for features the messages do not use. |
| Hand-written checks in the SDK, Zod only on the host | Two definitions of every message that can drift apart; the plan asks for one. |
| JSON Schema with a small validator | A second contract language, and a library we do not use elsewhere. |

## Consequences

- The SDK build (P2-FE-11) must bundle `zod/mini` and report the script's size; the size is checked in
  that step's tests.
- Code in `packages/game-sdk` uses the functional style (`z.string().check(z.maxLength(64))`,
  `z.optional(…)`), not the chained methods of the full build.
