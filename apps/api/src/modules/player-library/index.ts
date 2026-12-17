/**
 * The player-library module: favorites and recently played (kyp/backend/api-design.md, player-library;
 * decision BE-0021), game ratings (decision BE-0022) and saved progress (decision BE-0023).
 */
import type { DatabaseClient } from '@zappyo/database';

import type { SessionCookie } from '../../common/auth/session-cookie.js';
import type { VoterHasher } from '../../common/crypto/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { ApiEventRecorder } from '../analytics/index.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import { createFavoritesRepository } from './favorites.repository.js';
import { createFavoritesService } from './favorites.service.js';
import { createLibraryGamesRepository } from './library.repository.js';
import { registerPlayerLibraryRoutes } from './player-library.routes.js';
import { createProgressRepository } from './progress.repository.js';
import { registerProgressRoutes } from './progress.routes.js';
import { createProgressService } from './progress.service.js';
import { createRecentlyPlayedRepository } from './recently-played.repository.js';
import { createRecentlyPlayedService } from './recently-played.service.js';
import { createRatingsRepository } from './ratings.repository.js';
import { registerRatingsRoutes } from './ratings.routes.js';
import { createRatingsService } from './ratings.service.js';

export interface PlayerLibraryModuleDependencies {
  database: DatabaseClient;
  publicGames: Pick<PublicGamesService, 'summariesByIds' | 'summariesById'>;
  clock: Clock;
  /** The fewest votes a shown rating needs (settings group `player`). */
  readRatingMinimum: () => Promise<number>;
  /** The largest saved progress in bytes (settings group `player`). */
  readProgressLimit: () => Promise<number>;
  /** The anonymous voter cookie and its keyed hash (decision BE-0022). */
  voterCookie: SessionCookie;
  hashVoter: VoterHasher;
  /** Records `rating_set` for analytics (P7-BE-02). */
  recordEvent: ApiEventRecorder;
}

export function playerLibraryModule(
  app: ZappyoApp,
  {
    database,
    publicGames,
    clock,
    readRatingMinimum,
    readProgressLimit,
    voterCookie,
    hashVoter,
    recordEvent,
  }: PlayerLibraryModuleDependencies,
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
  registerRatingsRoutes(app, {
    ratings: createRatingsService({
      repository: createRatingsRepository(database),
      games,
      readRatingMinimum,
      recordEvent,
    }),
    voterCookie,
    hashVoter,
  });
  registerProgressRoutes(app, {
    progress: createProgressService({
      repository: createProgressRepository(database),
      clock,
      readProgressLimit,
    }),
  });
}
