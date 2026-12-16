/**
 * Method C, the external game URL (kyp/backend/game-pipeline.md section 12).
 *
 * - `put` checks the address straight away (`external-source.check.ts`) and saves it with the result. A
 *   new address replaces the old check, so an old `VALID` never covers a new address, and publishing needs
 *   the new check to pass (`games.publish-rules.ts`). It is a game edit: it checks the `updatedAt` the
 *   admin loaded (`409 STALE_UPDATE`), moves it, and answers the new one.
 * - A published game keeps the address that works: a new address that fails its check is refused
 *   (`422 EXTERNAL_URL_INVALID`) and nothing changes. Hide the game first to save a broken address.
 * - The daily recheck (decision BE-0010): the worker asks `queueRechecks` to add one `check-external-url`
 *   job per published external game, and each job asks `recheck` to check one game. A recheck saves only
 *   the result, never moves `updatedAt`, and writes an audit entry only when the status changes. A failing
 *   game is not unpublished automatically.
 * - Failures in a row are counted (`external_check_failures`, P6-BE-15). A `VALID` result and a new address
 *   set the count to 0. From `EXTERNAL_CHECK_ALERT_AFTER` failures on, the admin game table can filter the
 *   game, and after the commit every staff address gets the "published external game is failing" email,
 *   at most once per game and day (the date is in its `dedupeKey`).
 * - The check runs before the transaction, so no row stays locked while a remote site answers.
 */
