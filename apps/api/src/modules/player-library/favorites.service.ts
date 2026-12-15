/**
 * Favorites (kyp/backend/api-design.md, player-library; decision BE-0021). Only public games can be added
 * and only public games are listed; a favorite whose game is hidden later stays, and shows again if the
 * game comes back. Needs a confirmed email (the routes check it).
 */
import { FAVORITES_MAX, type PaginationQuery, type PublicGameSummary } from '@zappyo/validation';

import { BusinessRuleError, NotFoundError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import type { Clock } from '../../common/time/clock.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import type { FavoritesRepository } from './favorites.repository.js';
import type { LibraryGamesRepository } from './library.repository.js';

export interface FavoritesService {
  list(playerUserId: string, query: PaginationQuery): Promise<Page<PublicGameSummary>>;
  /** Adding a favorite twice is fine: it stays one. */
  add(playerUserId: string, slug: string): Promise<void>;
  /** Removing one that is not a favorite is fine too. */
  remove(playerUserId: string, slug: string): Promise<void>;
  /** Merge the browser's list (unknown and hidden games are ignored); answers every favorite slug. */
  sync(playerUserId: string, slugs: readonly string[]): Promise<string[]>;
}

export interface FavoritesServiceDependencies {
  repository: FavoritesRepository;
  games: LibraryGamesRepository;
  publicGames: Pick<PublicGamesService, 'summariesByIds'>;
  clock: Clock;
}

const GAME_NOT_FOUND = 'We could not find that game.';

function limitReached(): never {
  throw new BusinessRuleError(
    'FAVORITES_LIMIT',
    `You can keep up to ${FAVORITES_MAX} favorites. Remove some to add more.`,
  );
}

export function createFavoritesService({
  repository,
  games,
  publicGames,
  clock,
}: FavoritesServiceDependencies): FavoritesService {
  async function gameIdOf(slug: string): Promise<string> {
    const id = (await games.findPublicGameIds([slug])).get(slug);
    if (id === undefined) {
      throw new NotFoundError('NOT_FOUND', GAME_NOT_FOUND);
    }
    return id;
  }

  return {
    list(playerUserId, query) {
      return paginate(query, async (window) => {
        const { ids, total } = await repository.listPublicIds(playerUserId, window);
        return { items: await publicGames.summariesByIds(ids), total };
      });
    },

    async add(playerUserId, slug) {
      const gameId = await gameIdOf(slug);
      const [kept] = await repository.keptOf(playerUserId, [gameId]);
      if (kept === undefined && (await repository.countOf(playerUserId)) >= FAVORITES_MAX) {
        limitReached();
      }
      await repository.add(playerUserId, [gameId], clock.now());
    },

    async remove(playerUserId, slug) {
      const gameId = (await games.findPublicGameIds([slug])).get(slug);
      if (gameId !== undefined) {
        await repository.remove(playerUserId, gameId);
      }
    },

    async sync(playerUserId, slugs) {
      const found = await games.findPublicGameIds(slugs);
      const ids = [
        ...new Set(
          slugs.flatMap((slug) => {
            const id = found.get(slug);
            return id === undefined ? [] : [id];
          }),
        ),
      ];
      const kept = new Set(await repository.keptOf(playerUserId, ids));
      const room = Math.max(0, FAVORITES_MAX - (await repository.countOf(playerUserId)));
      // In the browser's order; past the limit the rest is left out rather than refusing the whole list.
      const fresh = ids.filter((id) => !kept.has(id)).slice(0, room);
      await repository.add(playerUserId, fresh, clock.now());
      return repository.listPublicSlugs(playerUserId);
    },
  };
}
