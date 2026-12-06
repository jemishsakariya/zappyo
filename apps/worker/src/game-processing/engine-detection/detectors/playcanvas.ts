/**
 * PlayCanvas exports (kyp/backend/game-pipeline.md section 8): the engine `playcanvas-stable.min.js`, the
 * start script `__start__.js` with `__settings__.js`, and `config.json`.
 */
import { matchOf, findFile, signalFrom, type EngineDetector } from '../types.js';

export const playcanvasDetector: EngineDetector = {
  gameType: 'PLAYCANVAS',
  detect: (build) =>
    matchOf('PLAYCANVAS', [
      signalFrom(
        true,
        findFile(build.paths, /^playcanvas[\w.-]*\.js$/iu),
        (path) => `${path} is the PlayCanvas engine.`,
      ),
      signalFrom(
        true,
        findFile(build.paths, /^__start__\.js$/iu),
        (path) => `${path} is the PlayCanvas start script.`,
      ),
      signalFrom(
        false,
        findFile(build.paths, /^__settings__\.js$/iu),
        (path) => `${path} holds PlayCanvas settings.`,
      ),
      signalFrom(
        false,
        findFile(build.paths, /^config\.json$/iu),
        (path) => `${path} may be a PlayCanvas config.`,
      ),
    ]),
};
