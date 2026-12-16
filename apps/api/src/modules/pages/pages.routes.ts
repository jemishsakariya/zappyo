/** The public CMS page route, `GET /v1/pages/{slug}` (kyp/backend/api-design.md, pages; P4-BE-06). */
import { dataOf, PublicPageParamsSchema, PublicPageSchema } from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicPagesService } from './pages.public-service.js';

/** Public lists and single items (kyp/backend/caching.md section 8). */
const PUBLIC_ITEM_CACHE_CONTROL = 'public, max-age=60';

export function registerPublicPagesRoutes(
  app: ZappyoApp,
  { service }: { service: PublicPagesService },
): void {
  app.get('/v1/pages/:slug', {
    schema: {
      summary: 'One published CMS page',
      tags: ['pages'],
      params: PublicPageParamsSchema,
      response: { 200: dataOf(PublicPageSchema) },
    },
    handler: async (request, reply) => {
      const page = await service.getBySlug(request.params.slug);
      return reply.header('cache-control', PUBLIC_ITEM_CACHE_CONTROL).send({ data: page });
    },
  });
}
