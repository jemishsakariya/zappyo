/**
 * Public search routes, `/v1/search…` (kyp/backend/api-design.md, search; decision BE-0015). Both count
 * against the `search` rate-limit bucket (kyp/backend/security.md section 2).
 */
import {
  listOf,
  PublicGameSummarySchema,
  SearchQuerySchema,
  SearchSuggestionsQuerySchema,
  SearchSuggestionsSchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { SearchService } from './search.service.js';

/** Public lists (kyp/backend/caching.md section 8). */
const PUBLIC_LIST_CACHE_CONTROL = 'public, max-age=60';

export function registerSearchRoutes(
  app: ZappyoApp,
  { service }: { service: SearchService },
): void {
  app.get('/v1/search', {
    config: { rateLimit: 'search' },
    schema: {
      summary: 'Public games matching a search text, best match first',
      tags: ['search'],
      querystring: SearchQuerySchema,
      response: { 200: listOf(PublicGameSummarySchema) },
    },
    handler: async (request, reply) => {
      const page = await service.search(request.query);
      return reply.header('cache-control', PUBLIC_LIST_CACHE_CONTROL).send(page);
    },
  });

  app.get('/v1/search/suggestions', {
    config: { rateLimit: 'search' },
    schema: {
      summary: 'A few public games whose title is close to the typed text',
      tags: ['search'],
      querystring: SearchSuggestionsQuerySchema,
      response: { 200: SearchSuggestionsSchema },
    },
    handler: async (request, reply) => {
      const data = await service.suggestions(request.query);
      return reply.header('cache-control', PUBLIC_LIST_CACHE_CONTROL).send({ data });
    },
  });
}
