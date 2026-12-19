# 0023 — Open-source engine samples stand in for the engine builds the owner has not sent

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-14 |
| **Decided by** | Owner (2026-12-14: "use open-source samples"; 2026-12-15: "use an open-source Unity sample for the Unity tests") / Team |
| **Affects** | `tests/fixtures/` (`samples/`, `src/samples.ts`, `src/godot-sample.ts`, `src/unity-sample.ts`, `src/build-once.ts`), `pnpm-workspace.yaml` (`three`, `playcanvas`), the worker's pipeline test, `tests/e2e/real-builds/`; [tech-stack.md](../tech-stack.md), [testing.md](../testing.md) section 5, [backend/game-pipeline.md](../backend/game-pipeline.md) section 15, [frontend/game-player.md](../frontend/game-player.md) section 14 |

## Context

Phase 2 must run a real build of every engine the spec names through upload, processing, preview and play
(P2-PL-06). We made the Phaser and HTML5 Canvas games ourselves (FE-0019). Unity WebGL, Godot, Construct,
PlayCanvas and Three.js builds were to come from the owner, who has none yet and approved open-source
samples instead.

## Decision

1. **Three.js and PlayCanvas:** two small games of ours in `tests/fixtures/samples/`, with the engine
   copied in from its npm package (`three`, `playcanvas`, both MIT) when the fixture is written, the way a
   developer ships it. The two packages are development dependencies of `@zappyo/test-fixtures` only.
   The PlayCanvas game uses the engine alone; it is not a PlayCanvas editor export.
2. **Godot:** the official "Pong" demo of `godotengine/godot-demo-projects` (MIT), kept unchanged in
   `tests/fixtures/samples/godot-pong/` with an added web export preset, and exported by the official Godot
   editor. The editor and the web export template are downloaded from the Godot release on GitHub the first
   time a test asks for the sample, checked against pinned hashes (the release's SHA-512 for the editor, a
   recorded SHA-256 for the template, read out of the template archive with HTTP range requests so only its
   10 MB come down), and kept in the git-ignored `tests/fixtures/generated/godot/`. The built ZIP (about
   10 MB) is never committed.
3. **Construct:** no sample. Construct's runtime is not open source and an export needs the Construct
   editor, so a Construct build still waits for the owner.
