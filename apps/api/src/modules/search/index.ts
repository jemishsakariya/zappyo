/** The search module: public game search and suggestions (kyp/backend/api-design.md, search). */
import type { DatabaseClient } from '@zappyo/database';

import type { Cache } from '../../common/cache/cache.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import { createSearchRepository } from './search.repository.js';
import { registerSearchRoutes } from './search.routes.js';
import { createSearchService } from './search.service.js';

export interface SearchModuleDependencies {
  database: DatabaseClient;
  /** The games module's public reads, which turn ranked ids into tiles. */
  publicGames: Pick<PublicGamesService, 'summariesByIds'>;
  cache: Pick<Cache, 'getOrLoad'>;
}

export function searchModule(
  app: ZappyoApp,
  { database, publicGames, cache }: SearchModuleDependencies,
): void {
  registerSearchRoutes(app, {
    service: createSearchService({
      database,
      repository: createSearchRepository(),
      publicGames,
      cache,
    }),
  });
}
