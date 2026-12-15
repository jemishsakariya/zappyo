/**
 * Public collection routes, `/v1/collections…` (kyp/backend/api-design.md, collections; decision BE-0016):
 * the published collections and one collection's page with its games.
 */
import {
  listOf,
  ListPublicCollectionsQuerySchema,
  PublicCollectionListItemSchema,
  PublicCollectionPageSchema,
  PublicCollectionParamsSchema,
  PublicCollectionQuerySchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicCollectionsService } from './collections.public-service.js';

/** Public lists and single items (kyp/backend/caching.md section 8). */
const PUBLIC_ITEM_CACHE_CONTROL = 'public, max-age=60';

export function registerPublicCollectionsRoutes(
  app: ZappyoApp,
  { service }: { service: PublicCollectionsService },
): void {
  app.get('/v1/collections', {
    schema: {
      summary: 'Published collections, newest first',
      tags: ['collections'],
      querystring: ListPublicCollectionsQuerySchema,
      response: { 200: listOf(PublicCollectionListItemSchema) },
    },
    handler: async (request, reply) => {
      const page = await service.list(request.query);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send(page);
    },
  });

  app.get('/v1/collections/:slug', {
    schema: {
      summary: 'One published collection with a page of its games, in order',
      tags: ['collections'],
      params: PublicCollectionParamsSchema,
      querystring: PublicCollectionQuerySchema,
      response: { 200: PublicCollectionPageSchema },
    },
    handler: async (request, reply) => {
      const page = await service.getBySlug(request.params.slug, request.query);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send(page);
    },
  });
}
