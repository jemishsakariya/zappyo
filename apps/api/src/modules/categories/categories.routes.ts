/**
 * Public category routes, `/v1/categories…` (kyp/backend/api-design.md, categories; decision BE-0014): the
 * visible tree and one category's page.
 */
import {
  dataOf,
  PublicCategoryParamsSchema,
  PublicCategorySchema,
  PublicCategoryTreeSchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicCategoriesService } from './categories.public-service.js';

/** Navigation data changes rarely (kyp/backend/caching.md section 8). */
const CATEGORIES_CACHE_CONTROL = 'public, max-age=300';

export function registerPublicCategoriesRoutes(
  app: ZappyoApp,
  { service }: { service: PublicCategoriesService },
): void {
  app.get('/v1/categories', {
    schema: {
      summary: 'Every visible category, in tree order, with its public game count',
      tags: ['categories'],
      response: { 200: PublicCategoryTreeSchema },
    },
    handler: async (_request, reply) => {
      const categories = await service.listTree();
      return reply.header('cache-control', CATEGORIES_CACHE_CONTROL).send({ data: categories });
    },
  });

  app.get('/v1/categories/:slug', {
    schema: {
      summary: 'One visible category: its page text, images and parents',
      tags: ['categories'],
      params: PublicCategoryParamsSchema,
      response: { 200: dataOf(PublicCategorySchema) },
    },
    handler: async (request, reply) => {
      const category = await service.getBySlug(request.params.slug);
      return reply.header('cache-control', CATEGORIES_CACHE_CONTROL).send({ data: category });
    },
  });
}
