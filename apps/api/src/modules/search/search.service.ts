/**
 * The search service (decision BE-0015): ranks public games for a search text and hands the ids to the games
 * module, which gives the same tiles as every game list. A blank text is no search, not an error.
 *
 * Suggestions are kept in Redis for 2 minutes per text (`CACHED_READS.suggestions`, BE-0019); every change
 * tagged `games` makes them stale. The key holds a hash of the text, never the text.
 */
import type { DatabaseClient } from '@zappyo/database';
import {
  PublicGameSummarySchema,
  SEARCH_SUGGESTION_MIN_LENGTH,
  SEARCH_SUGGESTIONS_MAX,
  type PaginationMeta,
  type PublicGameSummary,
  type SearchQuery,
  type SearchSuggestionsQuery,
} from '@zappyo/validation';
import { z } from 'zod';

import type { Cache } from '../../common/cache/cache.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import { sha256Hex } from '../../common/crypto/index.js';
import type { PublicGamesService } from '../games/games.public-service.js';
import type { SearchRepository } from './search.repository.js';

export interface SearchDependencies {
  database: DatabaseClient;
  repository: SearchRepository;
  publicGames: Pick<PublicGamesService, 'summariesByIds'>;
  cache: Pick<Cache, 'getOrLoad'>;
}

const SuggestionsSchema = z.array(PublicGameSummarySchema);

export interface SearchService {
  /** One page of public games matching `q`, best match first. */
  search(query: SearchQuery): Promise<{ data: PublicGameSummary[]; meta: PaginationMeta }>;
  /** A few public games whose title is close to `q`; none for a text shorter than the minimum. */
  suggestions(query: SearchSuggestionsQuery): Promise<PublicGameSummary[]>;
}

export function createSearchService({
  database,
  repository,
  publicGames,
  cache,
}: SearchDependencies): SearchService {
  return {
    async search({ q, page, pageSize }) {
      const { ids, total } =
        q === ''
          ? { ids: [], total: 0 }
          : await repository.searchPage(database, q, {
              skip: (page - 1) * pageSize,
              take: pageSize,
            });
      return {
        data: await publicGames.summariesByIds(ids),
        meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      };
    },

    async suggestions({ q }) {
      if (q.length < SEARCH_SUGGESTION_MIN_LENGTH) {
        return [];
      }
      const { name, group, ttlSeconds } = CACHED_READS.suggestions;
      const textHash = sha256Hex(q);
      return cache.getOrLoad(
        `${name}:${textHash}`,
        { ttlSeconds, group, schema: SuggestionsSchema },
        async () =>
          publicGames.summariesByIds(
            await repository.suggestionIds(database, q, SEARCH_SUGGESTIONS_MAX),
          ),
      );
    },
  };
}
