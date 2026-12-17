/**
 * Game builds: the version history, one build's progress, the admin's overrides, retry and cancel
 * (kyp/backend/api-design.md, game-builds; kyp/backend/game-pipeline.md sections 5 and 14).
 *
 * Rules:
 * - Builds are created by the upload `complete` (P2-BE-05), never here, and nothing here touches the
 *   game's active build.
 * - The entry point can be changed while the build waits (`QUEUED`) or after it `FAILED`; it is used by
 *   the next run. The engine override can also be changed on a `READY` build: detection is advisory. When
 *   the build is the active one, the game's engine follows. The version note can always be changed.
 * - Retry: only a `FAILED` build that was not deleted, and only while its upload is still in quarantine. The build goes back to
 *   `QUEUED` and `process-build` is added again, replacing the finished job that holds its stable id.
 *   `REJECTED` is final.
 * - Cancel: a `QUEUED` build ends `FAILED` / `CANCELLED` at once (a job that starts later finds it ended
 *   and does nothing); a build being processed gets `is_cancel_requested`, which the worker checks between
 *   stages and file batches. Anything else cannot be cancelled.
 * - Every change is audit-logged in its own transaction.
 * - Activate (publish a version, or roll back: the same call with an older build): one transaction that locks
 *   the game row, so two activations run one after the other and the game always has exactly one active
 *   build (BE-0005). Only a `READY` build of this game whose files still exist. The game's engine follows
 *   the build. After the commit, the game-origin decision is dropped from the cache so the new build's
 *   pages are served at once. Activating the build that is already active changes nothing.
 * - Preview: only a `READY` build whose files still exist. The URL carries a signed token for 15 minutes
 *   (preview-token.ts); the proxy asks `/internal/preview-check` for every file (origin-check.service.ts).
 *   Issuing one changes nothing, so it is not audit-logged.
 * - Delete (P2-BE-23): under the same game row lock as activate, so a build cannot be activated while it
 *   is deleted, or the reverse. Never the active build, nor one that is waiting or being processed (cancel
 *   it first). `files_deleted_at` is set in the transaction, so preview and activate refuse the build at
 *   once; the row stays for the version history. `delete-build-files` removes the files after the commit.
 *   Deleting a build whose files are already deleted only queues the job again, in case an earlier run
 *   did not finish.
 * - Retention (`purgeInactive`, started daily by the worker, BE-0010): the same delete, with no admin, for
 *   ready builds beyond the newest `keptInactiveBuilds` of each game that are at least
 *   `inactiveBuildMinAgeDays` old (settings group `games`). Games in the bin are left alone. Each run also
 *   queues the file delete again for every build deleted in the last two days, so a job the queue
 *   refused is not lost.
 * - Stuck builds (`requeueStuck`, every 5 minutes): a build still `QUEUED` 5 minutes after its last change
 *   probably has no job, because Redis could not be reached when it was queued; `process-build` is added
 *   again. A job that is still waiting or running is kept, so nothing is processed twice. A build
 *   `SCANNING` or `PROCESSING` unchanged for 90 minutes (longer than one try's 60-minute limit) may have
 *   lost its job with Redis's data; its job is added again too, and carries on from the saved stage (or
 *   ends the build if an admin asked to stop it). For these a finished job is kept, not replaced, so a build
 *   whose tries all ended is not started over and over.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import { StorageError, storageKeys, type PublicUrls, type Storage } from '@zappyo/storage';
import {
  DELETE_BUILD_FILES,
  PROCESS_BUILD,
  type AdminBuild,
  type ActivateBuildResult,
  type AdminBuildSummary,
  type BuildStatus,
  type PaginationQuery,
  type PreviewToken,
  type PurgedBuilds,
  type RequeuedBuilds,
  type UpdateBuildBody,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { runGameChange } from '../../common/catalogue/game-cache-tags.js';
import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { Cache } from '../../common/cache/cache.js';
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import { auditSnapshot, toAdminBuild, toAdminBuildSummary } from './game-builds.mapper.js';
import type { BuildRow, Database, GameBuildsRepository } from './game-builds.repository.js';
import { gameOriginCacheName } from './origin-check.service.js';
import type { PreviewTokens } from './preview-token.js';

export interface GameBuildsService {
  list(gameId: string, query: PaginationQuery): Promise<Page<AdminBuildSummary>>;
  get(gameId: string, buildId: string): Promise<AdminBuild>;
  update(
    actor: AdminSessionContext,
    gameId: string,
    buildId: string,
    body: UpdateBuildBody,
    context: RequestContext,
  ): Promise<AdminBuild>;
  retry(
    actor: AdminSessionContext,
    gameId: string,
    buildId: string,
    context: RequestContext,
  ): Promise<AdminBuild>;
  cancel(
    actor: AdminSessionContext,
    gameId: string,
    buildId: string,
    context: RequestContext,
  ): Promise<AdminBuild>;
  /** Makes the build the game's active one: a new version, or a rollback to an older one. */
  activate(
    actor: AdminSessionContext,
    gameId: string,
    buildId: string,
    context: RequestContext,
  ): Promise<ActivateBuildResult>;
  /** A private preview URL for a `READY` build, valid for 15 minutes. Each one is audit-logged (AD-0006). */
  createPreview(
    actor: AdminSessionContext,
    gameId: string,
    buildId: string,
    context: RequestContext,
  ): Promise<PreviewToken>;
  /** Deletes an inactive build's files; the row stays in the version history. */
  remove(
    actor: AdminSessionContext,
    gameId: string,
    buildId: string,
    context: RequestContext,
  ): Promise<void>;
  /** Deletes the files of old inactive builds beyond the retention setting (the worker, daily). */
  purgeInactive(context: RequestContext): Promise<PurgedBuilds>;
  /** Queues `process-build` again for builds left waiting without a job (the worker, every 5 minutes). */
  requeueStuck(context: RequestContext): Promise<RequeuedBuilds>;
}

