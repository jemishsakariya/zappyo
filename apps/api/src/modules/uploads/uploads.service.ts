/**
 * Upload sessions (kyp/backend/game-pipeline.md section 4). The browser sends a file in parts straight to
 * the quarantine bucket with signed URLs; the API opens the session, signs, checks and closes it.
 *
 * Rules:
 * - The permission depends on the purpose: `builds.upload` for a game build, `media.manage` for media.
 * - A session belongs to the admin who opened it. Nobody else can see, sign, complete or cancel it.
 * - Declared sizes are checked against the `uploads` settings before anything is signed.
 * - An open session past `expiresAt` takes no more parts; the cleanup job deletes what arrived.
 * - Complete checks every part arrived, then the stored size against the declared one. A wrong size
 *   deletes the file and ends the session (`UPLOAD_SIZE_MISMATCH`). The checksum, when one was declared,
 *   is checked by the worker (S3 gives no whole-file SHA-256 for a multipart upload).
 * - A finished game upload becomes a `QUEUED` build with the next version number (taken with the game
 *   row locked) and a `process-build` job, added after the transaction commits. If the queue cannot be
 *   reached the upload still succeeds: the build stays `QUEUED` and the stuck-build sweep queues it.
 * - A media upload is one image, checked against `maxMediaBytes`; its declared type becomes the stored
 *   file's content type. Videos are refused until video processing is designed. On complete the file is
 *   copied to the media bucket as `original.<ext>` (never served), a `PROCESSING` media asset is created
 *   and `process-image` is added after commit; the worker checks the real content.
 * - Folder uploads (P2-BE-06) are refused until that step exists.
 */
import { runInTransaction, type DatabaseClient, type Transaction } from '@zappyo/database';
import {
  DEFAULT_SIGNED_URL_SECONDS,
  StorageError,
  storageKeys,
  type Storage,
} from '@zappyo/storage';
import {
  isMediaUploadMimeType,
  MEDIA_ORIGINAL_EXTENSIONS,
  PROCESS_BUILD,
  PROCESS_IMAGE,
  type CompleteUploadSessionBody,
  type CompletedUpload,
  type CreateUploadSessionBody,
  type SignedUploadUrl,
  type SignUploadPartsBody,
  type UploadSession,
  type UploadSessionDetail,
  type UploadsSettings,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  BusinessRuleError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  ValidationError,
} from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { toUploadSession } from './uploads.mapper.js';
import type { UploadSessionRow, UploadsRepository } from './uploads.repository.js';
import {
  effectiveStatus,
  isCompletePartList,
  partPlanFor,
  permissionForPurpose,
} from './uploads.rules.js';

export interface UploadsService {
  create(actor: AdminSessionContext, body: CreateUploadSessionBody): Promise<UploadSession>;
  get(actor: AdminSessionContext, uploadSessionId: string): Promise<UploadSessionDetail>;
  signParts(
    actor: AdminSessionContext,
    uploadSessionId: string,
    body: SignUploadPartsBody,
  ): Promise<SignedUploadUrl[]>;
  complete(
    actor: AdminSessionContext,
    uploadSessionId: string,
    body: CompleteUploadSessionBody,
    context: RequestContext,
  ): Promise<CompletedUpload>;
  abort(actor: AdminSessionContext, uploadSessionId: string): Promise<void>;
}

export interface UploadsServiceDependencies {
  database: DatabaseClient;
  repository: UploadsRepository;
  storage: Storage;
  jobs: JobProducer;
  audit: AuditLog;
  clock: Clock;
  /** The current `uploads` settings group. */
  readLimits: () => Promise<UploadsSettings>;
  logger: Logger;
}

const HOUR_MS = 60 * 60 * 1000;
const ARCHIVE_CONTENT_TYPE = 'application/zip';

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

function requirePermission(
  actor: AdminSessionContext,
  session: { purpose: UploadSessionRow['purpose'] },
): void {
  const permission = permissionForPurpose(session.purpose);
  if (permission === null || !actor.permissions.includes(permission)) {
    throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
  }
}

