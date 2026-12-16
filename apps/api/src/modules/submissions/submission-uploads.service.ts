/**
 * A developer's file uploads (decision 0028 section 5; kyp/backend/game-pipeline.md section 4): the Phase 2
 * upload sessions with a submission as their owner, authorised by the submission's `UPLOAD` token.
 *
 * Rules:
 * - Uploads are taken only while the submission is in an upload status (`SUBMISSION_UPLOAD_STATUSES`),
 *   otherwise `409 INVALID_STATE_TRANSITION`.
 * - Every file goes in parts to the **quarantine** bucket: the game ZIP to `uploads/{id}/archive.zip`, an
 *   image to `uploads/{id}/files/original` with its declared type. Nothing reaches the media bucket.
 * - Sizes come from the `submissions` settings (`maxZipSizeMb`, `maxImageSizeMb`) and are checked before
 *   anything is signed (`413 UPLOAD_TOO_LARGE`). Screenshots, counted with the open screenshot uploads, stop
 *   at `maxScreenshots` (`422 SUBMISSION_FILE_LIMIT`). An external game takes no ZIP.
 * - Complete checks every part and the stored size (a wrong size deletes the file:
 *   `422 UPLOAD_SIZE_MISMATCH`), then creates the `submission_files` row (`PENDING` scan). A new game ZIP
 *   or icon replaces the earlier one, whose stored files are deleted after the commit.
 * - A file can be removed while uploads are taken. Removing or replacing a required file after "files
 *   finished" means finishing again (verify checks the files once more).
 * - The session's lifetime is the `uploads` group's `sessionLifetimeHours`; the upload cleanup job deletes
 *   what an expired open session left, and never touches a completed submission upload.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  DEFAULT_SIGNED_URL_SECONDS,
  StorageError,
  storageKeys,
  type Storage,
} from '@zappyo/storage';
import {
  SUBMISSION_UPLOAD_STATUSES,
  type CompletedSubmissionUpload,
  type CompleteSubmissionUploadBody,
  type CreateSubmissionUploadBody,
  type SignedUploadUrl,
  type SignSubmissionUploadPartsBody,
  type SubmissionFileRole,
  type SubmissionsSettings,
  type SubmissionUploadSession,
  type SubmissionUploadSessionDetail,
  type UploadsSettings,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  ValidationError,
} from '../../common/errors/index.js';
import type { Clock } from '../../common/time/clock.js';
import { effectiveStatus, isCompletePartList, partPlanFor } from '../uploads/index.js';
import {
  closeUploadIfOpen,
  countFiles,
  countOpenUploads,
  createFile,
  createUploadSession,
  deleteFile,
  findFile,
  findFilesOfRole,
  findUploadSession,
  lockSubmission,
  nextSortOrder,
  setMultipartUploadId,
  updateSubmission,
  type SubmissionFileRow,
  type SubmissionRow,
  type SubmissionUploadSessionRow,
} from './submissions.repository.js';
import { megabytes, replacesEarlierFile } from './submissions.rules.js';

export interface SubmissionUploadsService {
  open(
    submission: SubmissionRow,
    body: CreateSubmissionUploadBody,
  ): Promise<SubmissionUploadSession>;
  get(submission: SubmissionRow, uploadSessionId: string): Promise<SubmissionUploadSessionDetail>;
  signParts(
    submission: SubmissionRow,
    uploadSessionId: string,
    body: SignSubmissionUploadPartsBody,
  ): Promise<SignedUploadUrl[]>;
  complete(
    submission: SubmissionRow,
    uploadSessionId: string,
    body: CompleteSubmissionUploadBody,
  ): Promise<CompletedSubmissionUpload>;
  abort(submission: SubmissionRow, uploadSessionId: string): Promise<void>;
  removeFile(submission: SubmissionRow, fileId: string): Promise<void>;
}

export interface SubmissionUploadsServiceDependencies {
  database: DatabaseClient;
  storage: Storage;
  clock: Clock;
  logger: Logger;
  readSettings: () => Promise<SubmissionsSettings>;
  readUploadsSettings: () => Promise<UploadsSettings>;
}

const HOUR_MS = 60 * 60 * 1000;
const ARCHIVE_CONTENT_TYPE = 'application/zip';
const NOT_FOUND_MESSAGE = 'This upload does not exist.';
const CLOSED_MESSAGE = 'This submission no longer takes files.';

/** Runs a storage call; storage being down becomes `503 STORAGE_UNAVAILABLE`. */
async function withStorage<Result>(call: () => Promise<Result>): Promise<Result> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof StorageError && error.code !== 'INVALID_KEY') {
      throw new ServiceUnavailableError(
        'STORAGE_UNAVAILABLE',
        'File storage is not available. Try again in a moment.',
      );
    }
    throw error;
  }
}

