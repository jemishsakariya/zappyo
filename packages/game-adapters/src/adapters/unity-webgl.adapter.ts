/**
 * Unity WebGL builds hosted on the game domain (kyp/frontend/game-player.md section 4).
 *
 * The shared checks already refuse Unity without WebGL 2 or WebAssembly (section 7). This adapter adds the
 * phone warning for large builds. It loads like any hosted build (`attachFrame`): without the SDK, Unity's
 * page is ready at `load` and Unity then shows its own loading bar. The proxy, not the adapter, serves
 * `.wasm`, `.data` and compressed files with the right headers, and cross-origin isolation comes from the
 * runtime config through the frame builder.
 */
import { runChecks } from '../checks/checks.js';
import { buildFrameSpec } from '../frame/frame-builder.js';
import type { GameAdapter } from '../types.js';
import { adapterNameFor } from './adapter-names.js';
import { attachFrame } from './hosted-html5.adapter.js';

/**
 * From this size (the `.data` and `.wasm` files, in MB) a Unity build may run out of memory on a phone:
 * Unity keeps the data in memory and the heap grows on top of it, and phone browsers stop a page sooner
 * than desktop ones. Only a warning; the game still loads.
 */
export const LARGE_UNITY_BUILD_MB = 100;

export const unityWebglAdapter: GameAdapter = {
  name: 'unity-webgl',
  canHandle: (game) => adapterNameFor(game) === 'unity-webgl',
  checkSupport: (game, environment) => runChecks(game, environment),
  warnings: (game, environment) =>
    environment.deviceType === 'PHONE' && (game.minMemoryMb ?? 0) >= LARGE_UNITY_BUILD_MB
      ? ['large-build-on-phone']
      : [],
  buildFrame: (game, hosting) => buildFrameSpec(game, hosting),
  attach: attachFrame,
};
