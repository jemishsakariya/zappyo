/**
 * The SEO report routes (P4-BE-05; kyp/backend/api-design.md, seo):
 *
 * - `GET /v1/admin/seo/reports/missing-metadata`, `…/broken-links` and `…/status`, and
 *   `POST /v1/admin/seo/reports/check` (queue a new build), with `seo.manage`;
 * - `POST /internal/seo/reports/build`, which the worker's `build-seo-reports` job calls (decision BE-0010):
 *   not public API, hidden from the OpenAPI document, answered only for a caller that sends
 *   `API_INTERNAL_SECRET`.
 */
import {
  dataOf,
  INTERNAL_BUILD_SEO_REPORTS_PATH,
  listOf,
  ListSeoReportQuerySchema,
  SeoReportItemSchema,
  SeoReportStatusSchema,
} from '@zappyo/validation';
import { z } from 'zod';

import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { isInternalCaller } from '../../common/http/internal-caller.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { SeoReportsService } from './reports.service.js';

const TAGS = ['seo'];
const PERMISSION = { permission: 'seo.manage' } as const;

export function registerSeoReportRoutes(
  app: ZappyoApp,
  { service, internalSecret }: { service: SeoReportsService; internalSecret: string },
): void {
  app.get('/v1/admin/seo/reports/missing-metadata', {
    config: PERMISSION,
    schema: {
      summary: 'Public pages whose title, description or sharing image is missing or too long',
      tags: TAGS,
      querystring: ListSeoReportQuerySchema,
      response: { 200: listOf(SeoReportItemSchema) },
    },
    handler: async (request) => service.list('MISSING_METADATA', request.query),
  });

  app.get('/v1/admin/seo/reports/broken-links', {
    config: PERMISSION,
    schema: {
      summary: 'Links in public content to pages of this site that do not exist or are not public',
      tags: TAGS,
      querystring: ListSeoReportQuerySchema,
      response: { 200: listOf(SeoReportItemSchema) },
    },
    handler: async (request) => service.list('BROKEN_LINK', request.query),
  });

  app.get('/v1/admin/seo/reports/status', {
    config: PERMISSION,
    schema: {
      summary: 'When the SEO reports were last built, and how many rows each has',
      tags: TAGS,
      response: { 200: dataOf(SeoReportStatusSchema) },
    },
    handler: async () => ({ data: await service.status() }),
  });

  app.post('/v1/admin/seo/reports/check', {
    config: PERMISSION,
    schema: {
      summary: 'Build the SEO reports again now (in the background)',
      tags: TAGS,
      response: { 202: dataOf(z.object({ queued: z.literal(true) })) },
    },
    handler: async (request, reply) => {
      await service.requestCheck(requestContextOf(request));
      return reply.code(202).send({ data: { queued: true } });
    },
  });

  app.post(INTERNAL_BUILD_SEO_REPORTS_PATH, {
    schema: { hide: true },
    handler: async (request, reply) => {
      if (!isInternalCaller(request, internalSecret)) {
        throw new ForbiddenError('FORBIDDEN', 'This route is for Zappyo services only.');
      }
      const result = await service.build();
      return reply.header('cache-control', 'no-store').send({ data: result });
    },
  });
}
