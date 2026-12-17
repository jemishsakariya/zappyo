/**
 * Database queries for game builds. Methods that change data take the caller's transaction and change a
 * build only while it is still in the state the service checked, so a change racing the worker is refused
 * instead of overwriting it.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { BuildStatus, GameType } from '@zappyo/validation';

import type { PageWindow } from '../../common/http/paginate.js';

export type Database = DatabaseClient | Transaction;

const BUILD_SELECT = {
  id: true,
  gameId: true,
  versionNumber: true,
  status: true,
  processingStage: true,
  progressPercent: true,
  entryPoint: true,
  detectedGameType: true,
  gameTypeOverride: true,
  detectionDetails: true,
  fileCount: true,
  totalSizeBytes: true,
  scanResult: true,
  errorCode: true,
  errorMessage: true,
  processingLog: true,
  isCancelRequested: true,
  versionNote: true,
  processedAt: true,
  activatedAt: true,
  filesDeletedAt: true,
  createdAt: true,
  updatedAt: true,
  uploadSessionId: true,
  uploadedByAdmin: { select: { id: true, displayName: true } },
  activeFor: { select: { id: true } },
} as const;

async function findBuild(database: Database, gameId: string, buildId: string) {
  return database.gameBuild.findFirst({
    where: { id: buildId, gameId },
    select: BUILD_SELECT,
  });
}

export type BuildRow = NonNullable<Awaited<ReturnType<typeof findBuild>>>;

/** A game row read under its lock (`lockGame`). */
export interface LockedGame {
  gameKey: string;
  activeBuildId: string | null;
  updatedAt: Date;
}

export interface BuildChange {
  entryPoint?: string | null | undefined;
  gameTypeOverride?: GameType | null | undefined;
  versionNote?: string | undefined;
}

export interface GameBuildsRepository {
  /** A game that is not in the bin. */
  gameExists(database: Database, gameId: string): Promise<boolean>;
  /** The key of a game that is not in the bin; `null` otherwise. */
  findGameKey(database: Database, gameId: string): Promise<string | null>;
  /** The game's builds, newest version first. */
  list(gameId: string, window: PageWindow): Promise<{ items: BuildRow[]; total: number }>;
  findById(database: Database, gameId: string, buildId: string): Promise<BuildRow | null>;
  /** Changes the build if it still has the `updatedAt` the caller read. */
  update(
    transaction: Transaction,
    buildId: string,
    change: BuildChange,
    readUpdatedAt: Date,
  ): Promise<boolean>;
  /** Sets a `FAILED` build back to `QUEUED`, as an upload leaves a new one. False if it is not `FAILED`. */
  requeue(transaction: Transaction, buildId: string): Promise<boolean>;
  /** Ends a `QUEUED` build `FAILED` / `CANCELLED`. False if it is no longer `QUEUED`. */
  cancelQueued(transaction: Transaction, buildId: string, message: string): Promise<boolean>;
  /** Asks the worker to stop a build it is processing. False if it is no longer being processed. */
  requestCancel(transaction: Transaction, buildId: string): Promise<boolean>;
  /**
   * Locks the game row until the transaction ends (`SELECT … FOR UPDATE`), so activations of one game run
   * one after another. `null` for a game that does not exist or is in the bin.
   */
  lockGame(transaction: Transaction, gameId: string): Promise<LockedGame | null>;
  /**
   * Points the game at the build, sets the game's engine and the build's `activated_at`. The game's
   * `updatedAt` is kept (`gameUpdatedAt`): the pointer is not part of the game's form, so an admin editing
   * the game at the same time must not get a stale-update error.
   */
  activate(
    transaction: Transaction,
    change: {
      gameId: string;
      buildId: string;
      gameType: GameType | null;
      gameUpdatedAt: Date;
      now: Date;
    },
  ): Promise<void>;
  /** Marks the build's files as deleted (deletion starts now). False if they already were. */
  markFilesDeleted(transaction: Transaction, buildId: string, now: Date): Promise<boolean>;
  /**
   * Ready builds whose files may go under the retention rule: not active, files not deleted, beyond the
   * newest `keep` such builds of their game, and created before `createdBefore`. Oldest first.
   */
  findPurgeCandidates(
    database: Database,
    rule: { keep: number; createdBefore: Date; limit: number },
  ): Promise<Array<{ id: string; gameId: string }>>;
  /** `QUEUED` builds unchanged since `unchangedSince`: their job was probably never added. */
  findStuckQueued(database: Database, unchangedSince: Date, limit: number): Promise<string[]>;
  /** Builds `SCANNING` or `PROCESSING` and unchanged since `unchangedSince`, oldest change first. */
  findStuckInProgress(database: Database, unchangedSince: Date, limit: number): Promise<string[]>;
  /** Builds whose files were marked deleted since `since`, oldest first. */
  findRecentlyDeleted(database: Database, since: Date, limit: number): Promise<string[]>;
}

const PROCESSING: BuildStatus[] = ['SCANNING', 'PROCESSING'];

