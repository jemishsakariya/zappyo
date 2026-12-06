/**
 * Public game routes, `/v1/games…` (kyp/backend/api-design.md, games; decision BE-0011). Phase 2 has one:
 * the published game the minimal game page shows. Phase 3 (P3-BE-02) adds the list, related games and
 * `…/play`.
 */
import { dataOf, PublicGameParamsSchema, PublicGameSchema } from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicGamesService } from './games.public-service.js';

/** Public lists and single items (kyp/backend/caching.md section 8): the website's cache is the main one. */
const PUBLIC_ITEM_CACHE_CONTROL = 'public, max-age=60';

export function registerPublicGamesRoutes(
  app: ZappyoApp,
  { service }: { service: PublicGamesService },
): void {
  app.get('/v1/games/:slug', {
    schema: {
      summary: 'One published game: the minimal game page and how to play it',
      tags: ['games'],
      params: PublicGameParamsSchema,
      response: { 200: dataOf(PublicGameSchema) },
    },
    handler: async (request, reply) => {
      const game = await service.getBySlug(request.params.slug);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send({ data: game });
    },
  });
}
