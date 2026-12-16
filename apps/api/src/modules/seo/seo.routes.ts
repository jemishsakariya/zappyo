/**
 * `GET /v1/seo/settings`: what every website page needs for its head tags (kyp/backend/api-design.md, SEO):
 * the canonical origin, verification codes, the default social image and the final values of the fixed
 * pages. Item pages get theirs in their own response's `seo` block.
 */
import { dataOf, PublicSeoSettingsSchema } from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { SeoResolver } from './seo.resolver.js';

export function registerPublicSeoRoutes(
  app: ZappyoApp,
  { resolver }: { resolver: Pick<SeoResolver, 'publicSettings'> },
): void {
  app.get('/v1/seo/settings', {
    schema: {
      summary: 'Public SEO settings and the head values of the fixed pages',
      tags: ['seo'],
      response: { 200: dataOf(PublicSeoSettingsSchema) },
    },
    handler: async (_request, reply) => {
      const settings = await resolver.publicSettings();
      return reply.header('cache-control', 'public, max-age=300').send({ data: settings });
    },
  });
}
