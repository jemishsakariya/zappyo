/**
 * `GET /v1/homepage` (kyp/backend/api-design.md, homepage; decision BE-0017): the visible sections in order,
 * each with its games or content.
 */
import { PublicHomepageSchema } from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicHomepageService } from './homepage.public-service.js';

/** Public lists and single items (kyp/backend/caching.md section 8). */
const PUBLIC_CACHE_CONTROL = 'public, max-age=60';

export function registerPublicHomepageRoutes(
  app: ZappyoApp,
  { service }: { service: PublicHomepageService },
): void {
  app.get('/v1/homepage', {
    schema: {
      summary: 'The homepage sections, in order, with their content',
      tags: ['homepage'],
      response: { 200: PublicHomepageSchema },
    },
    handler: async (_request, reply) => {
      const sections = await service.getHomepage();
      return reply.header('cache-control', PUBLIC_CACHE_CONTROL).send({ data: sections });
    },
  });
}
