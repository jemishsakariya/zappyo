/**
 * `disable-game-origin` (kyp/backend/jobs-and-worker.md, game-processing queue), queued by an emergency
 * disable. By then the game is already refused everywhere: the API cleared its cached game-origin answer,
 * so the proxy refuses the game's pages at once. What may remain are copies of its HTML pages a CDN holds
 * (`max-age=60`, kyp/backend/game-pipeline.md section 10).
 *
 * No CDN sits in front of the game hosts yet: the purge call is added with the CDN itself (kyp/deployment.md).
 * Until then the job checks that the game is still disabled and logs that there is nothing to purge.
 */
import { DISABLE_GAME_ORIGIN } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const disableGameOriginJob = defineJob(
  DISABLE_GAME_ORIGIN,
  async ({ gameId }, { database, logger }) => {
    const game = await database.game.findUnique({
      where: { id: gameId },
      select: { gameKey: true, isDisabled: true },
    });
    if (game === null || !game.isDisabled) {
      logger.info({ gameId }, 'game is not disabled; nothing to purge');
      return;
    }
    logger.info(
      { gameId, gameKey: game.gameKey },
      'no CDN is configured; nothing to purge (cached game pages expire within 60 seconds)',
    );
  },
);
