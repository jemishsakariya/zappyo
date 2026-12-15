/**
 * The player-library module: favorites and recently played (kyp/backend/api-design.md, player-library;
 * decision BE-0021). Ratings and saved progress join it in P3-BE-12 and P3-BE-13.
 */
import type { DatabaseClient } from '@zappyo/database';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import { createFavoritesRepository } from './favorites.repository.js';
import { createFavoritesService } from './favorites.service.js';
import { createLibraryGamesRepository } from './library.repository.js';
import { registerPlayerLibraryRoutes } from './player-library.routes.js';
import { createRecentlyPlayedRepository } from './recently-played.repository.js';
import { createRecentlyPlayedService } from './recently-played.service.js';

export interface PlayerLibraryModuleDependencies {
  database: DatabaseClient;
  publicGames: Pick<PublicGamesService, 'summariesByIds' | 'summariesById'>;
  clock: Clock;
}

export function playerLibraryModule(
  app: ZappyoApp,
  { database, publicGames, clock }: PlayerLibraryModuleDependencies,
): void {
  const games = createLibraryGamesRepository(database);
  registerPlayerLibraryRoutes(app, {
    favorites: createFavoritesService({
      repository: createFavoritesRepository(database),
      games,
      publicGames,
      clock,
    }),
    recentlyPlayed: createRecentlyPlayedService({
      repository: createRecentlyPlayedRepository(database),
      games,
      publicGames,
      clock,
    }),
  });
}
