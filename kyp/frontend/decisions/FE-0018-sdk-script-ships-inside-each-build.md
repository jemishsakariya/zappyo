# FE-0018 — The SDK script is one file built with esbuild and ships inside each game build

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-06 |
| **Decided by** | The team, at P2-FE-11 |
| **Affects** | `packages/game-sdk` (`src/sdk.ts`, `src/script.ts`, `scripts/build-sdk-script.mjs`), the developer guide and examples (P2-FE-12), the worker's `CONFIGURE` stage (`apps/worker/src/game-processing/stages/configure.ts`), [../game-player.md](../game-player.md) section 9, [../../backend/game-pipeline.md](../../backend/game-pipeline.md) section 9, [../../tech-stack.md](../../tech-stack.md) |

## Context

The Game SDK is offered as an npm package and as one script file a game loads with a `<script>` tag
(game-player.md section 9). The package is TypeScript compiled with `tsc`, which makes one file per
module and does not bundle `zod/mini` ([FE-0015](./FE-0015-sdk-messages-on-zod-mini.md)), so the script
file needs a bundler. Nothing in [../../tech-stack.md](../../tech-stack.md) bundles a plain browser
script: Next.js bundles only its apps.

Every game document is served with `script-src 'self' …`
(`apps/api/src/modules/game-builds/game-document-headers.ts`, P2-BE-19). A game can load scripts only from
its own host, so the script has to come from the build or from a host added to that list.

## Decision

- **esbuild bundles the script.** `scripts/build-sdk-script.mjs` builds `src/script.ts` and everything it
  imports, `zod/mini` included, into one minified IIFE for ES2020 browsers, `dist/zappyo-sdk.js`. It runs
  after `tsc` in the package's `build`. The script adds only `window.ZappyoGameSDK`; loading it twice keeps
  the first SDK. esbuild 0.28.2 is a development dependency of `packages/game-sdk` only.
- **The script ships inside each build.** The developer guide (P2-FE-12) tells developers to copy
  `zappyo-sdk.js` into their build and load it with a relative `<script src>`. The game header stays
  `script-src 'self'`; no Zappyo host is added to it.
- **The file name is fixed: `zappyo-sdk.js`.** The worker's `CONFIGURE` stage suggests the `LIFECYCLE`
  capability for a build that has a file of that name (in any folder) or code that holds the SDK's
  `sdk_hello` message (the npm package bundled into the game). The suggestion is made only for a game
  without a saved runtime configuration; ads and saved progress are always the admin's choice.
- **The script has a size limit:** 12 KiB gzipped, checked by `src/script.test.ts` on every test run.
  Measured at P2-FE-11: 33,684 bytes minified, 10,807 bytes gzipped, most of it `zod/mini`.

## Why

- esbuild is a single development tool with no configuration file, already in the lockfile (Vite and
  `tsx` use it), and makes the smallest script in one call. A test can run the same build into a
  temporary folder.
- A script inside the build is served from the game's own isolated host, so it changes no security
  header, works offline in the local stack, and cannot change under a game that was tested with one
  version. Games that bundle the npm package need nothing else.
- A fixed file name lets the worker see that a build uses the SDK without running it.

## Other options

| Option | Why not |
|---|---|
| Serve the script from a fixed Zappyo host and add that host to every game's `script-src` | Every game would run code from a shared host that can change without a new build; a fault there breaks every game at once. It also needs a host with its own caching and security headers. Possible later, with a new decision. |
| Rollup or tsup to bundle | More configuration for the same output; tsup is built on esbuild. |
| `tsc --outFile` | Cannot bundle a package from `node_modules` (`zod/mini`) and needs a non-module build. |
| Write the script by hand, without `zod/mini` | Two copies of the message rules would drift; FE-0015 chose one shared definition. |

## Consequences

- A game that updates the SDK copies the new file into a new build. The protocol is versioned
  (game-player.md section 10), so an old script keeps working with a newer host.
- A larger script (more than 12 KiB gzipped) fails the tests and needs a new look at what is bundled.
- If the script is ever served from a Zappyo host, the header builder, its test, the worker check and
  this record change together.