function requireUploadStatus(submission: SubmissionRow): void {
  if (!SUBMISSION_UPLOAD_STATUSES.includes(submission.status)) {
    throw new ConflictError('INVALID_STATE_TRANSITION', CLOSED_MESSAGE, {
      status: submission.status,
    });
  }
}

function roleOf(session: SubmissionUploadSessionRow): SubmissionFileRole {
  if (session.submissionFileRole === null) {
    throw new Error('A submission upload has no role.');
  }
  return session.submissionFileRole;
}

export function toSubmissionUploadSession(
  row: SubmissionUploadSessionRow,
  now: Date,
): SubmissionUploadSession {
  const size = Number(row.declaredSizeBytes);
  const plan = partPlanFor(size);
  return {
    id: row.id,
    role: roleOf(row),
    status: effectiveStatus(row, now),
    fileName: row.fileName,
    declaredSizeBytes: size,
    partSizeBytes: plan.partSizeBytes,
    partCount: plan.partCount,
    expiresAt: row.expiresAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createSubmissionUploadsService({
  database,
  storage,
  clock,
  logger,
  readSettings,
  readUploadsSettings,
}: SubmissionUploadsServiceDependencies): SubmissionUploadsService {
  /** The session, if it belongs to this submission. */
  async function loadSession(
    submission: SubmissionRow,
    uploadSessionId: string,
  ): Promise<SubmissionUploadSessionRow> {
    const session = await findUploadSession(database, uploadSessionId);
    if (session?.submissionId !== submission.id) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return session;
  }

  /** The session, if it can still take parts. */
  async function loadOpenSession(
    submission: SubmissionRow,
    uploadSessionId: string,
  ): Promise<SubmissionUploadSessionRow & { multipartUploadId: string }> {
    requireUploadStatus(submission);
    const session = await loadSession(submission, uploadSessionId);
    const status = effectiveStatus(session, clock.now());
    if (status !== 'OPEN') {
      throw new ConflictError(
        'INVALID_STATE_TRANSITION',
        status === 'EXPIRED'
          ? 'This upload has expired. Start it again.'
          : 'This upload is already finished or cancelled.',
        { status },
      );
    }
    const { multipartUploadId } = session;
    if (multipartUploadId === null) {
      throw new ConflictError(
        'INVALID_STATE_TRANSITION',
        'This upload could not start. Start it again.',
      );
    }
    return { ...session, multipartUploadId };
  }

  async function screenshotLimitReached(submission: SubmissionRow, max: number): Promise<boolean> {
    const [files, open] = await Promise.all([
      countFiles(database, submission.id, 'SCREENSHOT'),
      countOpenUploads(database, submission.id, 'SCREENSHOT', clock.now()),
    ]);
    return files + open >= max;
  }

  /** Deletes what arrived and ends the session. */
  async function discard(session: SubmissionUploadSessionRow): Promise<void> {
    if (session.multipartUploadId !== null) {
      await withStorage(async () => {
        try {
          await storage.abortMultipartUpload(
            'quarantine',
            session.storageKey,
            session.multipartUploadId ?? '',
          );
        } catch (error) {
          if (!(error instanceof StorageError && error.code === 'NOT_FOUND')) {
            throw error;
          }
        }
      });
    }
    await withStorage(async () =>
      storage.deletePrefix('quarantine', storageKeys.uploadPrefix(session.id)),
    );
    await closeUploadIfOpen(database, session.id, 'ABORTED', clock.now());
  }

  /** Deletes a removed file's upload, preview build and image preview. Failures are only logged. */
  async function deleteStoredFile(file: SubmissionFileRow): Promise<void> {
    try {
      if (file.uploadSessionId !== null) {
        await storage.deletePrefix('quarantine', storageKeys.uploadPrefix(file.uploadSessionId));
      }
      if (file.previewBuildId !== null) {
        await storage.deletePrefix(
          'games',
          storageKeys.submissionBuildPrefix(file.submissionId, file.previewBuildId),
        );
      }
      await storage.deleteObject(
        'quarantine',
        storageKeys.submissionImagePreview(file.submissionId, file.id),
      );
    } catch (error) {
      // Retention deletes the whole submission's files later.
      logger.error({ err: error, fileId: file.id }, 'a replaced submission file was not deleted');
    }
  }

  return {
    async open(submission, body) {
      requireUploadStatus(submission);
      const settings = await readSettings();
      const isArchive = body.role === 'GAME_ZIP';
      if (isArchive && submission.gameType === 'EXTERNAL_IFRAME') {
        throw new BusinessRuleError(
          'SUBMISSION_FILE_LIMIT',
          'A game that runs from its own address has no ZIP to upload.',
          { role: body.role },
        );
      }
      const maxBytes = megabytes(isArchive ? settings.maxZipSizeMb : settings.maxImageSizeMb);
      if (body.sizeBytes > maxBytes) {
        throw new PayloadTooLargeError(
          'UPLOAD_TOO_LARGE',
          'This file is larger than the upload limit.',
          { maxBytes },
        );
      }
      if (
        body.role === 'SCREENSHOT' &&
        (await screenshotLimitReached(submission, settings.maxScreenshots))
      ) {
        throw new BusinessRuleError(
          'SUBMISSION_FILE_LIMIT',
          `You can upload at most ${String(settings.maxScreenshots)} screenshots.`,
          { role: body.role, max: settings.maxScreenshots },
        );
      }
      const { sessionLifetimeHours } = await readUploadsSettings();
      const now = clock.now();
      const session = await runInTransaction(database, async (transaction) =>
        createUploadSession(
          transaction,
          {
            submissionId: submission.id,
            role: body.role,
            kind: isArchive ? 'ZIP' : 'SINGLE_FILE',
            fileName: body.fileName,
            declaredSizeBytes: BigInt(body.sizeBytes),
            declaredChecksumSha256: isArchive ? (body.checksumSha256 ?? null) : null,
            expiresAt: new Date(now.getTime() + sessionLifetimeHours * HOUR_MS),
          },
          (uploadSessionId) =>
            isArchive
              ? storageKeys.uploadArchive(uploadSessionId)
              : storageKeys.uploadFile(uploadSessionId, 'original'),
        ),
      );
      let multipartUploadId: string;
      try {
        multipartUploadId = await withStorage(async () =>
          storage.startMultipartUpload('quarantine', session.storageKey, {
            contentType: isArchive ? ARCHIVE_CONTENT_TYPE : body.mimeType,
          }),
        );
      } catch (error) {
        await closeUploadIfOpen(database, session.id, 'ABORTED', clock.now());
        throw error;
      }
      await setMultipartUploadId(database, session.id, multipartUploadId);
      return toSubmissionUploadSession(session, now);
    },

    async get(submission, uploadSessionId) {
      const session = await loadSession(submission, uploadSessionId);
      const now = clock.now();
      const isOpen = effectiveStatus(session, now) === 'OPEN' && session.multipartUploadId !== null;
      const parts = isOpen
        ? await withStorage(async () =>
            storage.listUploadedParts(
              'quarantine',
              session.storageKey,
              session.multipartUploadId ?? '',
            ),
          )
        : [];
      return {
        ...toSubmissionUploadSession(session, now),
        uploadedParts: parts.map((part) => ({
          partNumber: part.partNumber,
          sizeBytes: part.size,
          etag: part.etag,
        })),
      };
    },

    async signParts(submission, uploadSessionId, body) {
      const session = await loadOpenSession(submission, uploadSessionId);
      const { partCount } = partPlanFor(Number(session.declaredSizeBytes));
      if (body.partNumbers.some((partNumber) => partNumber > partCount)) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          `This upload has ${String(partCount)} parts.`,
        );
      }
      const expiresAt = new Date(clock.now().getTime() + DEFAULT_SIGNED_URL_SECONDS * 1000);
      return withStorage(async () =>
        Promise.all(
          body.partNumbers.map(async (partNumber) => ({
            partNumber,
            relativePath: null,
            url: await storage.signUploadPart(
              'quarantine',
              session.storageKey,
              session.multipartUploadId,
              partNumber,
            ),
            expiresAt: expiresAt.toISOString(),
          })),
        ),
      );
    },

    async complete(submission, uploadSessionId, body) {
      const session = await loadOpenSession(submission, uploadSessionId);
      const role = roleOf(session);
      const { partCount } = partPlanFor(Number(session.declaredSizeBytes));
      if (
        !isCompletePartList(
          body.parts.map((part) => part.partNumber),
          partCount,
        )
      ) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          `List every part from 1 to ${String(partCount)} once.`,
        );
      }
      const arrived = await withStorage(async () =>
        storage.listUploadedParts('quarantine', session.storageKey, session.multipartUploadId),
      );
      const etagOf = new Map(arrived.map((part) => [part.partNumber, part.etag]));
      const missing = body.parts.filter((part) => etagOf.get(part.partNumber) !== part.etag);
      if (missing.length > 0) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'Some parts have not arrived. Upload them again.',
          { partNumbers: missing.map((part) => part.partNumber) },
        );
      }
      const stored = await withStorage(async () =>
        storage.completeMultipartUpload(
          'quarantine',
          session.storageKey,
          session.multipartUploadId,
          body.parts,
        ),
      );
      if (BigInt(stored.size) !== session.declaredSizeBytes) {
        await withStorage(async () => storage.deleteObject('quarantine', session.storageKey));
        await closeUploadIfOpen(database, session.id, 'ABORTED', clock.now());
        throw new BusinessRuleError(
          'UPLOAD_SIZE_MISMATCH',
          'The uploaded file is not the size that was declared. Upload it again.',
          { declaredSizeBytes: Number(session.declaredSizeBytes), storedSizeBytes: stored.size },
        );
      }
      const mimeType =
        role === 'GAME_ZIP'
          ? null
          : ((await withStorage(async () => storage.headObject('quarantine', session.storageKey)))
              ?.contentType ?? null);
      const { maxScreenshots } = await readSettings();

      const outcome = await runInTransaction(database, async (transaction) => {
        // One change at a time per submission, so two uploads cannot pass the screenshot limit together.
        const locked = await lockSubmission(transaction, submission.id);
        if (locked === null || !SUBMISSION_UPLOAD_STATUSES.includes(locked.status)) {
          throw new ConflictError('INVALID_STATE_TRANSITION', CLOSED_MESSAGE);
        }
        const now = clock.now();
        if (!(await closeUploadIfOpen(transaction, session.id, 'COMPLETED', now))) {
          throw new ConflictError(
            'INVALID_STATE_TRANSITION',
            'This upload is already finished or cancelled.',
          );
        }
        const replaced: SubmissionFileRow[] = [];
        if (replacesEarlierFile(role)) {
          const earlier = await findFilesOfRole(transaction, submission.id, role);
          for (const file of earlier) {
            await deleteFile(transaction, file.id);
            replaced.push(file);
          }
        } else if ((await countFiles(transaction, submission.id, role)) >= maxScreenshots) {
          return { fileId: null, replaced };
        }
        const { id } = await createFile(transaction, {
          submissionId: submission.id,
          role,
          uploadSessionId: session.id,
          storageKey: session.storageKey,
          fileName: session.fileName,
          sizeBytes: BigInt(stored.size),
          checksumSha256: session.declaredChecksumSha256,
          sortOrder: await nextSortOrder(transaction, submission.id, role),
          mimeType,
        });
        return { fileId: id, replaced };
      });
      if (outcome.fileId === null) {
        await withStorage(async () =>
          storage.deletePrefix('quarantine', storageKeys.uploadPrefix(session.id)),
        );
        throw new BusinessRuleError(
          'SUBMISSION_FILE_LIMIT',
          `You can upload at most ${String(maxScreenshots)} screenshots.`,
          { role, max: maxScreenshots },
        );
      }
      for (const file of outcome.replaced) {
        await deleteStoredFile(file);
      }
      return { uploadSessionId: session.id, fileId: outcome.fileId, role };
    },

    async abort(submission, uploadSessionId) {
      const session = await loadSession(submission, uploadSessionId);
      if (session.status !== 'OPEN') {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          'This upload is already finished or cancelled.',
          { status: session.status },
        );
      }
      await discard(session);
    },

    async removeFile(submission, fileId) {
      requireUploadStatus(submission);
      const file = await findFile(database, fileId);
      if (file?.submissionId !== submission.id) {
        throw new NotFoundError('NOT_FOUND', 'This file does not exist.');
      }
      await runInTransaction(database, async (transaction) => {
        const locked = await lockSubmission(transaction, submission.id);
        if (locked === null || !SUBMISSION_UPLOAD_STATUSES.includes(locked.status)) {
          throw new ConflictError('INVALID_STATE_TRANSITION', CLOSED_MESSAGE);
        }
        await deleteFile(transaction, file.id);
        // A removed required file must be uploaded and finished again.
        if (locked.status !== 'CHANGES_REQUESTED' && file.role !== 'SCREENSHOT') {
          await updateSubmission(
            transaction,
            submission.id,
            { filesFinishedAt: null },
            clock.now(),
          );
        }
      });
      await deleteStoredFile(file);
    },
  };
}
