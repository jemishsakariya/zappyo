/**
 * `POST /internal/publish-scheduled`, called every minute by the worker's `publish-scheduled-content` job
 * (decision BE-0010). It runs the same service function, rules and audit entries as the publish button.
 * Not public API: outside `/v1/`, hidden from the OpenAPI document, and answered only for a caller that
 * sends `API_INTERNAL_SECRET`.
 */
import { INTERNAL_PUBLISH_SCHEDULED_PATH } from '@zappyo/validation';

import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { isInternalCaller } from '../../common/http/internal-caller.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { GamesService } from './games.service.js';

export interface GamesInternalRouteDependencies {
  service: Pick<GamesService, 'publishScheduled'>;
  internalSecret: string;
}

export function registerGamesInternalRoutes(
  app: ZappyoApp,
  { service, internalSecret }: GamesInternalRouteDependencies,
): void {
  app.post(INTERNAL_PUBLISH_SCHEDULED_PATH, {
    schema: { hide: true },
    handler: async (request, reply) => {
      if (!isInternalCaller(request, internalSecret)) {
        throw new ForbiddenError('FORBIDDEN', 'This route is for Zappyo services only.');
      }
      const result = await service.publishScheduled(requestContextOf(request));
      return reply.header('cache-control', 'no-store').send({ data: result });
    },
  });
}
