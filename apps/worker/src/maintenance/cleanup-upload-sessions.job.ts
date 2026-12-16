/**
 * `cleanup-upload-sessions` (kyp/backend/jobs-and-worker.md, maintenance queue), every hour. Plain storage
 * housekeeping, so the worker does it itself (decision BE-0010):
 *
 * 1. Open sessions past `expiresAt`: the multipart upload is aborted (its parts are not listed as files and
 *    would stay for ever), what arrived is deleted, and the session becomes `EXPIRED`. The API already
 *    treats such a session as expired, so nothing can complete it meanwhile.
 * 2. Folders left in quarantine under `uploads/{sessionId}/`: deleted when nothing will read them again.
 *    That is a session that no longer exists, one that was cancelled or expired, or one completed more
 *    than its lifetime ago whose build is not waiting or being processed. A failed build keeps its upload
 *    until then, so the admin can retry it (kyp/backend/game-pipeline.md section 6). A completed upload of
 *    a developer submission with no build is the submission's file: it is kept until the submission's own
 *    expiry or retention job deletes it (P6-BE-05, P6-BE-16). Once a conversion made a build from it, the
 *    build's rules apply.
 *
 * Both parts work in bounded batches; what is left waits for the next run. Running it twice is harmless.
 */
import { StorageError, storageKeys, type Storage } from '@zappyo/storage';
import { CLEANUP_UPLOAD_SESSIONS } from '@zappyo/validation';

import { defineJob, type JobContext } from '../common/define-job.js';

/** Open sessions expired in one run. */
const EXPIRE_BATCH = 200;
/** Quarantine folders checked in one run; the oldest first, as session ids are ordered by time. */
const FOLDER_BATCH = 10_000;
const SESSION_ID = /^uploads\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//u;

export const cleanupUploadSessionsJob = defineJob(
  CLEANUP_UPLOAD_SESSIONS,
  async (_payload, services) => {
    const time = services.now();
    const expired = await expireOpenSessions(services, time);
    const folders = await quarantineFolders(services.storage, FOLDER_BATCH);
    const removed = await removeUnusedUploads(services, folders, time);
    services.logger.info({ expired, removed, checked: folders.size }, 'upload sessions cleaned up');
  },
);

type CleanupServices = Pick<JobContext, 'database' | 'storage' | 'signal'>;

/** Part 1: ends the open sessions past `expiresAt`. Returns how many became `EXPIRED`. */
export async function expireOpenSessions(
  { database, storage, signal }: CleanupServices,
  time: Date,
): Promise<number> {
  const expiring = await database.uploadSession.findMany({
    where: { status: 'OPEN', expiresAt: { lt: time } },
    select: { id: true, storageKey: true, multipartUploadId: true },
    orderBy: { expiresAt: 'asc' },
    take: EXPIRE_BATCH,
  });
  let expired = 0;
  for (const session of expiring) {
    signal.throwIfAborted();
    if (session.multipartUploadId !== null) {
      await abortIgnoringMissing(storage, session.storageKey, session.multipartUploadId);
    }
    await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(session.id));
    const { count } = await database.uploadSession.updateMany({
      where: { id: session.id, status: 'OPEN' },
      data: { status: 'EXPIRED' },
    });
    expired += count;
  }
  return expired;
}

/** Part 2: deletes the quarantine folders of these sessions that nothing will read again. */
export async function removeUnusedUploads(
  { database, storage, signal }: CleanupServices,
  sessionIds: ReadonlySet<string>,
  time: Date,
): Promise<number> {
  const sessions = await database.uploadSession.findMany({
    where: { id: { in: [...sessionIds] } },
    select: {
      id: true,
      status: true,
      expiresAt: true,
      submissionId: true,
      build: { select: { status: true } },
    },
  });
  const known = new Map(sessions.map((session) => [session.id, session]));
  let removed = 0;
  for (const id of sessionIds) {
    signal.throwIfAborted();
    if (canDeleteUpload(known.get(id) ?? null, time)) {
      await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(id));
      removed += 1;
    }
  }
  return removed;
}

export interface UploadFolderOwner {
  status: 'OPEN' | 'COMPLETED' | 'ABORTED' | 'EXPIRED';
  expiresAt: Date;
  build: { status: string } | null;
  /** The developer submission that owns the upload, if any. */
  submissionId?: string | null;
}

/** Whether nothing will read a session's quarantine folder again. `null`: the session is gone. */
export function canDeleteUpload(session: UploadFolderOwner | null, now: Date): boolean {
  if (session === null || session.status === 'ABORTED' || session.status === 'EXPIRED') {
    return true;
  }
  if (session.status === 'OPEN' || session.expiresAt >= now) {
    return false;
  }
  if (session.build === null && (session.submissionId ?? null) !== null) {
    return false;
  }
  const buildStatus = session.build?.status;
  return buildStatus !== 'QUEUED' && buildStatus !== 'SCANNING' && buildStatus !== 'PROCESSING';
}

/** The session ids that have files in quarantine, at most `limit` of them. */
export async function quarantineFolders(storage: Storage, limit: number): Promise<Set<string>> {
  const ids = new Set<string>();
  for await (const object of storage.listObjects('quarantine', 'uploads/')) {
    const id = SESSION_ID.exec(object.key)?.[1];
    if (id !== undefined) {
      ids.add(id);
      if (ids.size >= limit) {
        break;
      }
    }
  }
  return ids;
}

async function abortIgnoringMissing(storage: Storage, key: string, uploadId: string) {
  try {
    await storage.abortMultipartUpload('quarantine', key, uploadId);
  } catch (error) {
    if (!(error instanceof StorageError && error.code === 'NOT_FOUND')) {
      throw error;
    }
  }
}
