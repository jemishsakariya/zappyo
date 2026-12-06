/**
 * Phaser games (kyp/backend/game-pipeline.md section 8): the library as a file named `phaser*.js`, or its
 * version banner bundled into a script, and the game made with `new Phaser.Game(`.
 */
import { matchOf, findFile, findScript, signalFrom, type EngineDetector } from '../types.js';

export const phaserDetector: EngineDetector = {
  gameType: 'PHASER',
  detect: (build) => {
    const gameCall = /\bnew\s+Phaser\.Game\s*\(/u;
    return matchOf('PHASER', [
      signalFrom(
        true,
        findFile(build.paths, /^phaser[\w.-]*\.js$/iu),
        (path) => `${path} is the Phaser library.`,
      ),
      signalFrom(
        true,
        findScript(build, /\bPhaser v\d+\.\d+|\bPhaser v['"`]\s*\+/u),
        (path) => `${path} holds the Phaser version banner.`,
      ),
      signalFrom(
        false,
        findScript(build, gameCall) ??
          (build.entryHtml !== null && gameCall.test(build.entryHtml)
            ? 'the entry page'
            : undefined),
        (path) => `${path} makes a Phaser game.`,
      ),
    ]);
  },
};
