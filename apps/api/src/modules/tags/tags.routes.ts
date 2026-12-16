/**
 * Public tag routes, `/v1/tags…` (kyp/backend/api-design.md, tags; decision BE-0014): the visible tags and one
 * tag's page.
 */
import {
  dataOf,
  listOf,
  ListPublicTagsQuerySchema,
  PublicTagPageSchema,
  PublicTagParamsSchema,
  PublicTagSchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicTagsService } from './tags.public-service.js';

/** Public lists and single items (kyp/backend/caching.md section 8). */
const PUBLIC_ITEM_CACHE_CONTROL = 'public, max-age=60';

export function registerPublicTagsRoutes(
  app: ZappyoApp,
  { service }: { service: PublicTagsService },
): void {
  app.get('/v1/tags', {
    schema: {
      summary: 'Visible tags with their public game counts; within a category on request',
      tags: ['tags'],
      querystring: ListPublicTagsQuerySchema,
      response: { 200: listOf(PublicTagSchema) },
    },
    handler: async (request, reply) => {
      const page = await service.list(request.query);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send(page);
    },
  });

  app.get('/v1/tags/:slug', {
    schema: {
      summary: 'One visible tag',
      tags: ['tags'],
      params: PublicTagParamsSchema,
      response: { 200: dataOf(PublicTagPageSchema) },
    },
    handler: async (request, reply) => {
      const tag = await service.getBySlug(request.params.slug);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send({ data: tag });
    },
  });
}
