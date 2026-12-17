/**
 * `disable-game-origin` (kyp/backend/jobs-and-worker.md, game-processing queue), queued by an emergency
 * disable. By then the game is already refused everywhere: the API cleared its cached game-origin answer,
 * so the proxy refuses the game's pages at once. What may remain are copies of its files Cloudflare's edge
 * holds (`max-age=60` for HTML pages, much longer for build files: kyp/backend/game-pipeline.md section 10).
 *
 * With `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_PURGE_TOKEN` set (P8-PL-05), the job purges the game's host from
 * the edge, so the next request reaches the proxy, which refuses it. Without them no CDN is configured
 * (local development, tests) and the job only logs that there is nothing to purge.
 *
 * A purge that Cloudflare refuses (a wrong token or zone) is not retried: it is logged at `error`, and the
 * worker reports the job's final failure to the error tracker. Cached HTML still expires within 60 seconds.
 */
import { DISABLE_GAME_ORIGIN } from '@zappyo/validation';
import { UnrecoverableError } from 'bullmq';
import type { z } from 'zod';

import { defineJob, type JobContext } from '../common/define-job.js';
import { EdgeCacheRefusedError } from '../common/edge-cache.js';

/** The job's work, apart from its spec, so tests can run it with a stand-in edge cache. */
export async function disableGameOrigin(
  { gameId }: z.infer<typeof DISABLE_GAME_ORIGIN.payload>,
  { database, logger, edgeCache, signal }: JobContext,
): Promise<void> {
  const game = await database.game.findUnique({
    where: { id: gameId },
    select: { gameKey: true, isDisabled: true },
  });
  if (game === null || !game.isDisabled) {
    logger.info({ gameId }, 'game is not disabled; nothing to purge');
    return;
  }
  if (edgeCache === undefined) {
    logger.info(
      { gameId, gameKey: game.gameKey },
      'no CDN is configured; nothing to purge (cached game pages expire within 60 seconds)',
    );
    return;
  }
  try {
    const { host } = await edgeCache.purgeGame(game.gameKey, signal);
    logger.info({ gameId, gameKey: game.gameKey, host }, 'game host purged from the edge cache');
  } catch (error) {
    if (error instanceof EdgeCacheRefusedError) {
      logger.error({ err: error, gameId }, 'Cloudflare refused the purge; not retried');
      throw new UnrecoverableError(error.message);
    }
    throw error;
  }
}

export const disableGameOriginJob = defineJob(DISABLE_GAME_ORIGIN, disableGameOrigin);
