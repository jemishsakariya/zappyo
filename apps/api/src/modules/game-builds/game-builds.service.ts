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
 * - Retry: only a `FAILED` build, and only while its upload is still in quarantine. The build goes back to
 *   `QUEUED` and `process-build` is added again, replacing the finished job that holds its stable id.
 *   `REJECTED` is final.
 * - Cancel: a `QUEUED` build ends `FAILED` / `CANCELLED` at once (a job that starts later finds it ended
 *   and does nothing); a build being processed gets `is_cancel_requested`, which the worker checks between
 *   stages and file batches. Anything else cannot be cancelled.
 * - Every change is audit-logged in its own transaction.
 * - Preview: only a `READY` build whose files still exist. The URL carries a signed token for 15 minutes
 *   (preview-token.ts); the proxy asks `/internal/preview-check` for every file (origin-check.service.ts).
 *   Issuing one changes nothing, so it is not audit-logged.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import { StorageError, type PublicUrls, type Storage } from '@zappyo/storage';
import {
  PROCESS_BUILD,
  type AdminBuild,
  type AdminBuildSummary,
  type BuildStatus,
  type PaginationQuery,
  type PreviewToken,
  type UpdateBuildBody,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import { auditSnapshot, toAdminBuild, toAdminBuildSummary } from './game-builds.mapper.js';
import type { BuildRow, Database, GameBuildsRepository } from './game-builds.repository.js';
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
  /** A private preview URL for a `READY` build, valid for 15 minutes. */
  createPreview(actor: AdminSessionContext, gameId: string, buildId: string): Promise<PreviewToken>;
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
}

const GAME_NOT_FOUND = 'This game does not exist.';
const BUILD_NOT_FOUND = 'This build does not exist.';
const STALE_MESSAGE = 'Someone else changed this build. Reload and try again.';
const CANCEL_MESSAGE = 'An admin cancelled the build.';

const ENTRY_POINT_EDITABLE: readonly BuildStatus[] = ['QUEUED', 'FAILED'];
const ENGINE_EDITABLE: readonly BuildStatus[] = ['QUEUED', 'FAILED', 'READY'];

function invalidState(message: string): ConflictError {
  return new ConflictError('INVALID_STATE_TRANSITION', message);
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
        `uploads/${uploadSessionId}/`,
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

    async createPreview(actor, gameId, buildId) {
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
      const issued = previewTokens.issue({ gameKey, buildId, adminUserId: actor.adminUserId });
      return {
        url: publicUrls.gamePreview(gameKey, buildId, build.entryPoint, issued.token),
        expiresAt: new Date(issued.expiresAt * 1000).toISOString(),
      };
    },
  };
}
