/**
 * The games routes the worker calls (decision BE-0010). Each runs the same service functions, rules and
 * audit entries as the admin buttons:
 *
 * - `POST /internal/publish-scheduled`, every minute (`publish-scheduled-content`).
 * - `POST /internal/external-url-checks`, daily (`check-external-urls`): queues one recheck per published
 *   external game.
 * - `POST /internal/external-url-checks/{gameId}` (`check-external-url`): rechecks one game.
 * - `POST /internal/purge-binned-games`, daily (`purge-soft-deleted`): deletes forever the games in the bin
 *   for longer than `GAME_BIN_RETENTION_DAYS` (P7-BE-12).
 *
 * Not public API: outside `/v1/`, hidden from the OpenAPI document, and answered only for a caller that
 * sends `API_INTERNAL_SECRET`.
 */
import {
  GameParamsSchema,
  INTERNAL_PUBLISH_SCHEDULED_PATH,
  INTERNAL_PURGE_BINNED_GAMES_PATH,
  INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH,
} from '@zappyo/validation';
import type { FastifyRequest } from 'fastify';

import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { isInternalCaller } from '../../common/http/internal-caller.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { ExternalSourceService } from './external-source.service.js';
import type { GamesService } from './games.service.js';

export interface GamesInternalRouteDependencies {
  service: Pick<GamesService, 'publishScheduled' | 'purgeBinned'>;
  externalSource: Pick<ExternalSourceService, 'recheck' | 'queueRechecks'>;
  internalSecret: string;
}

export function registerGamesInternalRoutes(
  app: ZappyoApp,
  { service, externalSource, internalSecret }: GamesInternalRouteDependencies,
): void {
  function requireInternalCaller(request: FastifyRequest): void {
    if (!isInternalCaller(request, internalSecret)) {
      throw new ForbiddenError('FORBIDDEN', 'This route is for Zappyo services only.');
    }
  }

  app.post(INTERNAL_PUBLISH_SCHEDULED_PATH, {
    schema: { hide: true },
    handler: async (request, reply) => {
      requireInternalCaller(request);
      const result = await service.publishScheduled(requestContextOf(request));
      return reply.header('cache-control', 'no-store').send({ data: result });
    },
  });

  app.post(INTERNAL_PURGE_BINNED_GAMES_PATH, {
    schema: { hide: true },
    handler: async (request, reply) => {
      requireInternalCaller(request);
      const result = await service.purgeBinned(requestContextOf(request));
      return reply.header('cache-control', 'no-store').send({ data: result });
    },
  });

  app.post(INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH, {
    schema: { hide: true },
    handler: async (request, reply) => {
      requireInternalCaller(request);
      const result = await externalSource.queueRechecks(requestContextOf(request));
      return reply.header('cache-control', 'no-store').send({ data: result });
    },
  });

  app.post(`${INTERNAL_QUEUE_EXTERNAL_CHECKS_PATH}/:gameId`, {
    // The secret is checked before the id, so an outside caller learns nothing from a 400.
    schema: { hide: true },
    handler: async (request, reply) => {
      requireInternalCaller(request);
      const { gameId } = GameParamsSchema.parse(request.params);
      const result = await externalSource.recheck(gameId, requestContextOf(request));
      return reply.header('cache-control', 'no-store').send({ data: result });
    },
  });
}
