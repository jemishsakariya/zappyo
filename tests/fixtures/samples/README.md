# Engine samples

Real games for the engines we must support, used as test builds (kyp/backend/testing.md section 3,
P2-PL-02), and one threaded test game of ours for cross-origin isolation. The owner approved open-source samples on 2026-12-14. Each is processed by the worker and played
on the website in the tests; the results are in kyp/backend/game-pipeline.md section 15.

| Folder             | Engine     | What it is                                                                                                                                                                                                                                                                                                                  | Licence                                                        |
| ------------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `threejs-cubes/`   | Three.js   | A small game written for these tests. The fixtures copy `three.module.js` and `three.core.js` from the `three` npm package into `lib/`.                                                                                                                                                                                     | Our code; Three.js is MIT (© three.js authors)                 |
| `playcanvas-orbs/` | PlayCanvas | A small game written for these tests on the PlayCanvas engine alone (not an editor export). The fixtures copy `playcanvas.min.js` from the `playcanvas` npm package into `lib/`.                                                                                                                                            | Our code; PlayCanvas is MIT (© PlayCanvas Ltd.)                |
| `godot-pong/`      | Godot 4    | The official "Pong" demo from `godotengine/godot-demo-projects` (folder `2d/pong`, commit `64e8cd6`), unchanged except for the added `export_presets.cfg`. `src/godot-sample.ts` exports it with the official Godot editor and web template, downloaded from the Godot release on GitHub and checked against pinned hashes. | MIT (© Godot Engine contributors), see `godot-pong/LICENSE.md` |
| `threaded-worker/` | None (plain JavaScript) | A tiny game written for these tests: its page and a same-origin worker share a `SharedArrayBuffer` through `Atomics`. It shows and reports (`report?…` to its own host) whether it is cross-origin isolated and the answer the worker wrote to shared memory (`42`), so the cross-origin isolation option can be checked in a browser (P8-FE-12, `tests/e2e/real-builds/cross-origin-isolation.spec.ts`). | Our code |

The Unity WebGL sample has no folder here: nothing of it is committed. `src/unity-sample.ts`
(`unitySamplePath()`, or `pnpm unity-sample`) downloads the published build of
[JohannesDeml/UnityWebGL-LoadingTest](https://github.com/JohannesDeml/UnityWebGL-LoadingTest) (MIT,
© 2022 Johannes Deml): a Unity 6 (`6000.0.74f1`) WebGL 2 build with Brotli compression, made by that
project's CI and published at `deml.io/experiments/unity-webgl/6000.0.74f1-webgl2/`. Each of its 8 files is
checked against a pinned SHA-256 and the ZIP is kept in the git-ignored `generated/unity/`. Each download
waits at most 20 seconds to connect and 60 seconds in all, and is tried up to four times, so a short
outage of deml.io does not fail a test run. The Unity
runtime in it is Unity's; it is used here only to test that our pipeline and player run a real Unity
build. The project publishes it with Brotli only, so `unitySamplePath('gzip')` and
`unitySamplePath('uncompressed')` re-pack it: its three `.br` files decompressed (checked against pinned
hashes), written as `.gz` or with no suffix, and `index.html` changed to load them. These two are not Unity
exports. A decompression-fallback Unity build cannot be made this way and still waits for the owner
([decision 0023](../../../kyp/decisions/0023-open-source-engine-samples-as-test-builds.md)).

Construct has no sample: its runtime is not open source and an export needs the Construct editor, so a
Construct build still waits for the owner.
