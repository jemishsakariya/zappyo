/**
 * Sitemap and robots routes (P4-BE-04, kyp/backend/api-design.md, SEO). Public and closed in maintenance
 * mode like every visitor route (decision 0025 point 5). HTTP only: the rules are in the service. The
 * website caches each answer with its own tags, so the API sends a short `max-age` only.
 *
 * `GET /v1/admin/seo/sitemap` gives the same index to the admin panel's sitemap status (P4-AD-05), with
 * `seo.manage`, uncached, and open in maintenance mode.
 */
import {
  dataOf,
  RobotsRulesSchema,
  SitemapIndexSchema,
  SitemapPageQuerySchema,
  SitemapPageSchema,
  SitemapParamsSchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import type { SitemapService } from './sitemap.service.js';

const TAGS = ['seo'];
const CACHE_CONTROL = 'public, max-age=300';

export function registerSitemapRoutes(
  app: ZappyoApp,
  { service }: { service: SitemapService },
): void {
  app.get('/v1/seo/sitemap', {
    schema: {
      summary: 'The sitemap index: each type with its URL count and files',
      tags: TAGS,
      response: { 200: dataOf(SitemapIndexSchema) },
    },
    handler: async (_request, reply) =>
      reply.header('cache-control', CACHE_CONTROL).send({ data: await service.index() }),
  });

  app.get('/v1/admin/seo/sitemap', {
    config: { permission: 'seo.manage' },
    schema: {
      summary: 'The sitemap index as the website reads it now, for the sitemap status',
      tags: TAGS,
      response: { 200: dataOf(SitemapIndexSchema) },
    },
    handler: async () => ({ data: await service.index() }),
  });

  app.get('/v1/seo/sitemap/:type', {
    schema: {
      summary: 'One sitemap file: published and indexable paths with their last change',
      tags: TAGS,
      params: SitemapParamsSchema,
      querystring: SitemapPageQuerySchema,
      response: { 200: SitemapPageSchema },
    },
    handler: async (request, reply) =>
      reply
        .header('cache-control', CACHE_CONTROL)
        .send(await service.page(request.params.type, request.query.page)),
  });

  app.get('/v1/seo/robots', {
    schema: {
      summary: 'The paths robots.txt disallows, and the sitemap index path',
      tags: TAGS,
      response: { 200: dataOf(RobotsRulesSchema) },
    },
    handler: async (_request, reply) =>
      reply.header('cache-control', CACHE_CONTROL).send({ data: await service.robots() }),
  });
}