/** The `games` settings that say which inactive builds keep their files. */
export interface BuildRetention {
  keptInactiveBuilds: number;
  inactiveBuildMinAgeDays: number;
}

export interface GameBuildsServiceDependencies {
  database: DatabaseClient;
  repository: GameBuildsRepository;
  storage: Storage;
  jobs: JobProducer;
  audit: AuditLog;
  logger: Logger;
  publicUrls: PublicUrls;
  previewTokens: PreviewTokens;
  cache: Cache;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  clock: Clock;
  /** Read for every purge, so a changed setting applies at the next run. */
  readRetention: () => Promise<BuildRetention>;
}

const GAME_NOT_FOUND = 'This game does not exist.';
const BUILD_NOT_FOUND = 'This build does not exist.';
const STALE_MESSAGE = 'Someone else changed this build. Reload and try again.';
const CANCEL_MESSAGE = 'An admin cancelled the build.';

const DAY_MS = 86_400_000;
const STUCK_AFTER_MS = 5 * 60_000;
/** Longer than one `process-build` try may take (60 minutes), so a running try is never in the way. */
const STUCK_IN_PROGRESS_AFTER_MS = 90 * 60_000;
/** At most this many builds per run; the next run continues. */
const PURGE_BATCH = 200;
/** Builds deleted this recently get their `delete-build-files` job again at each purge. */
const REQUEUE_DELETED_WITHIN_MS = 2 * DAY_MS;
const REQUEUE_BATCH = 100;
const NOT_DELETABLE: readonly BuildStatus[] = ['QUEUED', 'SCANNING', 'PROCESSING'];

const ENTRY_POINT_EDITABLE: readonly BuildStatus[] = ['QUEUED', 'FAILED'];
const ENGINE_EDITABLE: readonly BuildStatus[] = ['QUEUED', 'FAILED', 'READY'];

function invalidState(message: string): ConflictError {
  return new ConflictError('INVALID_STATE_TRANSITION', message);
}

/** "Activated version 3", or "Rolled back to version 2 (from version 3)" when an older one replaces it. */
function activationSummary(version: number, previousVersion: number | null): string {
  if (previousVersion === null) {
    return `Activated version ${String(version)}`;
  }
  return version < previousVersion
    ? `Rolled back to version ${String(version)} (from version ${String(previousVersion)})`
    : `Activated version ${String(version)} (replacing version ${String(previousVersion)})`;
}