4. **Unity WebGL** (amended 2026-12-15, at the owner's request): the published build of
   `JohannesDeml/UnityWebGL-LoadingTest` (MIT, © 2022 Johannes Deml), a Unity 6 (`6000.0.74f1`) WebGL 2
   build with Brotli compression and no decompression fallback, made by the project's own CI (game-ci) and
   published only on its author's site, `deml.io/experiments/unity-webgl/6000.0.74f1-webgl2/`. Its 8 files
   are downloaded the first time a test asks for the sample (`unitySamplePath()` in `src/unity-sample.ts`,
   about 3.5 MB), each checked against a pinned SHA-256, zipped (the `.br` files stored as they are) and kept
   in the git-ignored `tests/fixtures/generated/unity/`. Nothing of it is committed. It covers the Brotli
   mode only: the project publishes no Gzip, uncompressed or decompression-fallback build.
5. **Unity WebGL, Gzip and uncompressed** (amended 2026-12-15, at the owner's request): re-packed from the
   Brotli sample by `src/unity-sample.ts` (`unitySamplePath('gzip' | 'uncompressed')`). The three `.br`
   files are decompressed, checked against the SHA-256 of their content (pinned), and written as `.gz`
   (gzip, level 9) or with no suffix; `index.html` is changed to load those names. Unity writes the same
   framework, data and WebAssembly whatever the compression when the decompression fallback is off, so
   these are the files a Unity export in those modes would hold, but they are **not Unity exports**: the
   records say "re-packed". The decompression-fallback mode (`.unityweb`) cannot be made this way, because
   its loader and framework carry Unity's own decompressor; it still waits for the owner's build, and so
   does a check of our Unity bridge (`.jslib`), which needs a build made with it.

## Why

- A real engine build is what matters for the pipeline and the player: the real file layout, the real
  engine script, WebAssembly, the game pack and the real start-up.
- Building the Godot sample from pinned official downloads keeps a 32 MB WebAssembly file out of Git and
  still gives the same bytes everywhere. GitHub is reachable from CI and from the development sandbox.
- Exporting a Unity build ourselves needs the Unity editor and a Unity licence, which CI and the sandbox do
  not have. The loading-test project is MIT, made to test Unity's web loading, built by public CI from its
  public sources, and current (Unity 6). The Unity runtime inside it is Unity's, licensed to developers to
  ship in their games; we only download it for tests and never commit or serve it to anyone.
- Pinned hashes make the download as safe as a committed file: changed bytes stop the test with a clear
  message instead of running something else.

## Options we considered

| Option | Why not |
|---|---|
| Commit the exported Godot build | A 10 MB binary in the history for good, and a new copy with every Godot update |
| A Godot game someone else exported, from GitHub | None found with a clear licence and a current Godot; we could not check how it was built |
| A Construct game from GitHub | None found that is an export under an open licence; the runtime itself is Scirra's |
| A Unity build from a GitHub repository or release | The ones found were either not under an open licence (one "MIT" project forbids commercial use and ships a third party's game art), had no build in them, or had only the page without the Unity files |
| Commit the Unity build | A 3.5 MB binary of Unity's runtime in the history for good; we keep third-party builds out of Git |
| Wait for the owner's Gzip and uncompressed Unity builds | The owner asked for re-packed variants (2026-12-15): they test the pipeline's gzip and uncompressed paths with real Unity files now; the owner's builds are still welcome |

## Consequences

- The first Godot test on a machine downloads about 80 MB from GitHub and takes about 15 seconds; later runs
  reuse `generated/godot/`. CI downloads it once per job that needs it.
- The editor is the Linux x86-64 one: the Godot sample is built on Linux x86-64 only (CI and the sandbox).
- To move to a new Godot version, change `GODOT_VERSION` and both hashes in `src/godot-sample.ts`.
- The first Unity test on a machine downloads about 3.5 MB from `deml.io` (allowed in the development
  sandbox's network settings; CI has open internet). If the author changes or removes that build, the hash
  check or the download fails and says so; then pin another published version in `src/unity-sample.ts`
  after checking its files.
- **Update (2026-12-16):** `deml.io` began answering some automated downloads with a "One moment, please..."
  bot-check page in place of `index.html`, so the hash check fails (CI run 49822367562, every attempt). We do
  not get around a bot check. CI now keeps the checked sample in the GitHub Actions cache under a key made
  from `src/unity-sample.ts` (the pins), restored before and saved after the scenarios and the integration tests (the worker's build tests use it too), so the author's site
  is asked only when the pins change or the cache is dropped. Until one run gets the real files, the Unity
  tests fail with the hash message.
- The Gzip and uncompressed variants are made from the Brotli ZIP on first use (a few seconds, about 5 MB
  each) and kept beside it. A re-packed build proves our pipeline and player with real Unity files in each
  mode; it does not prove that a build the Unity editor exports in that mode looks the same, which only
  the owner's builds can.
- The Playwright tests hand the proxy's answers to the browser (`route.fulfill`), and a browser never
  decodes an answer handed to it. `tests/e2e/fixtures/game-host.ts` therefore decodes a `br` or `gzip`
  answer before handing it over and keeps every header, which is what a page sees on a real connection
  (checked by hand: Chromium decodes `Content-Encoding: br` sent by a local server over plain HTTP).

## When to revisit

When the owner sends real Unity, Godot or Construct builds: test those as well, the Unity
decompression-fallback mode and the Unity bridge first, then Unity Gzip and uncompressed exports beside
the re-packed variants.

**Note (2026-12-19):** the owner chose to launch with these samples
([0038](./0038-owner-launch-answers.md) point 14). Construct, the Unity decompression-fallback mode and the
Unity bridge are no longer awaited: they stay "not verified" and Phase 2 is closed without them. This
record is unchanged otherwise; a build the owner sends later is tested as above.
