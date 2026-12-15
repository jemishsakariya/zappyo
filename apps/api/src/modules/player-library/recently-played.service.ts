/**
 * Recently played (kyp/backend/api-design.md, player-library; decision BE-0021). The website sends plays
 * (the browser's list after login, or one new play); the API keeps each game's latest time and only the
 * newest `RECENTLY_PLAYED_LIMIT` games. A time in the future counts as now.
 */
import {
  RECENTLY_PLAYED_LIMIT,
  type RecentlyPlayedEntry,
  type RecentlyPlayedSyncBody,
} from '@zappyo/validation';

import type { Clock } from '../../common/time/clock.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import type { LibraryGamesRepository } from './library.repository.js';
import type { RecentlyPlayedRepository } from './recently-played.repository.js';

export interface RecentlyPlayedService {
  list(playerUserId: string): Promise<RecentlyPlayedEntry[]>;
  /** Merge plays (unknown and hidden games are ignored); answers the list. */
  sync(
    playerUserId: string,
    plays: RecentlyPlayedSyncBody['plays'],
  ): Promise<RecentlyPlayedEntry[]>;
}

export interface RecentlyPlayedServiceDependencies {
  repository: RecentlyPlayedRepository;
  games: LibraryGamesRepository;
  publicGames: Pick<PublicGamesService, 'summariesById'>;
  clock: Clock;
}

export function createRecentlyPlayedService({
  repository,
  games,
  publicGames,
  clock,
}: RecentlyPlayedServiceDependencies): RecentlyPlayedService {
  async function list(playerUserId: string): Promise<RecentlyPlayedEntry[]> {
    const rows = await repository.listPublic(playerUserId, RECENTLY_PLAYED_LIMIT);
    const tiles = await publicGames.summariesById(rows.map((row) => row.gameId));
    return rows.flatMap((row) => {
      const game = tiles.get(row.gameId);
      return game === undefined ? [] : [{ game, playedAt: row.playedAt.toISOString() }];
    });
  }

  return {
    list,

    async sync(playerUserId, plays) {
      const found = await games.findPublicGameIds(plays.map((play) => play.slug));
      const now = clock.now().getTime();
      // One entry per game, its latest time.
      const latest = new Map<string, Date>();
      for (const play of plays) {
        const gameId = found.get(play.slug);
        if (gameId === undefined) {
          continue;
        }
        const playedAt = new Date(Math.min(Date.parse(play.playedAt), now));
        const known = latest.get(gameId);
        if (known === undefined || known < playedAt) {
          latest.set(gameId, playedAt);
        }
      }
      await repository.merge(
        playerUserId,
        [...latest].map(([gameId, playedAt]) => ({ gameId, playedAt })),
        RECENTLY_PLAYED_LIMIT,
      );
      return list(playerUserId);
    },
  };
}
