/**
 * A game's Advertising tab (P5-BE-09; decision 0025 point 3, decision 0027 point 11): its ads switch, with
 * the ad capabilities it asks for and its age classification to read.
 *
 * Rules:
 * - Reading needs `ads.view` or `games.view`; saving needs `ads.manage` or `games.edit`. The routes only ask
 *   for a session, so the check is here (as for the category tree and the tag list).
 * - A save is a game edit: it sends the game's `updatedAt` (`409 STALE_UPDATE` otherwise), moves it, is
 *   audited, and refreshes the game's page (`isAdsEnabled` is in the public game) the way other game
 *   edits do (`runGameChange`). The ad configuration does not depend on games, so `ads` is not refreshed.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { AdminGameAds, PermissionKey, SaveGameAdsBody } from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { runGameChange } from '../../common/catalogue/game-cache-tags.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';

/** Who may read a game's ads switch. */
export const GAME_ADS_READ_PERMISSIONS = ['ads.view', 'games.view'] as const;
/** Who may change it. */
export const GAME_ADS_EDIT_PERMISSIONS = ['ads.manage', 'games.edit'] as const;

export interface GameAdsService {
  get(actor: AdminSessionContext, gameId: string): Promise<AdminGameAds>;
  save(
    actor: AdminSessionContext,
    gameId: string,
    body: SaveGameAdsBody,
    context: RequestContext,
  ): Promise<AdminGameAds>;
}

export interface GameAdsServiceDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  clock: Clock;
}

const NOT_FOUND_MESSAGE = 'This game does not exist.';

function requireOneOf(actor: AdminSessionContext, permissions: readonly PermissionKey[]): void {
  if (!permissions.some((permission) => actor.permissions.includes(permission))) {
    throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
  }
}

async function loadGame(client: DatabaseClient | Transaction, gameId: string) {
  const game = await client.game.findFirst({
    where: { id: gameId, deletedAt: null },
    select: {
      id: true,
      title: true,
      isAdsEnabled: true,
      ageClassification: true,
      updatedAt: true,
      runtimeConfig: { select: { sdkCapabilities: true } },
    },
  });
  if (game === null) {
    throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
  }
  return game;
}

function present(game: Awaited<ReturnType<typeof loadGame>>): AdminGameAds {
  const capabilities = game.runtimeConfig?.sdkCapabilities ?? [];
  return {
    isAdsEnabled: game.isAdsEnabled,
    capabilities: {
      interstitial: capabilities.includes('ADS_INTERSTITIAL'),
      rewarded: capabilities.includes('ADS_REWARDED'),
    },
    ageClassification: game.ageClassification,
    updatedAt: game.updatedAt.toISOString(),
  };
}

export function createGameAdsService({
  database,
  audit,
  cacheInvalidator,
  clock,
}: GameAdsServiceDependencies): GameAdsService {
  return {
    async get(actor, gameId) {
      requireOneOf(actor, GAME_ADS_READ_PERMISSIONS);
      return present(await loadGame(database, gameId));
    },

    async save(actor, gameId, body, context) {
      requireOneOf(actor, GAME_ADS_EDIT_PERMISSIONS);
      await runGameChange(
        { database, cacheInvalidator },
        [gameId],
        'page',
        context,
        async (transaction) => {
          const game = await loadGame(transaction, gameId);
          const stale = new ConflictError(
            'STALE_UPDATE',
            'Someone else changed this game. Reload and try again.',
          );
          if (game.updatedAt.toISOString() !== body.updatedAt) {
            throw stale;
          }
          const { count } = await transaction.game.updateMany({
            where: { id: game.id, deletedAt: null, updatedAt: game.updatedAt },
            data: { isAdsEnabled: body.isAdsEnabled, updatedAt: clock.now() },
          });
          if (count !== 1) {
            throw stale;
          }
          await audit.record(
            {
              adminUserId: actor.adminUserId,
              action: 'games.ads_updated',
              entityType: 'game',
              entityId: game.id,
              summary: `${body.isAdsEnabled ? 'Allowed' : 'Turned off'} ads on game ${game.title}`,
              details: {
                before: { isAdsEnabled: game.isAdsEnabled },
                after: { isAdsEnabled: body.isAdsEnabled },
              },
              context,
            },
            transaction,
          );
        },
      );
      return present(await loadGame(database, gameId));
    },
  };
}