import { runInTransaction, type DatabaseClient } from '@zappyo/database';
import {
  CHECK_EXTERNAL_URL,
  EXTERNAL_CHECK_ALERT_AFTER,
  type ExternalRecheckResult,
  type ExternalSource,
  type PutExternalSourceBody,
  type QueuedExternalChecks,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { runGameChange } from '../../common/catalogue/game-cache-tags.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { EmailNotifier } from '../../common/email/index.js';
import { BusinessRuleError, ConflictError, NotFoundError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import {
  checkExternalPage,
  type ExternalCheckOptions,
  type ExternalCheckResult,
} from './external-source.check.js';
import type { GameRow, GamesRepository } from './games.repository.js';

export interface ExternalSourceService {
  put(
    actor: AdminSessionContext,
    gameId: string,
    body: PutExternalSourceBody,
    context: RequestContext,
  ): Promise<ExternalSource>;
  /** Checks one game's saved address again (the worker's `check-external-url` job). */
  recheck(gameId: string, context: RequestContext): Promise<ExternalRecheckResult>;
  /** Queues a recheck for every published external game (the worker's daily `check-external-urls`). */
  queueRechecks(context: RequestContext): Promise<QueuedExternalChecks>;
}

export interface ExternalSourceServiceDependencies {
  database: DatabaseClient;
  repository: GamesRepository;
  audit: AuditLog;
  clock: Clock;
  jobs: JobProducer;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  /** The trusted external domains setting, read for every check so a change applies at once. */
  readTrustedDomains: () => Promise<readonly string[]>;
  /** The website's origin, which the external page must let frame it. */
  webOrigin: string;
  /** Emails staff about a published game that keeps failing its check. */
  notifier: Pick<EmailNotifier, 'notifyStaff'>;
  /** The admin panel's origin, for the link in that email. */
  adminOrigin: string;
  /** Tests only: their own resolver, certificate and timeout. */
  fetchOptions?: ExternalCheckOptions['fetch'];
}

const NOT_FOUND_MESSAGE = 'Game not found.';
const STALE_MESSAGE = 'Someone else changed this game. Reload and try again.';

function externalSourceOf(game: GameRow, result: ExternalCheckResult | null): ExternalSource {
  return {
    externalUrl: game.externalUrl,
    externalCheckStatus: game.externalCheckStatus,
    externalCheckReason: game.externalCheckReason,
    externalCheckedAt: game.externalCheckedAt?.toISOString() ?? null,
    failure: result?.failure ?? null,
    updatedAt: game.updatedAt.toISOString(),
  };
}

function checkSnapshotOf(game: GameRow) {
  return {
    externalUrl: game.externalUrl,
    externalCheckStatus: game.externalCheckStatus,
    externalCheckReason: game.externalCheckReason,
  };
}

export function createExternalSourceService({
  database,
  repository,
  audit,
  clock,
  jobs,
  cacheInvalidator,
  readTrustedDomains,
  webOrigin,
  notifier,
  adminOrigin,
  fetchOptions,
}: ExternalSourceServiceDependencies): ExternalSourceService {
  async function check(address: string): Promise<ExternalCheckResult> {
    return checkExternalPage(address, {
      trustedDomains: await readTrustedDomains(),
      webOrigin,
      ...(fetchOptions === undefined ? {} : { fetch: fetchOptions }),
    });
  }

  async function findExternalGame(gameId: string): Promise<GameRow> {
    const game = await repository.findById(database, gameId);
    if (game === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    if (game.integrationMethod !== 'EXTERNAL_URL') {
      throw new BusinessRuleError(
        'BUSINESS_RULE_FAILED',
        'This game is not set up to use an external URL.',
      );
    }
    return game;
  }

  return {
    async put(actor, gameId, body, context) {
      const loaded = await findExternalGame(gameId);
      // Compared again under the lock: this first look only spares the remote site a stale request.
      if (body.updatedAt !== loaded.updatedAt.toISOString()) {
        throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
      }
      const result = await check(body.externalUrl);
      // The play address is part of the game page; a first address can also make the game playable.
      return runGameChange(
        { database, cacheInvalidator },
        [gameId],
        'page',
        context,
        async (transaction) => {
          if (!(await repository.lock(transaction, gameId))) {
            throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
          }
          const game = await repository.findById(transaction, gameId);
          if (game === null) {
            throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
          }
          if (body.updatedAt !== game.updatedAt.toISOString()) {
            throw new ConflictError('STALE_UPDATE', STALE_MESSAGE);
          }
          const isNewAddress = game.externalUrl !== body.externalUrl;
          if (game.status === 'PUBLISHED' && isNewAddress && result.status !== 'VALID') {
            throw new BusinessRuleError(
              'EXTERNAL_URL_INVALID',
              `${result.reason ?? 'The address failed its check.'} The published game keeps its current address.`,
              { externalCheckStatus: result.status, failure: result.failure },
            );
          }
          const now = clock.now();
          // A new address starts a new count; the same address keeps counting until it passes.
          const resetsFailures = isNewAddress || result.status === 'VALID';
          await repository.setExternalSource(
            transaction,
            gameId,
            {
              externalUrl: body.externalUrl,
              externalCheckStatus: result.status,
              externalCheckReason: result.reason,
              externalCheckedAt: now,
              ...(resetsFailures ? { externalCheckFailures: 0 } : {}),
            },
            now,
          );
          const after = await repository.findById(transaction, gameId);
          if (after === null) {
            throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
          }
          await audit.record(
            {
              adminUserId: actor.adminUserId,
              action: 'games.external_source_updated',
              entityType: 'game',
              entityId: gameId,
              summary: `Set the external URL of ${game.title} (${result.status})`,
              details: { before: checkSnapshotOf(game), after: checkSnapshotOf(after) },
              context,
            },
            transaction,
          );
          return externalSourceOf(after, result);
        },
      );
    },

    async recheck(gameId, context) {
      const game = await repository.findById(database, gameId);
      const address = game?.externalUrl ?? null;
      if (game === null || game.integrationMethod !== 'EXTERNAL_URL' || address === null) {
        return { externalCheckStatus: null };
      }
      const result = await check(address);
      const checkedAt = clock.now();
      const saved = await runInTransaction(database, async (transaction) => {
        // Saved only if the address is still the one checked: an admin may have changed it meanwhile.
        const counted = await repository.saveExternalCheck(transaction, gameId, address, {
          externalCheckStatus: result.status,
          externalCheckReason: result.reason,
          externalCheckedAt: checkedAt,
        });
        if (counted === null) {
          return null;
        }
        if (game.externalCheckStatus !== result.status) {
          await audit.record(
            {
              adminUserId: null,
              action: 'games.external_check_changed',
              entityType: 'game',
              entityId: gameId,
              summary: `The external URL of ${game.title} is now ${result.status}`,
              details: {
                externalUrl: address,
                before: game.externalCheckStatus,
                after: result.status,
                reason: result.reason,
              },
              context,
            },
            transaction,
          );
        }
        return counted;
      });
      if (saved === null) {
        return { externalCheckStatus: null };
      }
      if (
        game.status === 'PUBLISHED' &&
        saved.externalCheckFailures >= EXTERNAL_CHECK_ALERT_AFTER
      ) {
        const day = checkedAt.toISOString().slice(0, 10);
        await notifier.notifyStaff(
          {
            template: 'staff-external-game-failing',
            dedupeKey: `external-game-failing:${gameId}:${day}`,
            variables: {
              gameTitle: game.title,
              externalUrl: address,
              failureCount: saved.externalCheckFailures,
              lastFailure: result.reason ?? result.status,
              gameUrl: new URL(`/games/${gameId}`, adminOrigin).toString(),
            },
          },
          { requestId: context.requestId },
        );
      }
      return { externalCheckStatus: result.status };
    },

    async queueRechecks(context) {
      const gameIds = await repository.findPublishedExternalIds(database);
      // The date is part of the job id, so each game is checked at most once a day.
      const date = clock.now().toISOString().slice(0, 10);
      for (const gameId of gameIds) {
        await jobs.enqueue(CHECK_EXTERNAL_URL, { gameId, date }, { requestId: context.requestId });
      }
      return { queued: gameIds.length };
    },
  };
}
