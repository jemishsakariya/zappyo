/**
 * `apply-build-headers` (kyp/backend/jobs-and-worker.md, game-processing queue), queued by the API for each
 * of a game's builds when its cross-origin isolation setting changes. It rewrites the stored headers of a
 * ready build to match the setting as it is when the job runs (kyp/backend/game-pipeline.md section 14).
 *
 * - A build still waiting or being processed: the job fails and is retried. `FINALIZE` also reads the
 *   setting again and rewrites what `STORE` wrote, so a long build ends right even when the retries run out.
 * - A build that is failed, rejected or whose files were deleted: nothing to do.
 * - If the setting changes again while the job runs, the job goes round once more, because a second job
 *   with the same id is not added while this one is active.
 *
 * No CDN sits in front of the game hosts yet: the purge of cached pages is added with the CDN
 * (kyp/deployment.md). HTML is cached for 60 seconds, so the new headers reach visitors within a minute.
 */
import { APPLY_BUILD_HEADERS } from '@zappyo/validation';

import { defineJob, type JobContext } from '../common/define-job.js';
import { applyStoredHeaders } from './build-headers.js';
import { readManifest } from './stages/finalize.js';

/** How many times the job reads the setting again when it changed during the rewrite. */
const MAX_ROUNDS = 3;

export const applyBuildHeadersJob = defineJob(APPLY_BUILD_HEADERS, async ({ buildId }, context) => {
  for (let round = 1; round <= MAX_ROUNDS; round += 1) {
    const isolated = await applyOnce(buildId, context);
    if (isolated === null) {
      return;
    }
    if ((await isolationOf(buildId, context)) === isolated) {
      return;
    }
    context.logger.info('the isolation setting changed during the rewrite; applying it again');
  }
  throw new Error('The isolation setting kept changing; the job is retried.');
});

/** Rewrites the headers once; returns the isolation value used, or `null` when there is nothing to do. */
async function applyOnce(buildId: string, { database, storage, logger }: JobContext) {
  const build = await database.gameBuild.findUnique({
    where: { id: buildId },
    select: {
      status: true,
      filesDeletedAt: true,
      game: {
        select: { gameKey: true, runtimeConfig: { select: { isCrossOriginIsolated: true } } },
      },
    },
  });
  if (build === null || build.filesDeletedAt !== null) {
    logger.info('the build or its files are gone; nothing to rewrite');
    return null;
  }
  if (build.status === 'QUEUED' || build.status === 'SCANNING' || build.status === 'PROCESSING') {
    throw new Error('The build is still being processed; the job is retried.');
  }
  if (build.status !== 'READY') {
    logger.info({ status: build.status }, 'the build has no stored files; nothing to rewrite');
    return null;
  }
  const manifest = await readManifest(storage, buildId);
  if (manifest === null) {
    throw new Error('The manifest of a ready build is missing.');
  }
  const crossOriginIsolated = build.game.runtimeConfig?.isCrossOriginIsolated ?? false;
  const rewritten = await applyStoredHeaders({
    storage,
    gameKey: build.game.gameKey,
    buildId,
    files: manifest.files,
    crossOriginIsolated,
  });
  logger.info(
    { rewritten, files: manifest.files.length, crossOriginIsolated },
    'build headers applied; no CDN is configured, so there is nothing to purge',
  );
  return crossOriginIsolated;
}

async function isolationOf(buildId: string, { database }: JobContext): Promise<boolean> {
  const build = await database.gameBuild.findUniqueOrThrow({
    where: { id: buildId },
    select: { game: { select: { runtimeConfig: { select: { isCrossOriginIsolated: true } } } } },
  });
  return build.game.runtimeConfig?.isCrossOriginIsolated ?? false;
}
