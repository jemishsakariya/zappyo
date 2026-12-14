/**
 * Database queries for upload sessions, and the build row a finished game upload creates. Methods that
 * change data take the caller's transaction.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import {
  FolderManifestEntrySchema,
  type FolderManifestEntry,
  type MediaKind,
  type UploadKind,
  type UploadPurpose,
} from '@zappyo/validation';
import { z } from 'zod';

export type Database = DatabaseClient | Transaction;

export interface UploadSessionRow {
  id: string;
  purpose: UploadPurpose;
  kind: UploadKind;
  status: 'OPEN' | 'COMPLETED' | 'ABORTED' | 'EXPIRED';
  gameId: string | null;
  storageKey: string;
  multipartUploadId: string | null;
  fileName: string;
  declaredSizeBytes: bigint;
  declaredChecksumSha256: string | null;
  createdByAdminId: string | null;
  expiresAt: Date;
  completedAt: Date | null;
  createdAt: Date;
}

export interface NewUploadSession {
  purpose: UploadPurpose;
  kind: UploadKind;
  gameId: string | null;
  fileName: string;
  declaredSizeBytes: bigint;
  declaredChecksumSha256: string | null;
  /** Folder uploads: the checked list of files. */
  manifest: FolderManifestEntry[] | null;
  createdByAdminId: string;
  expiresAt: Date;
}

export interface GameForUpload {
  id: string;
  gameKey: string;
}

export interface UploadsRepository {
  findById(database: Database, uploadSessionId: string): Promise<UploadSessionRow | null>;
  /** Creates the session; `storageKeyOf` turns its new id into its storage key. */
  create(
    transaction: Transaction,
    session: NewUploadSession,
    storageKeyOf: (uploadSessionId: string) => string,
  ): Promise<UploadSessionRow>;
  /** A folder upload's manifest; empty for other kinds. */
  findManifest(database: Database, uploadSessionId: string): Promise<FolderManifestEntry[]>;
  setMultipartUploadId(
    database: Database,
    uploadSessionId: string,
    multipartUploadId: string,
  ): Promise<void>;
  /** Moves an `OPEN` session to `status`; `false` when it was no longer open. */
  closeIfOpen(
    database: Database,
    uploadSessionId: string,
    status: 'COMPLETED' | 'ABORTED',
    now: Date,
  ): Promise<boolean>;
  /** A game that is not in the bin. With `lock`, the row stays locked until the transaction ends. */
  findGame(database: Database, gameId: string): Promise<GameForUpload | null>;
  lockGame(transaction: Transaction, gameId: string): Promise<GameForUpload | null>;
  /** The next build version of a game. Call with the game row locked. */
  nextVersionNumber(transaction: Transaction, gameId: string): Promise<number>;
  /** Creates a `QUEUED` build; `storagePrefixOf` turns its new id into its storage prefix. */
  createQueuedBuild(
    transaction: Transaction,
    build: {
      gameId: string;
      versionNumber: number;
      uploadSessionId: string;
      checksumSha256: string | null;
      uploadedByAdminId: string;
    },
    storagePrefixOf: (buildId: string) => string,
  ): Promise<{ id: string; versionNumber: number }>;
  /** Creates a `PROCESSING` media asset; `storagePrefixOf` turns its id and creation time into its prefix. */
  createMediaAsset(
    transaction: Transaction,
    asset: {
      kind: MediaKind;
      originalFileName: string;
      mimeType: string;
      sizeBytes: bigint;
      checksumSha256: string;
      uploadedByAdminId: string;
    },
    storagePrefixOf: (mediaAssetId: string, createdAt: Date) => string,
  ): Promise<{ id: string; createdAt: Date; storagePrefix: string }>;
}

const SESSION_SELECT = {
  id: true,
  purpose: true,
  kind: true,
  status: true,
  gameId: true,
  storageKey: true,
  multipartUploadId: true,
  fileName: true,
  declaredSizeBytes: true,
  declaredChecksumSha256: true,
  createdByAdminId: true,
  expiresAt: true,
  completedAt: true,
  createdAt: true,
} as const;

const StoredManifestSchema = z.array(FolderManifestEntrySchema);

export function createUploadsRepository(): UploadsRepository {
  return {
    async findById(database, uploadSessionId) {
      return database.uploadSession.findUnique({
        where: { id: uploadSessionId },
        select: SESSION_SELECT,
      });
    },

    async create(transaction, { manifest, ...fields }, storageKeyOf) {
      // The key holds the session id, which the database row gives: create, then set the key.
      const created = await transaction.uploadSession.create({
        // A missing manifest stays SQL NULL.
        data: {
          ...fields,
          ...(manifest === null ? {} : { manifest }),
          storageKey: '',
        },
        select: { id: true },
      });
      return transaction.uploadSession.update({
        where: { id: created.id },
        data: { storageKey: storageKeyOf(created.id) },
        select: SESSION_SELECT,
      });
    },

    async findManifest(database, uploadSessionId) {
      const row = await database.uploadSession.findUnique({
        where: { id: uploadSessionId },
        select: { manifest: true },
      });
      const manifest = row?.manifest ?? null;
      return manifest === null ? [] : StoredManifestSchema.parse(manifest);
    },

    async setMultipartUploadId(database, uploadSessionId, multipartUploadId) {
      await database.uploadSession.update({
        where: { id: uploadSessionId },
        data: { multipartUploadId },
      });
    },

    async closeIfOpen(database, uploadSessionId, status, now) {
      const { count } = await database.uploadSession.updateMany({
        where: { id: uploadSessionId, status: 'OPEN' },
        data: { status, ...(status === 'COMPLETED' ? { completedAt: now } : {}) },
      });
      return count === 1;
    },

    async findGame(database, gameId) {
      return database.game.findFirst({
        where: { id: gameId, deletedAt: null },
        select: { id: true, gameKey: true },
      });
    },

    async lockGame(transaction, gameId) {
      const rows = await transaction.$queryRaw<Array<{ id: string; game_key: string }>>`
        SELECT id, game_key FROM games WHERE id = ${gameId}::uuid AND deleted_at IS NULL FOR UPDATE`;
      const [row] = rows;
      return row === undefined ? null : { id: row.id, gameKey: row.game_key };
    },

    async nextVersionNumber(transaction, gameId) {
      const { _max } = await transaction.gameBuild.aggregate({
        where: { gameId },
        _max: { versionNumber: true },
      });
      return (_max.versionNumber ?? 0) + 1;
    },

    async createQueuedBuild(transaction, build, storagePrefixOf) {
      // The prefix holds the build id, which the database row gives: create, then set the prefix.
      const created = await transaction.gameBuild.create({
        data: { ...build, status: 'QUEUED', storagePrefix: '' },
        select: { id: true, versionNumber: true },
      });
      await transaction.gameBuild.update({
        where: { id: created.id },
        data: { storagePrefix: storagePrefixOf(created.id) },
      });
      return created;
    },

    async createMediaAsset(transaction, asset, storagePrefixOf) {
      // The prefix holds the asset id and month, which the database row gives: create, then set it.
      const created = await transaction.mediaAsset.create({
        data: { ...asset, status: 'PROCESSING', storagePrefix: '' },
        select: { id: true, createdAt: true },
      });
      return transaction.mediaAsset.update({
        where: { id: created.id },
        data: { storagePrefix: storagePrefixOf(created.id, created.createdAt) },
        select: { id: true, createdAt: true, storagePrefix: true },
      });
    },
  };
}
