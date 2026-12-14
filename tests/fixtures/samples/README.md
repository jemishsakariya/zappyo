# Engine samples

Real games for the engines we must support, used as test builds (kyp/backend/testing.md section 3,
P2-PL-02). The owner approved open-source samples on 2026-12-14. Each is processed by the worker and played
on the website in the tests; the results are in kyp/backend/game-pipeline.md section 15.

| Folder             | Engine     | What it is                                                                                                                                                                                                                                                                                                                  | Licence                                                        |
| ------------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `threejs-cubes/`   | Three.js   | A small game written for these tests. The fixtures copy `three.module.js` and `three.core.js` from the `three` npm package into `lib/`.                                                                                                                                                                                     | Our code; Three.js is MIT (© three.js authors)                 |
| `playcanvas-orbs/` | PlayCanvas | A small game written for these tests on the PlayCanvas engine alone (not an editor export). The fixtures copy `playcanvas.min.js` from the `playcanvas` npm package into `lib/`.                                                                                                                                            | Our code; PlayCanvas is MIT (© PlayCanvas Ltd.)                |
| `godot-pong/`      | Godot 4    | The official "Pong" demo from `godotengine/godot-demo-projects` (folder `2d/pong`, commit `64e8cd6`), unchanged except for the added `export_presets.cfg`. `src/godot-sample.ts` exports it with the official Godot editor and web template, downloaded from the Godot release on GitHub and checked against pinned hashes. | MIT (© Godot Engine contributors), see `godot-pong/LICENSE.md` |

Construct has no sample: its runtime is not open source and an export needs the Construct editor, so a
Construct build still waits for the owner.
