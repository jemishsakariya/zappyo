/**
 * The draft preview route for blog posts, `GET /v1/preview/blog/posts/{postId}?token=` (P4-BE-07, built with
 * P4-BE-08). A visitor route: no session, the token is the only key. Answers are never cached; maintenance
 * mode closes it like every visitor route.
 */
import {
  ContentPreviewQuerySchema,
  dataOf,
  PreviewBlogPostParamsSchema,
  PreviewBlogPostSchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { BlogPostPreviewService } from './preview.service.js';

export function registerBlogPostPreviewRoutes(
  app: ZappyoApp,
  { service }: { service: BlogPostPreviewService },
): void {
  app.get('/v1/preview/blog/posts/:postId', {
    schema: {
      summary: 'A blog post as it is now, for the website preview (token required)',
      tags: ['blogs'],
      params: PreviewBlogPostParamsSchema,
      querystring: ContentPreviewQuerySchema,
      response: { 200: dataOf(PreviewBlogPostSchema) },
    },
    handler: async (request, reply) => {
      const post = await service.get(request.params.postId, request.query.token);
      return reply.header('cache-control', 'no-store').send({ data: post });
    },
  });
}
