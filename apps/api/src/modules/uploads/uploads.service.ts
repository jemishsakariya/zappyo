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
 * - A folder upload declares its files first (a manifest). Every path follows the ZIP entry rules and the
 *   count and size limits are checked before anything is signed (`checkFolderManifest`). Each file is one
 *   signed `PUT` of exactly its declared size to `uploads/{id}/files/<path>`, so the folder keeps its
 *   structure. Complete checks every file is there with its size; a wrong size is deleted and must be
 *   sent again (`UPLOAD_SIZE_MISMATCH`), and the session stays open. The build is queued as for a ZIP.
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
  type FolderManifestEntry,
  type CompletedUpload,
  type CreateUploadSessionBody,
  type SignedUploadUrl,
  type SignUploadPartsBody,
  type UploadSession,
  type UploadLimits,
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
import { checkFolderManifest } from './uploads.folder-rules.js';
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
  /** The limits an uploader sees before choosing a file; needs `builds.upload` or `media.manage`. */
  limits(actor: AdminSessionContext): Promise<UploadLimits>;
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
/** Folder files are signed with this type; the worker decides the real one when it stores the build. */
const FOLDER_FILE_CONTENT_TYPE = 'application/octet-stream';
/** At most this many paths are listed in an error's details. */
const MAX_LISTED_PATHS = 100;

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

