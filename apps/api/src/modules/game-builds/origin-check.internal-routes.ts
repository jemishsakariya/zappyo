/**
 * `/internal/game-origin-check` and `/internal/preview-check`, asked by the proxy through `auth_request`
 * (infrastructure/proxy/README.md). Not public API: outside `/v1/`, so no session, CSRF or rate limit
 * applies, and hidden from the OpenAPI document. Only a caller that sends `API_INTERNAL_SECRET` in
 * `X-Internal-Secret` gets an answer other than `403`.
 *
 * `204` allows the request and carries the per-game headers the proxy turns into real ones; `403` refuses
 * it. Any other answer, or none, makes the proxy fail closed with `503`.
 */
import { GAME_CHECK_RESPONSE_HEADERS } from '@zappyo/validation';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { safeEqual } from '../../common/crypto/index.js';
import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { CheckResult, OriginCheckService } from './origin-check.service.js';

const REFUSED_MESSAGE = 'This file may not be served.';

export interface OriginCheckRouteDependencies {
  service: OriginCheckService;
  internalSecret: string;
}

export function registerOriginCheckRoutes(
  app: ZappyoApp,
  { service, internalSecret }: OriginCheckRouteDependencies,
): void {
  function isFromProxy(request: FastifyRequest): boolean {
    const secret = request.headers['x-internal-secret'];
    return typeof secret === 'string' && safeEqual(secret, internalSecret);
  }

  function answer(reply: FastifyReply, result: CheckResult): FastifyReply {
    if (!result.allowed) {
      throw new ForbiddenError('FORBIDDEN', REFUSED_MESSAGE);
    }
    const { headers } = result;
    reply
      .code(204)
      .header('cache-control', 'no-store')
      .header(GAME_CHECK_RESPONSE_HEADERS.contentSecurityPolicy, headers.contentSecurityPolicy)
      .header(GAME_CHECK_RESPONSE_HEADERS.permissionsPolicy, headers.permissionsPolicy);
    if (headers.isCrossOriginIsolated) {
      reply.header(GAME_CHECK_RESPONSE_HEADERS.crossOriginIsolation, 'on');
    }
    return reply.send();
  }

  app.get('/internal/game-origin-check', {
    schema: { hide: true },
    handler: async (request, reply) => {
      if (!isFromProxy(request)) {
        throw new ForbiddenError('FORBIDDEN', REFUSED_MESSAGE);
      }
      return answer(reply, await service.checkGameOrigin(request.headers));
    },
  });

  app.get('/internal/preview-check', {
    schema: { hide: true },
    handler: async (request, reply) => {
      if (!isFromProxy(request)) {
        throw new ForbiddenError('FORBIDDEN', REFUSED_MESSAGE);
      }
      return answer(reply, await service.checkPreview(request.headers));
    },
  });
}
