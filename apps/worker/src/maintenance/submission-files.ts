/**
 * Deleting a developer submission's stored files (P6-BE-04 expiry, P6-BE-16 retention). The rows stay as
 * the submission's record; each file gets `files_deleted_at`.
 *
 * Deleted: every upload of the submission in quarantine (`uploads/{sessionId}/`, open uploads aborted
 * first), the checked image copies (`submissions/{id}/` in quarantine) and the preview builds
 * (`submissions/{id}/` in the games bucket). Never called for a converted submission: its game's build
 * was made from the ZIP upload and follows the build's own rules.
 */
import { StorageError, storageKeys } from '@zappyo/storage';

import type { JobContext } from '../common/define-job.js';

type FileServices = Pick<JobContext, 'database' | 'storage' | 'signal' | 'now'>;

export async function deleteSubmissionFiles(
  { database, storage, signal, now }: FileServices,
  submissionId: string,
): Promise<void> {
  const sessions = await database.uploadSession.findMany({
    where: { submissionId },
    select: { id: true, status: true, storageKey: true, multipartUploadId: true },
  });
  for (const session of sessions) {
    signal.throwIfAborted();
    if (session.status === 'OPEN') {
      if (session.multipartUploadId !== null) {
        await abortIgnoringMissing(storage, session.storageKey, session.multipartUploadId);
      }
      await database.uploadSession.updateMany({
        where: { id: session.id, status: 'OPEN' },
        data: { status: 'ABORTED' },
      });
    }
    await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(session.id));
  }
  await storage.deletePrefix('quarantine', storageKeys.submissionPrefix(submissionId));
  await storage.deletePrefix('games', storageKeys.submissionPrefix(submissionId));
  await database.submissionFile.updateMany({
    where: { submissionId, filesDeletedAt: null },
    data: { filesDeletedAt: now() },
  });
}

async function abortIgnoringMissing(
  storage: FileServices['storage'],
  key: string,
  uploadId: string,
): Promise<void> {
  try {
    await storage.abortMultipartUpload('quarantine', key, uploadId);
  } catch (error) {
    if (!(error instanceof StorageError && error.code === 'NOT_FOUND')) {
      throw error;
    }
  }
}
