/**
 * `delete-game-files` (kyp/backend/jobs-and-worker.md, game-processing queue), queued by the admin's
 * "Delete forever" (P2-BE-29). The API adds it, with a short delay, in the transaction that deletes the
 * game row, so a job only ever exists for a game being deleted (decision BE-0012). It deletes the game's
 * folder in the games bucket (`games/{gameKey}/`: every build) and the manifest of each build.
 *
 * While the game row still exists (the commit has not happened yet, or the transaction was rolled back)
 * nothing is deleted and the job throws, so BullMQ tries again later; a rolled-back delete ends as a
 * failed job, with every file kept. If another game now has the same key, the files are its own and are
 * kept. Upload folders in quarantine are left to `cleanup-upload-sessions`, which deletes the folders of
 * sessions that no longer exist. Deleting is safe to repeat.
 */
import { storageKeys } from '@zappyo/storage';
import { DELETE_GAME_FILES } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const deleteGameFilesJob = defineJob(
  DELETE_GAME_FILES,
  async ({ gameId, gameKey, buildIds }, { database, storage, logger }) => {
    const game = await database.game.findUnique({ where: { id: gameId }, select: { id: true } });
    if (game !== null) {
      throw new Error('The game still exists, so its files are kept. Trying again later.');
    }
    const owner = await database.game.findUnique({ where: { gameKey }, select: { id: true } });
    if (owner !== null) {
      logger.error({ ownerId: owner.id }, 'another game now has this game key; its files are kept');
      return;
    }
    const files = await storage.deletePrefix('games', storageKeys.gamePrefix(gameKey));
    for (const buildId of buildIds) {
      await storage.deleteObject('games', storageKeys.buildManifest(buildId));
    }
    logger.info({ files, manifests: buildIds.length }, 'game files deleted');
  },
);