/** The first paths of a list, for an error's details. */
function pathsOf(entries: readonly FolderManifestEntry[]): string[] {
  return entries.slice(0, MAX_LISTED_PATHS).map((entry) => entry.relativePath);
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

  /** The session, if it can still take parts or files. */
  async function loadOpenSession(
    actor: AdminSessionContext,
    uploadSessionId: string,
  ): Promise<UploadSessionRow> {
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
    return session;
  }

  /** The multipart upload id of an open ZIP or media session. */
  function multipartUploadIdOf(session: UploadSessionRow): string {
    if (session.multipartUploadId === null) {
      // The session was created but storage never confirmed the upload: it cannot take parts.
      throw new ConflictError(
        'INVALID_STATE_TRANSITION',
        'This upload could not start. Start it again.',
      );
    }
    return session.multipartUploadId;
  }

  /** What is already stored under a folder upload's prefix: relative path → size. */
  async function storedFolderFiles(session: UploadSessionRow): Promise<Map<string, number>> {
    const prefix = storageKeys.uploadFilesPrefix(session.id);
    return withStorage(async () => {
      const stored = new Map<string, number>();
      for await (const object of storage.listObjects('quarantine', prefix)) {
        stored.set(object.key.slice(prefix.length), object.size);
      }
      return stored;
    });
  }

  /** Manifest paths already stored with their declared size, for resuming. */
  async function arrivedFolderFiles(session: UploadSessionRow): Promise<string[]> {
    const stored = await storedFolderFiles(session);
    return (await repository.findManifest(database, session.id))
      .filter((entry) => stored.get(entry.relativePath) === entry.sizeBytes)
      .map((entry) => entry.relativePath);
  }

  /** Opens a folder upload: the manifest is checked whole before the session exists. */
  async function createFolder(
    actor: AdminSessionContext,
    body: Extract<CreateUploadSessionBody, { kind: 'FOLDER' }>,
  ): Promise<UploadSession> {
    const limits = await readLimits();
    const check = checkFolderManifest(body.manifest, limits);
    if (!check.ok) {
      throw check.problem === 'TOO_LARGE'
        ? new PayloadTooLargeError('UPLOAD_TOO_LARGE', check.message, check.details)
        : new ValidationError('VALIDATION_ERROR', check.message, check.details);
    }
    if ((await repository.findGame(database, body.gameId)) === null) {
      throw new ValidationError('VALIDATION_ERROR', 'The game does not exist.');
    }
    const now = clock.now();
    const session = await runInTransaction(database, async (transaction) =>
      repository.create(
        transaction,
        {
          purpose: body.purpose,
          kind: body.kind,
          gameId: body.gameId,
          fileName: body.fileName,
          declaredSizeBytes: BigInt(check.totalBytes),
          declaredChecksumSha256: null,
          manifest: body.manifest,
          createdByAdminId: actor.adminUserId,
          expiresAt: new Date(now.getTime() + limits.sessionLifetimeHours * HOUR_MS),
        },
        (uploadSessionId) => storageKeys.uploadFilesPrefix(uploadSessionId),
      ),
    );
    return toUploadSession(session, now);
  }

  /** One signed `PUT` per file, for exactly the size the manifest declared. */
  async function signFolderFiles(
    session: UploadSessionRow,
    relativePaths: readonly string[],
  ): Promise<SignedUploadUrl[]> {
    const sizeOf = new Map(
      (await repository.findManifest(database, session.id)).map((entry) => [
        entry.relativePath,
        entry.sizeBytes,
      ]),
    );
    const unknown = relativePaths.filter((path) => !sizeOf.has(path));
    if (unknown.length > 0) {
      throw new ValidationError('VALIDATION_ERROR', 'Some files are not in this upload.', {
        relativePaths: unknown.slice(0, MAX_LISTED_PATHS),
      });
    }
    const expiresAt = new Date(clock.now().getTime() + DEFAULT_SIGNED_URL_SECONDS * 1000);
    return withStorage(async () =>
      Promise.all(
        relativePaths.map(async (relativePath) => ({
          partNumber: null,
          relativePath,
          url: await storage.signPutObject(
            'quarantine',
            storageKeys.uploadFile(session.id, relativePath),
            { contentType: FOLDER_FILE_CONTENT_TYPE, contentLength: sizeOf.get(relativePath) ?? 0 },
          ),
          expiresAt: expiresAt.toISOString(),
        })),
      ),
    );
  }

  /**
   * Finishes a folder upload: every manifest file must be stored with its declared size. Files of the
   * wrong size are deleted so they can be sent again; the session stays open for them.
   */
  async function completeFolder(
    actor: AdminSessionContext,
    session: UploadSessionRow,
    context: RequestContext,
  ): Promise<CompletedUpload> {
    const manifest = await repository.findManifest(database, session.id);
    const stored = await storedFolderFiles(session);
    const missing = manifest.filter((entry) => !stored.has(entry.relativePath));
    if (missing.length > 0) {
      throw new ValidationError(
        'VALIDATION_ERROR',
        'Some files have not arrived. Upload them again.',
        {
          relativePaths: pathsOf(missing),
        },
      );
    }
    const wrongSize = manifest.filter(
      (entry) => stored.get(entry.relativePath) !== entry.sizeBytes,
    );
    if (wrongSize.length > 0) {
      await withStorage(async () => {
        for (const entry of wrongSize) {
          await storage.deleteObject(
            'quarantine',
            storageKeys.uploadFile(session.id, entry.relativePath),
          );
        }
      });
      throw new BusinessRuleError(
        'UPLOAD_SIZE_MISMATCH',
        'Some files are not the size that was declared. Upload them again.',
        { relativePaths: pathsOf(wrongSize) },
      );
    }
    const gameId = await gameOfUpload(session);
    return queueBuild(actor, session, gameId, Number(session.declaredSizeBytes), context);
  }

  /** The upload's game, or the session is discarded: its game was binned meanwhile. */
  async function gameOfUpload(session: UploadSessionRow): Promise<string> {
    const { gameId } = session;
    if (gameId === null || (await repository.findGame(database, gameId)) === null) {
      await discard(session);
      throw new ValidationError('VALIDATION_ERROR', 'The game of this upload no longer exists.');
    }
    return gameId;
  }

  /**
   * Closes the session and creates the `QUEUED` build with the next version (game row locked), then adds
   * `process-build` after commit.
   */
  async function queueBuild(
    actor: AdminSessionContext,
    session: UploadSessionRow,
    gameId: string,
    sizeBytes: number,
    context: RequestContext,
  ): Promise<CompletedUpload> {
    const build = await runInTransaction(database, async (transaction) => {
      await closeAsCompleted(transaction, session.id);
      const game = await repository.lockGame(transaction, gameId);
      if (game === null) {
        throw new ValidationError('VALIDATION_ERROR', 'The game of this upload no longer exists.');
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
            sizeBytes,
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
      // The build is saved as QUEUED; the stuck-build sweep (P2-BE-23) queues it again.
      logger.error({ err: error, buildId: build.id }, 'process-build could not be queued');
    }
    return { uploadSessionId: session.id, buildId: build.id, mediaAssetId: null };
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
    await withStorage(async () =>
      storage.deletePrefix('quarantine', storageKeys.uploadPrefix(session.id)),
    );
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
          key: storageKeys.mediaVariant(
            asset.id,
            asset.createdAt,
            'original',
            MEDIA_ORIGINAL_EXTENSIONS[mimeType],
          ),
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
        return createFolder(actor, body);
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
            manifest: null,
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
      if (session.kind === 'FOLDER') {
        return {
          ...toUploadSession(session, now),
          uploadedParts: [],
          uploadedFiles:
            effectiveStatus(session, now) === 'OPEN' ? await arrivedFolderFiles(session) : [],
        };
      }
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
      if (session.kind === 'FOLDER') {
        if (!('relativePaths' in body)) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'This upload takes file paths, not part numbers.',
          );
        }
        return signFolderFiles(session, body.relativePaths);
      }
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
      const multipartUploadId = multipartUploadIdOf(session);
      const expiresAt = new Date(clock.now().getTime() + DEFAULT_SIGNED_URL_SECONDS * 1000);
      return withStorage(async () =>
        Promise.all(
          body.partNumbers.map(async (partNumber) => ({
            partNumber,
            relativePath: null,
            url: await storage.signUploadPart(
              'quarantine',
              session.storageKey,
              multipartUploadId,
              partNumber,
            ),
            expiresAt: expiresAt.toISOString(),
          })),
        ),
      );
    },

    async complete(actor, uploadSessionId, body, context) {
      const session = await loadOpenSession(actor, uploadSessionId);
      if (session.kind === 'FOLDER') {
        if ('parts' in body) {
          throw new ValidationError(
            'VALIDATION_ERROR',
            'A folder upload is completed with an empty body.',
          );
        }
        return completeFolder(actor, session, context);
      }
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
      const multipartUploadId = multipartUploadIdOf(session);
      const arrived = await withStorage(async () =>
        storage.listUploadedParts('quarantine', session.storageKey, multipartUploadId),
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
      const gameId = session.purpose === 'GAME_BUILD' ? await gameOfUpload(session) : null;

      const stored = await withStorage(async () =>
        storage.completeMultipartUpload(
          'quarantine',
          session.storageKey,
          multipartUploadId,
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
      return queueBuild(actor, session, gameId, stored.size, context);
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

    async limits(actor) {
      const mayUpload = (['GAME_BUILD', 'MEDIA'] as const).some((purpose) => {
        const permission = permissionForPurpose(purpose);
        return permission !== null && actor.permissions.includes(permission);
      });
      if (!mayUpload) {
        throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
      }
      const settings = await readLimits();
      return {
        maxArchiveBytes: settings.maxArchiveBytes,
        maxExtractedBytes: settings.maxExtractedBytes,
        maxFileCount: settings.maxFileCount,
        maxSingleFileBytes: settings.maxSingleFileBytes,
        maxMediaBytes: settings.maxMediaBytes,
      };
    },
  };
}
