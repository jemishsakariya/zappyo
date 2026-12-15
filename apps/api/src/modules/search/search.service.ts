/**
 * The search service (decision BE-0015): ranks public games for a search text and hands the ids to the games
 * module, which gives the same tiles as every game list. A blank text is no search, not an error.
 */
import type { DatabaseClient } from '@zappyo/database';
import {
  SEARCH_SUGGESTION_MIN_LENGTH,
  SEARCH_SUGGESTIONS_MAX,
  type PaginationMeta,
  type PublicGameSummary,
  type SearchQuery,
  type SearchSuggestionsQuery,
} from '@zappyo/validation';

import type { PublicGamesService } from '../games/games.public-service.js';
import type { SearchRepository } from './search.repository.js';

export interface SearchDependencies {
  database: DatabaseClient;
  repository: SearchRepository;
  publicGames: Pick<PublicGamesService, 'summariesByIds'>;
}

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
      const ids = await repository.suggestionIds(database, q, SEARCH_SUGGESTIONS_MAX);
      return publicGames.summariesByIds(ids);
    },
  };
}
