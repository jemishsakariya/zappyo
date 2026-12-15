/**
 * Bulk game actions, `POST /v1/admin/games/bulk` (kyp/backend/api-design.md, games; P2-BE-24).
 *
 * Rules:
 * - Each action needs its own permission, checked once for the whole request (`403` before any game is
 *   touched): publish, unpublish and archive need `games.publish`, delete needs `games.delete`, and set
 *   category needs `games.edit` — the same permissions as the one-game routes.
 * - Each game runs through the same service call as its one-game route, in its own transaction, one game
 *   after another. A game that is refused (`404`, `409`, `422 GAME_NOT_READY`…) gets that error as its
 *   result and the others go on; nothing is written for a refused game.
 * - The answer lists every game in request order with `isSuccess` and, when it failed, the error code,
 *   message and details its one-game route would give (`GAME_NOT_READY` lists what is missing). An
 *   unexpected fault is logged and reported for that game as `INTERNAL_ERROR`.
 * - Set category checks once that the category exists (`400` for the whole request when it does not).
 */
import type {
  BulkGameAction,
  BulkGameResult,
  BulkGamesBody,
  PermissionKey,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { AppError, ForbiddenError, ValidationError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { GamesService } from './games.service.js';

/** The permission each bulk action needs: the one its one-game route needs. */
export const BULK_ACTION_PERMISSIONS: { readonly [Action in BulkGameAction]: PermissionKey } = {
  PUBLISH: 'games.publish',
  UNPUBLISH: 'games.publish',
  ARCHIVE: 'games.publish',
  DELETE: 'games.delete',
  SET_CATEGORY: 'games.edit',
};

const UNEXPECTED_MESSAGE = 'Something went wrong with this game. Try it again on its own.';

export interface GamesBulkService {
  run(
    actor: AdminSessionContext,
    body: BulkGamesBody,
    context: RequestContext,
  ): Promise<BulkGameResult[]>;
}

export interface GamesBulkServiceDependencies {
  games: Pick<GamesService, 'changeStatus' | 'remove' | 'setPrimaryCategory'>;
  /** Does this category exist (and is it not deleted)? */
  categoryExists: (categoryId: string) => Promise<boolean>;
  /** Combines the website refreshes of every game into one job (kyp/backend/caching.md section 7). */
  cacheInvalidator: Pick<CacheInvalidator, 'combine'>;
  logger: Logger;
}

export function createGamesBulkService({
  games,
  categoryExists,
  cacheInvalidator,
  logger,
}: GamesBulkServiceDependencies): GamesBulkService {
  async function runOne(
    actor: AdminSessionContext,
    body: BulkGamesBody,
    gameId: string,
    context: RequestContext,
  ): Promise<void> {
    switch (body.action) {
      case 'PUBLISH':
        await games.changeStatus(actor, gameId, 'publish', context);
        return;
      case 'UNPUBLISH':
        await games.changeStatus(actor, gameId, 'unpublish', context);
        return;
      case 'ARCHIVE':
        await games.changeStatus(actor, gameId, 'archive', context);
        return;
      case 'DELETE':
        await games.remove(actor, gameId, context);
        return;
      case 'SET_CATEGORY':
        await games.setPrimaryCategory(actor, gameId, body.categoryId, context);
        return;
    }
  }

  return {
    async run(actor, body, context) {
      if (!actor.permissions.includes(BULK_ACTION_PERMISSIONS[body.action])) {
        throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
      }
      if (body.action === 'SET_CATEGORY' && !(await categoryExists(body.categoryId))) {
        throw new ValidationError('VALIDATION_ERROR', 'This category does not exist.', {
          categoryId: body.categoryId,
        });
      }
      const results: BulkGameResult[] = [];
      await cacheInvalidator.combine(async () => {
        for (const gameId of body.gameIds) {
          try {
            await runOne(actor, body, gameId, context);
            results.push({ gameId, isSuccess: true, error: null });
          } catch (error) {
            if (error instanceof AppError) {
              results.push({
                gameId,
                isSuccess: false,
                error: {
                  code: error.code,
                  message: error.message,
                  ...(error.details === undefined ? {} : { details: error.details }),
                },
              });
            } else {
              logger.error({ err: error, gameId, action: body.action }, 'bulk game action failed');
              results.push({
                gameId,
                isSuccess: false,
                error: { code: 'INTERNAL_ERROR', message: UNEXPECTED_MESSAGE },
              });
            }
          }
        }
      }, context);
      return results;
    },
  };
}