export function createUploadsService({
  database,
  repository,
  storage,
  jobs,
  audit,
  clock,
  readLimits,
  logger,
}: UploadsServiceDependencies): UploadsService {
  /** The session, if it exists and belongs to the actor. */
  async function loadOwnSession(
    actor: AdminSessionContext,
    uploadSessionId: string,
  ): Promise<UploadSessionRow> {
    const session = await repository.findById(database, uploadSessionId);
    if (session === null) {
      throw new NotFoundError('NOT_FOUND', 'This upload does not exist.');
    }
    requirePermission(actor, session);
    if (session.createdByAdminId !== actor.adminUserId) {
      throw new ForbiddenError('FORBIDDEN', 'This upload belongs to another admin.');
    }
    return session;
  }

  /** The session, if it can still take parts. */
  async function loadOpenSession(
    actor: AdminSessionContext,
    uploadSessionId: string,
  ): Promise<UploadSessionRow & { multipartUploadId: string }> {
    const session = await loadOwnSession(actor, uploadSessionId);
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
      // The session was created but storage never confirmed the upload: it cannot take parts.
      throw new ConflictError(
        'INVALID_STATE_TRANSITION',
        'This upload could not start. Start it again.',
      );
    }
    return { ...session, multipartUploadId };
  }

  /** Deletes what arrived and ends the session. */
  async function discard(session: UploadSessionRow): Promise<void> {
    if (session.multipartUploadId !== null) {
      await withStorage(async () => {
        try {
          await storage.abortMultipartUpload(
            'quarantine',
            session.storageKey,
            session.multipartUploadId ?? '',
          );
        } catch (error) {
          // Already completed or already aborted: nothing left to abort.
          if (!(error instanceof StorageError && error.code === 'NOT_FOUND')) {
            throw error;
          }
        }
      });
    }
    await withStorage(async () => storage.deletePrefix('quarantine', `uploads/${session.id}/`));
    await repository.closeIfOpen(database, session.id, 'ABORTED', clock.now());
  }

  async function closeAsCompleted(
    transaction: Transaction,
    uploadSessionId: string,
  ): Promise<void> {
    if (!(await repository.closeIfOpen(transaction, uploadSessionId, 'COMPLETED', clock.now()))) {
      throw new ConflictError(
        'INVALID_STATE_TRANSITION',
        'This upload is already finished or cancelled.',
      );
    }
  }

  /**
   * A finished media upload: a `PROCESSING` asset whose original is copied to the media bucket, then
   * `process-image`. The quarantine copy is deleted once the media copy exists.
   */
  async function completeMedia(
    actor: AdminSessionContext,
    session: UploadSessionRow,
    sizeBytes: number,
    context: RequestContext,
  ): Promise<CompletedUpload> {
    const stored = await withStorage(async () =>
      storage.headObject('quarantine', session.storageKey),
    );
    // The content type was fixed when the upload started; the browser cannot change it.
    const mimeType = stored?.contentType ?? '';
    if (!isMediaUploadMimeType(mimeType) || mimeType.startsWith('video/')) {
      await withStorage(async () => storage.deleteObject('quarantine', session.storageKey));
      await repository.closeIfOpen(database, session.id, 'ABORTED', clock.now());
      throw new BusinessRuleError('BUSINESS_RULE_FAILED', 'This file type cannot be uploaded.');
    }
    const asset = await runInTransaction(database, async (transaction) => {
      await closeAsCompleted(transaction, session.id);
      const created = await repository.createMediaAsset(
        transaction,
        {
          kind: mimeType === 'image/gif' ? 'GIF' : 'IMAGE',
          originalFileName: session.fileName,
          mimeType,
          sizeBytes: BigInt(sizeBytes),
          checksumSha256: session.declaredChecksumSha256 ?? '',
          uploadedByAdminId: actor.adminUserId,
        },
        (mediaAssetId, createdAt) => storageKeys.mediaPrefix(mediaAssetId, createdAt),
      );
      await audit.record(
        {
          adminUserId: actor.adminUserId,
          action: 'media.uploaded',
          entityType: 'media_asset',
          entityId: created.id,
          summary: `Uploaded ${session.fileName}`,
          details: { uploadSessionId: session.id, mimeType, sizeBytes },
          context,
        },
        transaction,
      );
      return created;
    });
    // The asset is saved: from here a storage failure leaves it PROCESSING, and the worker marks an
    // asset without its original FAILED.
    try {
      await storage.copyObject(
        { bucket: 'quarantine', key: session.storageKey },
        {
          bucket: 'media',
          key: `${asset.storagePrefix}original.${MEDIA_ORIGINAL_EXTENSIONS[mimeType]}`,
        },
      );
      await storage.deleteObject('quarantine', session.storageKey);
    } catch (error) {
      logger.error({ err: error, mediaAssetId: asset.id }, 'the media original could not be moved');
    }
    try {
      await jobs.enqueue(
        PROCESS_IMAGE,
        { mediaAssetId: asset.id },
        { requestId: context.requestId },
      );
    } catch (error) {
      logger.error({ err: error, mediaAssetId: asset.id }, 'process-image could not be queued');
    }
    return { uploadSessionId: session.id, buildId: null, mediaAssetId: asset.id };
  }

  return {
    async create(actor, body) {
      requirePermission(actor, body);
      if (body.kind === 'FOLDER') {
        throw new BusinessRuleError(
          'BUSINESS_RULE_FAILED',
          'Folder uploads are not available yet. Upload a ZIP file.',
        );
      }
      const isMedia = body.kind === 'SINGLE_FILE';
      if (isMedia && body.mimeType.startsWith('video/')) {
        throw new BusinessRuleError(
          'BUSINESS_RULE_FAILED',
          'Video uploads are not available yet. Upload an image.',
        );
      }
      const limits = await readLimits();
      const maxBytes = isMedia ? limits.maxMediaBytes : limits.maxArchiveBytes;
      if (body.sizeBytes > maxBytes) {
        throw new PayloadTooLargeError(
          'UPLOAD_TOO_LARGE',
          'This file is larger than the upload limit.',
          { maxBytes },
        );
      }
      if (!isMedia && (await repository.findGame(database, body.gameId)) === null) {
        throw new ValidationError('VALIDATION_ERROR', 'The game does not exist.');
      }
      const now = clock.now();
      const session = await runInTransaction(database, async (transaction) =>
        repository.create(
          transaction,
          {
            purpose: body.purpose,
            kind: body.kind,
            gameId: isMedia ? null : body.gameId,
            fileName: body.fileName,
            declaredSizeBytes: BigInt(body.sizeBytes),
            declaredChecksumSha256: body.checksumSha256 ?? null,
            createdByAdminId: actor.adminUserId,
            expiresAt: new Date(now.getTime() + limits.sessionLifetimeHours * HOUR_MS),
          },
          (uploadSessionId) =>
            isMedia
              ? storageKeys.uploadFile(uploadSessionId, 'original')
              : storageKeys.uploadArchive(uploadSessionId),
        ),
      );
      let multipartUploadId: string;
      try {
        multipartUploadId = await withStorage(async () =>
          storage.startMultipartUpload('quarantine', session.storageKey, {
            contentType: isMedia ? body.mimeType : ARCHIVE_CONTENT_TYPE,
          }),
        );
      } catch (error) {
        await repository.closeIfOpen(database, session.id, 'ABORTED', clock.now());
        throw error;
      }
      await repository.setMultipartUploadId(database, session.id, multipartUploadId);
      return toUploadSession(session, now);
    },

    async get(actor, uploadSessionId) {
      const session = await loadOwnSession(actor, uploadSessionId);
      const now = clock.now();
      const isOpen = effectiveStatus(session, now) === 'OPEN' && session.multipartUploadId !== null;
      const uploadedParts = isOpen
        ? await withStorage(async () =>
            storage.listUploadedParts(
              'quarantine',
              session.storageKey,
              session.multipartUploadId ?? '',
            ),
          )
        : [];
      return {
        ...toUploadSession(session, now),
        uploadedParts: uploadedParts.map((part) => ({
          partNumber: part.partNumber,
          sizeBytes: part.size,
          etag: part.etag,
        })),
        uploadedFiles: [],
      };
    },

    async signParts(actor, uploadSessionId, body) {
      const session = await loadOpenSession(actor, uploadSessionId);
      if (!('partNumbers' in body)) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'This upload takes part numbers, not file paths.',
        );
      }
      const { partCount } = partPlanFor(Number(session.declaredSizeBytes));
      if (body.partNumbers.some((partNumber) => partNumber > partCount)) {
        throw new ValidationError('VALIDATION_ERROR', `This upload has ${partCount} parts.`);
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

    async complete(actor, uploadSessionId, body, context) {
      const session = await loadOpenSession(actor, uploadSessionId);
      if (!('parts' in body)) {
        throw new ValidationError('VALIDATION_ERROR', 'List the uploaded parts with their ETags.');
      }
      const { partCount } = partPlanFor(Number(session.declaredSizeBytes));
      if (
        !isCompletePartList(
          body.parts.map((part) => part.partNumber),
          partCount,
        )
      ) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          `List every part from 1 to ${partCount} once.`,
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
          {
            partNumbers: missing.map((part) => part.partNumber),
          },
        );
      }
      const gameId = session.gameId;
      if (
        session.purpose === 'GAME_BUILD' &&
        (gameId === null || (await repository.findGame(database, gameId)) === null)
      ) {
        await discard(session);
        throw new ValidationError('VALIDATION_ERROR', 'The game of this upload no longer exists.');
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
        await repository.closeIfOpen(database, session.id, 'ABORTED', clock.now());
        throw new BusinessRuleError(
          'UPLOAD_SIZE_MISMATCH',
          'The uploaded file is not the size that was declared. Upload it again.',
          { declaredSizeBytes: Number(session.declaredSizeBytes), storedSizeBytes: stored.size },
        );
      }

      if (session.purpose === 'MEDIA') {
        return completeMedia(actor, session, stored.size, context);
      }
      if (gameId === null) {
        throw new ValidationError('VALIDATION_ERROR', 'The game of this upload no longer exists.');
      }

      const build = await runInTransaction(database, async (transaction) => {
        await closeAsCompleted(transaction, session.id);
        const game = await repository.lockGame(transaction, gameId);
        if (game === null) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'The game of this upload no longer exists.',
          );
        }
        const created = await repository.createQueuedBuild(
          transaction,
          {
            gameId: game.id,
            versionNumber: await repository.nextVersionNumber(transaction, game.id),
            uploadSessionId: session.id,
            checksumSha256: session.declaredChecksumSha256,
            uploadedByAdminId: actor.adminUserId,
          },
          (buildId) => storageKeys.buildPrefix(game.gameKey, buildId),
        );
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'game_builds.uploaded',
            entityType: 'game_build',
            entityId: created.id,
            summary: `Uploaded version ${created.versionNumber}`,
            details: {
              gameId: game.id,
              uploadSessionId: session.id,
              fileName: session.fileName,
              sizeBytes: stored.size,
            },
            context,
          },
          transaction,
        );
        return created;
      });
      try {
        await jobs.enqueue(PROCESS_BUILD, { buildId: build.id }, { requestId: context.requestId });
      } catch (error) {
        // The build is saved as QUEUED; the stuck-build sweep (P2-BE-17) queues it again.
        logger.error({ err: error, buildId: build.id }, 'process-build could not be queued');
      }
      return { uploadSessionId: session.id, buildId: build.id, mediaAssetId: null };
    },

    async abort(actor, uploadSessionId) {
      const session = await loadOwnSession(actor, uploadSessionId);
      if (session.status !== 'OPEN') {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          'This upload is already finished or cancelled.',
          { status: session.status },
        );
      }
      await discard(session);
    },
  };
}
