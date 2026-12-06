/**
 * Construct 2 and 3 exports (kyp/backend/game-pipeline.md section 8): the runtime script `c3runtime.js` (or
 * `c2runtime.js`), and the project data `data.json` beside `appmanifest.json`.
 */
import { matchOf, findFile, signalFrom, type EngineDetector } from '../types.js';

export const constructDetector: EngineDetector = {
  gameType: 'CONSTRUCT',
  detect: (build) =>
    matchOf('CONSTRUCT', [
      signalFrom(
        true,
        findFile(build.paths, /^c[23]runtime\.js$/iu),
        (path) => `${path} is the Construct runtime.`,
      ),
      signalFrom(
        false,
        findFile(build.paths, /^data\.json$/iu),
        (path) => `${path} holds Construct project data.`,
      ),
      signalFrom(
        false,
        findFile(build.paths, /^appmanifest\.json$/iu),
        (path) => `${path} is a Construct app manifest.`,
      ),
    ]),
};