export function createGameBuildsRepository(database: DatabaseClient): GameBuildsRepository {
  return {
    async gameExists(client, gameId) {
      const game = await client.game.findFirst({
        where: { id: gameId, deletedAt: null },
        select: { id: true },
      });
      return game !== null;
    },

    async findGameKey(client, gameId) {
      const game = await client.game.findFirst({
        where: { id: gameId, deletedAt: null },
        select: { gameKey: true },
      });
      return game?.gameKey ?? null;
    },

    async list(gameId, window) {
      const [items, total] = await database.$transaction([
        database.gameBuild.findMany({
          where: { gameId },
          select: BUILD_SELECT,
          orderBy: { versionNumber: 'desc' },
          skip: window.skip,
          take: window.take,
        }),
        database.gameBuild.count({ where: { gameId } }),
      ]);
      return { items, total };
    },

    findById: findBuild,

    async update(transaction, buildId, change, readUpdatedAt) {
      const { count } = await transaction.gameBuild.updateMany({
        where: { id: buildId, updatedAt: readUpdatedAt },
        data: {
          ...(change.entryPoint === undefined ? {} : { entryPoint: change.entryPoint }),
          ...(change.gameTypeOverride === undefined
            ? {}
            : { gameTypeOverride: change.gameTypeOverride }),
          ...(change.versionNote === undefined ? {} : { versionNote: change.versionNote }),
        },
      });
      return count === 1;
    },

    async requeue(transaction, buildId) {
      const { count } = await transaction.gameBuild.updateMany({
        // Not once its files are deleted: the delete and the retry cannot both win.
        where: { id: buildId, status: 'FAILED', filesDeletedAt: null },
        data: {
          status: 'QUEUED',
          processingStage: null,
          progressPercent: 0,
          errorCode: null,
          errorMessage: null,
          isCancelRequested: false,
        },
      });
      return count === 1;
    },

    async cancelQueued(transaction, buildId, message) {
      const { count } = await transaction.gameBuild.updateMany({
        where: { id: buildId, status: 'QUEUED' },
        data: {
          status: 'FAILED',
          errorCode: 'CANCELLED',
          errorMessage: message,
          isCancelRequested: true,
        },
      });
      return count === 1;
    },

    async requestCancel(transaction, buildId) {
      const { count } = await transaction.gameBuild.updateMany({
        where: { id: buildId, status: { in: PROCESSING } },
        data: { isCancelRequested: true },
      });
      return count === 1;
    },

    async lockGame(transaction, gameId) {
      const rows = await transaction.$queryRaw<
        Array<{ game_key: string; active_build_id: string | null; updated_at: Date }>
      >`SELECT game_key, active_build_id, updated_at FROM games
        WHERE id = ${gameId}::uuid AND deleted_at IS NULL FOR UPDATE`;
      const row = rows[0];
      return row === undefined
        ? null
        : { gameKey: row.game_key, activeBuildId: row.active_build_id, updatedAt: row.updated_at };
    },

    async activate(transaction, { gameId, buildId, gameType, gameUpdatedAt, now }) {
      await transaction.game.update({
        where: { id: gameId },
        data: { activeBuildId: buildId, gameType, updatedAt: gameUpdatedAt },
      });
      await transaction.gameBuild.update({ where: { id: buildId }, data: { activatedAt: now } });
    },

    async markFilesDeleted(transaction, buildId, now) {
      const { count } = await transaction.gameBuild.updateMany({
        where: { id: buildId, filesDeletedAt: null },
        data: { filesDeletedAt: now },
      });
      return count === 1;
    },

    async findPurgeCandidates(client, { keep, createdBefore, limit }) {
      const rows = await client.$queryRaw<Array<{ id: string; game_id: string }>>`
        SELECT ranked.id, ranked.game_id FROM (
          SELECT b.id, b.game_id, b.created_at,
                 row_number() OVER (PARTITION BY b.game_id ORDER BY b.version_number DESC) AS place
          FROM game_builds b
          JOIN games owner ON owner.id = b.game_id AND owner.deleted_at IS NULL
          WHERE b.status = 'READY' AND b.files_deleted_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM games g WHERE g.active_build_id = b.id)
        ) ranked
        WHERE ranked.place > ${keep} AND ranked.created_at < ${createdBefore}
        ORDER BY ranked.created_at ASC, ranked.id ASC
        LIMIT ${limit}`;
      return rows.map((row) => ({ id: row.id, gameId: row.game_id }));
    },

    async findStuckQueued(client, unchangedSince, limit) {
      const rows = await client.gameBuild.findMany({
        where: { status: 'QUEUED', updatedAt: { lt: unchangedSince } },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
        take: limit,
      });
      return rows.map((row) => row.id);
    },

    async findStuckInProgress(client, unchangedSince, limit) {
      const rows = await client.gameBuild.findMany({
        where: { status: { in: PROCESSING }, updatedAt: { lt: unchangedSince } },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
        take: limit,
      });
      return rows.map((row) => row.id);
    },

    async findRecentlyDeleted(client, since, limit) {
      const rows = await client.gameBuild.findMany({
        where: { filesDeletedAt: { gte: since } },
        orderBy: [{ filesDeletedAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
        take: limit,
      });
      return rows.map((row) => row.id);
    },
  };
}
