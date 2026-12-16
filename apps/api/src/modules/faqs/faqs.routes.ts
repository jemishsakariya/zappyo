/**
 * The public FAQ route, `GET /v1/faqs?scope=` (kyp/backend/api-design.md, faqs): the site FAQ (`GLOBAL`) or
 * the developer FAQ (`DEVELOPER`). Game and category FAQs come with the game and category responses.
 */
import { PublicFaqGroupSchema, PublicFaqsQuerySchema } from '@zappyo/validation';
import { z } from 'zod';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicFaqs } from './faqs.public-service.js';

/** Public lists (kyp/backend/caching.md section 8). */
const PUBLIC_CACHE_CONTROL = 'public, max-age=60';

export function registerPublicFaqsRoutes(
  app: ZappyoApp,
  { publicFaqs }: { publicFaqs: PublicFaqs },
): void {
  app.get('/v1/faqs', {
    schema: {
      summary: 'The visible FAQ groups of the site FAQ or the developer FAQ, in order',
      tags: ['faqs'],
      querystring: PublicFaqsQuerySchema,
      response: { 200: z.object({ data: z.array(PublicFaqGroupSchema) }) },
    },
    handler: async (request, reply) => {
      const groups = await publicFaqs.forScope(request.query.scope);
      return reply.header('cache-control', PUBLIC_CACHE_CONTROL).send({ data: groups });
    },
  });
}
