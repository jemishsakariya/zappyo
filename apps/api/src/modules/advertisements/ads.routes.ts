/**
 * The public advertising routes (kyp/backend/api-design.md, advertisements): the whole site's ad
 * configuration and `ads.txt`. Like every visitor route they answer `503 MAINTENANCE_MODE` in maintenance
 * mode (`settings.maintenance-mode.ts`), and the website's server calls them with `X-Website-Secret`
 * (BE-0025). Both answers are kept in Redis; the website caches them under the `ads` tag, so the API sends a
 * short `max-age` only.
 */
import { dataOf, PublicAdsConfigSchema } from '@zappyo/validation';
import { z } from 'zod';

import { NotFoundError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { PublicAdsService } from './public-ads.service.js';

const TAGS = ['advertisements'];
const CACHE_CONTROL = 'public, max-age=60';

export function registerPublicAdsRoutes(
  app: ZappyoApp,
  { service }: { service: PublicAdsService },
): void {
  app.get('/v1/ads/config', {
    schema: {
      summary:
        'The ad configuration for the whole site: switches, providers, placements, in-game formats, consent',
      tags: TAGS,
      response: { 200: dataOf(PublicAdsConfigSchema) },
    },
    handler: async (_request, reply) =>
      reply.header('cache-control', CACHE_CONTROL).send({ data: await service.config() }),
  });

  app.get('/v1/ads/ads-txt', {
    schema: {
      summary: 'The ads.txt text as plain text; 404 while none is saved',
      tags: TAGS,
      produces: ['text/plain'],
      response: { 200: z.string() },
    },
    handler: async (_request, reply) => {
      const text = await service.adsTxt();
      if (text === '') {
        throw new NotFoundError('NOT_FOUND', 'No ads.txt has been saved.');
      }
      // A string with a non-JSON content type is sent as it is, not serialised.
      return reply
        .header('cache-control', CACHE_CONTROL)
        .type('text/plain; charset=utf-8')
        .send(text);
    },
  });
}
