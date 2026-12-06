/**
 * Godot web exports (kyp/backend/game-pipeline.md section 8): `<name>.pck` (the game data) beside
 * `<name>.wasm` and `<name>.js` (the engine), and an entry page calling `new Engine(`.
 */
import { matchOf, findFile, signalFrom, type EngineDetector } from '../types.js';

export const godotDetector: EngineDetector = {
  gameType: 'GODOT',
  detect: (build) => {
    const pack = findFile(build.paths, /\.pck$/iu);
    const engineCall = /\bnew\s+Engine\s*\(/u;
    return matchOf('GODOT', [
      signalFrom(true, pack, (path) => `${path} is a Godot game pack.`),
      signalFrom(
        true,
        build.entryHtml !== null && engineCall.test(build.entryHtml) ? 'entry' : undefined,
        () => 'The entry page starts a Godot engine.',
      ),
      signalFrom(
        false,
        pack === undefined
          ? undefined
          : build.paths.find((path) => path === pack.replace(/\.pck$/iu, '.wasm')),
        (path) => `${path} is the WebAssembly engine beside the game pack.`,
      ),
    ]);
  },
};
