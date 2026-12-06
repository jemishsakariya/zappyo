/**
 * The fallback (kyp/backend/game-pipeline.md section 8): a build with an entry page and no engine signature
 * is a plain HTML5 game. It is last in the registry and only `LOW`, so any engine match wins over it.
 */
import type { EngineDetector } from '../types.js';

export const html5Detector: EngineDetector = {
  gameType: 'HTML5',
  detect: (build) =>
    build.entryHtml === null
      ? null
      : {
          gameType: 'HTML5',
          confidence: 'LOW',
          evidence: [
            'No engine signature was found, so the entry page runs as a plain HTML5 game.',
          ],
        },
};
