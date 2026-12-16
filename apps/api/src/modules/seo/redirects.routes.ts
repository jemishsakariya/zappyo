/**
 * Redirect routes (P4-BE-03, kyp/backend/api-design.md, SEO). HTTP only: the rules are in the service.
 *
 * - `/v1/admin/redirects…` need `redirects.manage`.
 * - `GET /v1/seo/redirects/resolve` is public: the website asks it for a page it cannot find. A found
 *   redirect's hit is counted after the answer is sent, not awaited, and a failure is only logged.
 */
import {
  AdminRedirectSchema,
  CreateRedirectBodySchema,
  dataOf,
  listOf,
  ListRedirectsQuerySchema,
  RedirectParamsSchema,
  RedirectResolutionSchema,
  ResolveRedirectQuerySchema,
  UpdateRedirectBodySchema,
} from '@zappyo/validation';
import type { FastifyRequest } from 'fastify';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { RedirectsService } from './redirects.service.js';

const PERMISSION = 'redirects.manage';
const TAGS = ['seo'];

export function registerRedirectAdminRoutes(
  app: ZappyoApp,
  { service }: { service: RedirectsService },
): void {
  app.get('/v1/admin/redirects', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List redirects, newest first; search either path, filter by automatic or manual',
      tags: TAGS,
      querystring: ListRedirectsQuerySchema,
      response: { 200: listOf(AdminRedirectSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.post('/v1/admin/redirects', {
    config: { permission: PERMISSION },
    schema: {
      summary:
        'Add a redirect (a chain collapses to its final target; loops and live pages are refused)',
      tags: TAGS,
      body: CreateRedirectBodySchema,
      response: { 201: dataOf(AdminRedirectSchema) },
    },
    handler: async (request, reply) => {
      const redirect = await service.create(
        requireAdminSession(request),
        request.body,
        requestContextOf(request),
      );
      return reply.code(201).send({ data: redirect });
    },
  });

  app.patch('/v1/admin/redirects/:redirectId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change a redirect (it becomes manual)',
      tags: TAGS,
      params: RedirectParamsSchema,
      body: UpdateRedirectBodySchema,
      response: { 200: dataOf(AdminRedirectSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.redirectId,
        request.body,
        requestContextOf(request),
      ),
    }),
  });

  app.delete('/v1/admin/redirects/:redirectId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Delete a redirect',
      tags: TAGS,
      params: RedirectParamsSchema,
    },
    handler: async (request, reply) => {
      await service.remove(
        requireAdminSession(request),
        request.params.redirectId,
        requestContextOf(request),
      );
      return reply.code(204).send();
    },
  });
}

export function registerPublicRedirectRoutes(
  app: ZappyoApp,
  { service }: { service: Pick<RedirectsService, 'resolve' | 'countHit'> },
): void {
  /** The redirect each answered lookup found, for its hit count once the answer is sent. */
  const foundBy = new WeakMap<FastifyRequest, string>();

  app.get('/v1/seo/redirects/resolve', {
    schema: {
      summary: 'Where an address goes, or null (the website asks for a page it cannot find)',
      tags: TAGS,
      querystring: ResolveRedirectQuerySchema,
      response: { 200: dataOf(RedirectResolutionSchema) },
    },
    onResponse: (request, _reply, done) => {
      const redirectId = foundBy.get(request);
      if (redirectId !== undefined) {
        service.countHit(redirectId).catch((error: unknown) => {
          request.log.warn({ err: error, redirectId }, 'could not count a redirect hit');
        });
      }
      done();
    },
    handler: async (request, reply) => {
      const found = await service.resolve(request.query.path);
      if (found !== null) {
        foundBy.set(request, found.id);
      }
      return reply
        .header('cache-control', 'public, max-age=60')
        .send({
          data: found === null ? null : { toPath: found.toPath, statusCode: found.statusCode },
        });
    },
  });
}