export function createGameBuildsService({
  database,
  repository,
  storage,
  jobs,
  audit,
  logger,
  publicUrls,
  previewTokens,
  cache,
  cacheInvalidator,
  clock,
  readRetention,
}: GameBuildsServiceDependencies): GameBuildsService {
  async function requireGame(client: Database, gameId: string): Promise<void> {
    if (!(await repository.gameExists(client, gameId))) {
      throw new NotFoundError('NOT_FOUND', GAME_NOT_FOUND);
    }
  }

  async function loadBuild(client: Database, gameId: string, buildId: string): Promise<BuildRow> {
    await requireGame(client, gameId);
    const build = await repository.findById(client, gameId, buildId);
    if (build === null) {
      throw new NotFoundError('NOT_FOUND', BUILD_NOT_FOUND);
    }
    return build;
  }

  /** Whether anything of the build's upload is still in quarantine. */
  async function uploadIsKept(uploadSessionId: string): Promise<boolean> {
    try {
      for await (const _object of storage.listObjects(
        'quarantine',
        storageKeys.uploadPrefix(uploadSessionId),
      )) {
        return true;
      }
      return false;
    } catch (error) {
      if (error instanceof StorageError) {
        throw new ServiceUnavailableError(
          'STORAGE_UNAVAILABLE',
          'File storage is not available. Try again in a moment.',
        );
      }
      throw error;
    }
  }

  /**
   * Starts the deletion of a build's files under the game row lock and records it. `adminUserId` is
   * `null` for the retention purge. Returns whether this call started it (false: already deleted).
   */
  async function startDeletion(
    adminUserId: string | null,
    gameId: string,
    buildId: string,
    context: RequestContext,
  ): Promise<boolean> {
    return runInTransaction(database, async (transaction) => {
      const game = await repository.lockGame(transaction, gameId);
      if (game === null) {
        throw new NotFoundError('NOT_FOUND', GAME_NOT_FOUND);
      }
      const build = await repository.findById(transaction, gameId, buildId);
      if (build === null) {
        throw new NotFoundError('NOT_FOUND', BUILD_NOT_FOUND);
      }
      if (game.activeBuildId === buildId) {
        throw invalidState('The live build cannot be deleted. Make another version live first.');
      }
      if (NOT_DELETABLE.includes(build.status)) {
        throw invalidState(
          'A build that is waiting or being processed cannot be deleted. Cancel it first.',
        );
      }
      if (!(await repository.markFilesDeleted(transaction, buildId, clock.now()))) {
        return false;
      }
      await audit.record(
        {
          adminUserId,
          action: 'game_builds.deleted',
          entityType: 'game_build',
          entityId: buildId,
          summary:
            adminUserId === null
              ? `Deleted the files of version ${String(build.versionNumber)} (retention)`
              : `Deleted version ${String(build.versionNumber)}`,
          details: {
            gameId,
            versionNumber: build.versionNumber,
            status: build.status,
            reason: adminUserId === null ? 'retention' : 'admin',
          },
          context,
        },
        transaction,
      );
      return true;
    });
  }

  /** Queues `delete-build-files`. The queue being down becomes `503`: deleting again queues it. */
  async function queueFileDeletion(buildId: string, context: RequestContext): Promise<void> {
    try {
      await jobs.enqueue(
        DELETE_BUILD_FILES,
        { buildId },
        { requestId: context.requestId, replaceFinished: true },
      );
    } catch (error) {
      logger.error({ err: error, buildId }, 'delete-build-files could not be queued');
      throw new ServiceUnavailableError(
        'SERVICE_UNAVAILABLE',
        'The build is deleted, but its files could not be queued for removal. Delete it again in a moment.',
      );
    }
  }

  function checkEditable(build: BuildRow, body: UpdateBuildBody): void {
    if (body.entryPoint !== undefined && !ENTRY_POINT_EDITABLE.includes(build.status)) {
      throw invalidState(
        'The entry point can be changed only while the build waits or after it failed. Upload a new version to change a processed build.',
      );
    }
    if (body.gameTypeOverride !== undefined && !ENGINE_EDITABLE.includes(build.status)) {
      throw invalidState(
        'The engine can be changed only while the build waits, after it failed or once it is ready.',
      );
    }
  }

  return {
    async list(gameId, query) {
      await requireGame(database, gameId);
      return paginate(query, async (window) => {
        const { items, total } = await repository.list(gameId, window);
        return { items: items.map(toAdminBuildSummary), total };
      });
    },

    async get(gameId, buildId) {
      return toAdminBuild(await loadBuild(database, gameId, buildId));
    },

    async update(actor, gameId, buildId, { updatedAt, ...change }, context) {
      return runInTransaction(database, async (transaction) => {
        const before = await loadBuild(transaction, gameId, buildId);
        if (updatedAt !== before.updatedAt.toISOString()) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        checkEditable(before, { updatedAt, ...change });
        if (!(await repository.update(transaction, buildId, change, before.updatedAt))) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        const after = await loadBuild(transaction, gameId, buildId);
        if (after.activeFor !== null && change.gameTypeOverride !== undefined) {
          await transaction.game.update({
            where: { id: gameId },
            data: { gameType: after.gameTypeOverride ?? after.detectedGameType },
          });
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'game_builds.updated',
            entityType: 'game_build',
            entityId: buildId,
            summary: `Changed version ${after.versionNumber}`,
            details: { gameId, before: auditSnapshot(before), after: auditSnapshot(after) },
            context,
          },
          transaction,
        );
        return toAdminBuild(after);
      });
    },

    async retry(actor, gameId, buildId, context) {
      const build = await loadBuild(database, gameId, buildId);
      if (build.status === 'REJECTED') {
        throw invalidState(
          'A rejected build is final: it broke a safety rule. Fix the game and upload a new version.',
        );
      }
      if (build.status !== 'FAILED') {
        throw invalidState('Only a failed build can be retried.');
      }
      if (build.filesDeletedAt !== null) {
        throw invalidState('This build was deleted, so it cannot be retried. Upload it again.');
      }
      if (build.uploadSessionId === null || !(await uploadIsKept(build.uploadSessionId))) {
        throw invalidState(
          'The uploaded files of this build are no longer kept, so it cannot be retried. Upload it again.',
        );
      }
      const retried = await runInTransaction(database, async (transaction) => {
        if (!(await repository.requeue(transaction, buildId))) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'game_builds.retried',
            entityType: 'game_build',
            entityId: buildId,
            summary: `Retried version ${build.versionNumber}`,
            details: { gameId, errorCode: build.errorCode },
            context,
          },
          transaction,
        );
        return loadBuild(transaction, gameId, buildId);
      });
      try {
        await jobs.enqueue(
          PROCESS_BUILD,
          { buildId },
          { requestId: context.requestId, replaceFinished: true },
        );
      } catch (error) {
        // The build is saved as QUEUED; the stuck-build sweep (P2-BE-23) queues it again.
        logger.error({ err: error, buildId }, 'process-build could not be queued for a retry');
      }
      return toAdminBuild(retried);
    },

    async cancel(actor, gameId, buildId, context) {
      return runInTransaction(database, async (transaction) => {
        const build = await loadBuild(transaction, gameId, buildId);
        let cancelled: boolean;
        if (build.status === 'QUEUED') {
          cancelled = await repository.cancelQueued(transaction, buildId, CANCEL_MESSAGE);
        } else if (build.status === 'SCANNING' || build.status === 'PROCESSING') {
          cancelled = await repository.requestCancel(transaction, buildId);
        } else {
          throw invalidState('Only a build that is waiting or being processed can be cancelled.');
        }
        if (!cancelled) {
          throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'game_builds.cancelled',
            entityType: 'game_build',
            entityId: buildId,
            summary: `Cancelled version ${build.versionNumber}`,
            details: { gameId, status: build.status },
            context,
          },
          transaction,
        );
        return toAdminBuild(await loadBuild(transaction, gameId, buildId));
      });
    },

    async activate(actor, gameId, buildId, context) {
      // A new live build changes the game page; the first one can make the game playable at all.
      const { result, gameKey } = await runGameChange(
        { database, cacheInvalidator },
        [gameId],
        'page',
        context,
        async (transaction) => {
          const game = await repository.lockGame(transaction, gameId);
          if (game === null) {
            throw new NotFoundError('NOT_FOUND', GAME_NOT_FOUND);
          }
          const build = await repository.findById(transaction, gameId, buildId);
          if (build === null) {
            throw new NotFoundError('NOT_FOUND', BUILD_NOT_FOUND);
          }
          if (build.status !== 'READY') {
            throw invalidState('Only a ready build can be activated.');
          }
          if (build.filesDeletedAt !== null) {
            throw invalidState("This build's files were deleted, so it cannot be activated.");
          }
          const previousBuildId = game.activeBuildId;
          const activated = { gameId, activeBuildId: buildId, previousBuildId };
          if (previousBuildId === buildId) {
            return { result: activated, gameKey: game.gameKey };
          }
          const previous =
            previousBuildId === null
              ? null
              : await repository.findById(transaction, gameId, previousBuildId);
          await repository.activate(transaction, {
            gameId,
            buildId,
            gameType: build.gameTypeOverride ?? build.detectedGameType,
            gameUpdatedAt: game.updatedAt,
            now: clock.now(),
          });
          await audit.record(
            {
              adminUserId: actor.adminUserId,
              action: 'game_builds.activated',
              entityType: 'game_build',
              entityId: buildId,
              summary: activationSummary(build.versionNumber, previous?.versionNumber ?? null),
              details: {
                gameId,
                fromBuildId: previousBuildId,
                fromVersion: previous?.versionNumber ?? null,
                toBuildId: buildId,
                toVersion: build.versionNumber,
              },
              context,
            },
            transaction,
          );
          return { result: activated, gameKey: game.gameKey };
        },
      );
      await cache.invalidate([gameOriginCacheName(gameKey)]);
      return result;
    },

    async createPreview(actor, gameId, buildId, context) {
      const gameKey = await repository.findGameKey(database, gameId);
      if (gameKey === null) {
        throw new NotFoundError('NOT_FOUND', GAME_NOT_FOUND);
      }
      const build = await repository.findById(database, gameId, buildId);
      if (build === null) {
        throw new NotFoundError('NOT_FOUND', BUILD_NOT_FOUND);
      }
      if (build.status !== 'READY' || build.entryPoint === null) {
        throw invalidState('Only a ready build can be previewed.');
      }
      if (build.filesDeletedAt !== null) {
        throw invalidState("This build's files were deleted, so it cannot be previewed.");
      }
      const issued = previewTokens.issue({
        kind: 'game',
        gameKey,
        buildId,
        adminUserId: actor.adminUserId,
      });
      // It changes nothing, but it opens unpublished, untrusted content: who looked at what is kept.
      await audit.record({
        adminUserId: actor.adminUserId,
        action: 'game_builds.preview_issued',
        entityType: 'game_build',
        entityId: buildId,
        summary: `Opened a private preview of version ${String(build.versionNumber)}`,
        details: { gameId, versionNumber: build.versionNumber },
        context,
      });
      return {
        url: publicUrls.gamePreview(gameKey, buildId, build.entryPoint, issued.token),
        expiresAt: new Date(issued.expiresAt * 1000).toISOString(),
      };
    },

    async remove(actor, gameId, buildId, context) {
      await startDeletion(actor.adminUserId, gameId, buildId, context);
      // Also when the files were already marked deleted: an earlier job may not have finished. If the
      // queue cannot be reached the answer is 503; deleting again, or the next daily purge, queues it.
      await queueFileDeletion(buildId, context);
    },

    async purgeInactive(context) {
      const { keptInactiveBuilds, inactiveBuildMinAgeDays } = await readRetention();
      const createdBefore = new Date(clock.now().getTime() - inactiveBuildMinAgeDays * DAY_MS);
      const candidates = await repository.findPurgeCandidates(database, {
        keep: keptInactiveBuilds,
        createdBefore,
        limit: PURGE_BATCH,
      });
      const deleted: string[] = [];
      for (const candidate of candidates) {
        try {
          if (!(await startDeletion(null, candidate.gameId, candidate.id, context))) {
            continue;
          }
        } catch (error) {
          // The build changed since the query (activated, or its game binned): it keeps its files.
          if (error instanceof ConflictError || error instanceof NotFoundError) {
            logger.info(
              { buildId: candidate.id, reason: error.message },
              'build kept by the purge',
            );
            continue;
          }
          throw error;
        }
        deleted.push(candidate.id);
      }
      // Every build deleted in the last two days gets its job again, the new ones included: a job that
      // could not be queued, here or after an admin's delete, is not lost. Deleting files is safe to repeat.
      const since = new Date(clock.now().getTime() - REQUEUE_DELETED_WITHIN_MS);
      for (const buildId of await repository.findRecentlyDeleted(
        database,
        since,
        PURGE_BATCH * 2,
      )) {
        try {
          await queueFileDeletion(buildId, context);
        } catch {
          // Logged by queueFileDeletion; the next run queues it again.
        }
      }
      return { deleted };
    },

    async requeueStuck(context) {
      const now = clock.now().getTime();
      const buildIds = await repository.findStuckQueued(
        database,
        new Date(now - STUCK_AFTER_MS),
        REQUEUE_BATCH,
      );
      for (const buildId of buildIds) {
        await jobs.enqueue(
          PROCESS_BUILD,
          { buildId },
          { requestId: context.requestId, replaceFinished: true },
        );
      }
      if (buildIds.length > 0) {
        logger.warn({ buildIds }, 'queued builds without a job were queued again');
      }
      const inProgressIds = await repository.findStuckInProgress(
        database,
        new Date(now - STUCK_IN_PROGRESS_AFTER_MS),
        REQUEUE_BATCH,
      );
      for (const buildId of inProgressIds) {
        await jobs.enqueue(PROCESS_BUILD, { buildId }, { requestId: context.requestId });
      }
      if (inProgressIds.length > 0) {
        logger.warn(
          { buildIds: inProgressIds },
          'builds left scanning or processing were given their job again',
        );
      }
      return { requeued: [...buildIds, ...inProgressIds] };
    },
  };
}
