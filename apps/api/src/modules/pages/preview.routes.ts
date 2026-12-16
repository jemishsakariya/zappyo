/**
 * The draft preview route for CMS pages, `GET /v1/preview/pages/{pageId}?token=` (P4-BE-07). A visitor route:
 * no session, the token is the only key. Answers are never cached; maintenance mode closes it like every
 * visitor route.
 */
import {
  ContentPreviewQuerySchema,
  dataOf,
  PreviewPageParamsSchema,
  PreviewPageSchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PagePreviewService } from './preview.service.js';

export function registerPagePreviewRoutes(
  app: ZappyoApp,
  { service }: { service: PagePreviewService },
): void {
  app.get('/v1/preview/pages/:pageId', {
    schema: {
      summary: 'A page as it is now, for the website preview (token required)',
      tags: ['pages'],
      params: PreviewPageParamsSchema,
      querystring: ContentPreviewQuerySchema,
      response: { 200: dataOf(PreviewPageSchema) },
    },
    handler: async (request, reply) => {
      const page = await service.get(request.params.pageId, request.query.token);
      return reply.header('cache-control', 'no-store').send({ data: page });
    },
  });
}
