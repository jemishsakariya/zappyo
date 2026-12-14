/**
 * `delete-build-files` (kyp/backend/jobs-and-worker.md, game-processing queue), queued by the admin's
 * delete and by `purge-inactive-builds`. The API has already set `files_deleted_at` under the game's row
 * lock; this job deletes the files: the build's folder in the games bucket, its manifest, and anything left
 * of its upload in quarantine. The build row stays, so the version history keeps the entry.
 *
 * It checks the rules again and keeps everything if one fails: the files must be marked deleted, the build
 * must not be the game's live build, and it must not be waiting or being processed. Deleting is safe to
 * repeat.
 */
import { storageKeys } from '@zappyo/storage';
import { DELETE_BUILD_FILES, type BuildStatus } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

const IN_PROGRESS: readonly BuildStatus[] = ['QUEUED', 'SCANNING', 'PROCESSING'];

export const deleteBuildFilesJob = defineJob(
  DELETE_BUILD_FILES,
  async ({ buildId }, { database, storage, logger }) => {
    const build = await database.gameBuild.findUnique({
      where: { id: buildId },
      select: {
        status: true,
        storagePrefix: true,
        uploadSessionId: true,
        filesDeletedAt: true,
        activeFor: { select: { id: true } },
      },
    });
    if (build === null) {
      logger.info('the build no longer exists; nothing to delete');
      return;
    }
    if (build.filesDeletedAt === null) {
      logger.warn('the build is not marked deleted; its files are kept');
      return;
    }
    if (build.activeFor !== null) {
      logger.error('the build is the live build of its game; its files are kept');
      return;
    }
    if (IN_PROGRESS.includes(build.status)) {
      logger.error({ status: build.status }, 'the build is being processed; its files are kept');
      return;
    }
    const files = await storage.deletePrefix('games', build.storagePrefix);
    await storage.deleteObject('games', storageKeys.buildManifest(buildId));
    const uploads =
      build.uploadSessionId === null
        ? 0
        : await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(build.uploadSessionId));
    logger.info({ files, uploads }, 'build files deleted');
  },
);
