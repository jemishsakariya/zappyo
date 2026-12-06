/**
 * Three.js games (kyp/backend/game-pipeline.md section 8): the library as a file named `three*.js`, or its
 * licence banner bundled into a script, and a `WebGLRenderer` made from it.
 */
import { matchOf, findFile, findScript, signalFrom, type EngineDetector } from '../types.js';

export const threejsDetector: EngineDetector = {
  gameType: 'THREEJS',
  detect: (build) =>
    matchOf('THREEJS', [
      signalFrom(
        true,
        findFile(build.paths, /^three(?:\.module|\.core)?(?:\.min)?\.(?:js|mjs)$/iu),
        (path) => `${path} is the Three.js library.`,
      ),
      signalFrom(
        true,
        findScript(build, /Copyright 2010-\d{4} Three\.js Authors/u),
        (path) => `${path} holds the Three.js licence banner.`,
      ),
      signalFrom(
        false,
        findScript(build, /\bnew\s+THREE\.WebGLRenderer\s*\(/u),
        (path) => `${path} makes a Three.js renderer.`,
      ),
    ]),
};
