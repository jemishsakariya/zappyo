/**
 * `cleanup-temp-files` (kyp/backend/jobs-and-worker.md, maintenance queue), every hour. A build's work
 * folder (`{tempDir}/builds/{buildId}/`, decision BE-0004) is removed when its build ends; a crash or a
 * stopped machine can leave one behind, and the temp disk is limited.
 *
 * A folder untouched for 6 hours is removed unless its build is still waiting or being processed (a retry
 * on this worker continues from it). A folder whose name is not a build id, or whose build no longer
 * exists, is removed too. The job cleans the temp folder of the worker that runs it.
 */
import type { Dirent } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { CLEANUP_TEMP_FILES } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

/** How long a work folder must be untouched before it counts as left behind. */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;
const BUILD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export const cleanupTempFilesJob = defineJob(
  CLEANUP_TEMP_FILES,
  async (_payload, { database, tempDir, now, logger, signal }) => {
    const root = join(tempDir, 'builds');
    const entries = await entriesOf(root);
    const cutoff = now().getTime() - STALE_AFTER_MS;
    const stale: string[] = [];
    for (const entry of entries) {
      const { mtimeMs } = await stat(join(root, entry.name));
      if (mtimeMs < cutoff) {
        stale.push(entry.name);
      }
    }
    const builds = await database.gameBuild.findMany({
      where: { id: { in: stale.filter((name) => BUILD_ID.test(name)) } },
      select: { id: true, status: true },
    });
    const inProgress = new Set(
      builds
        .filter((build) => ['QUEUED', 'SCANNING', 'PROCESSING'].includes(build.status))
        .map((build) => build.id),
    );
    let removed = 0;
    for (const name of stale) {
      signal.throwIfAborted();
      if (!inProgress.has(name)) {
        await rm(join(root, name), { recursive: true, force: true });
        removed += 1;
      }
    }
    logger.info({ removed, kept: entries.length - removed }, 'temp folders cleaned up');
  },
);

async function entriesOf(folder: string): Promise<Dirent[]> {
  try {
    return await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if (error instanceof Error && Reflect.get(error, 'code') === 'ENOENT') {
      return [];
    }
    throw error;
  }
}
