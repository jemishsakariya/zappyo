# 0023 — Open-source engine samples stand in for the engine builds the owner has not sent

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-14 |
| **Decided by** | Owner (2026-12-14: "use open-source samples") / Team |
| **Affects** | `tests/fixtures/` (`samples/`, `src/samples.ts`, `src/godot-sample.ts`), `pnpm-workspace.yaml` (`three`, `playcanvas`), the worker's pipeline test, `tests/e2e/real-builds/`; [tech-stack.md](../tech-stack.md), [testing.md](../testing.md) section 5, [backend/game-pipeline.md](../backend/game-pipeline.md) section 15, [frontend/game-player.md](../frontend/game-player.md) section 14 |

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
4. **Unity WebGL:** still waits for the owner's build; an open-source Unity sample is possible if the owner
   asks for it (it needs the Unity editor and a licence to export).

## Why

- A real engine build is what matters for the pipeline and the player: the real file layout, the real
  engine script, WebAssembly, the game pack and the real start-up.
- Building the Godot sample from pinned official downloads keeps a 32 MB WebAssembly file out of Git and
  still gives the same bytes everywhere. GitHub is reachable from CI and from the development sandbox.

## Options we considered

| Option | Why not |
|---|---|
| Commit the exported Godot build | A 10 MB binary in the history for good, and a new copy with every Godot update |
| A Godot game someone else exported, from GitHub | None found with a clear licence and a current Godot; we could not check how it was built |
| A Construct game from GitHub | None found that is an export under an open licence; the runtime itself is Scirra's |

## Consequences

- The first Godot test on a machine downloads about 80 MB from GitHub and takes about 15 seconds; later runs
  reuse `generated/godot/`. CI downloads it once per job that needs it.
- The editor is the Linux x86-64 one: the Godot sample is built on Linux x86-64 only (CI and the sandbox).
- To move to a new Godot version, change `GODOT_VERSION` and both hashes in `src/godot-sample.ts`.

## When to revisit

When the owner sends real Unity, Godot or Construct builds: test those as well.
