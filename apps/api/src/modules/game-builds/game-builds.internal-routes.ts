/**
 * The build housekeeping routes the worker calls (decision BE-0010). Each runs the same service functions,
 * rules and audit entries as the admin's own actions:
 *
 * - `POST /internal/purge-inactive-builds`, daily (`purge-inactive-builds`): the retention delete.
 * - `POST /internal/requeue-stuck-builds`, every 5 minutes (`requeue-stuck-builds`): builds left `QUEUED`
 *   without a job.
 *
 * Not public API: outside `/v1/`, hidden from the OpenAPI document, and answered only for a caller that
 * sends `API_INTERNAL_SECRET`.
 */
import {
  INTERNAL_PURGE_INACTIVE_BUILDS_PATH,
  INTERNAL_REQUEUE_STUCK_BUILDS_PATH,
} from '@zappyo/validation';

import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { isInternalCaller } from '../../common/http/internal-caller.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { GameBuildsService } from './game-builds.service.js';

export interface GameBuildsInternalRouteDependencies {
  service: Pick<GameBuildsService, 'purgeInactive' | 'requeueStuck'>;
  internalSecret: string;
}

export function registerGameBuildsInternalRoutes(
  app: ZappyoApp,
  { service, internalSecret }: GameBuildsInternalRouteDependencies,
): void {
  for (const [path, run] of [
    [INTERNAL_PURGE_INACTIVE_BUILDS_PATH, service.purgeInactive],
    [INTERNAL_REQUEUE_STUCK_BUILDS_PATH, service.requeueStuck],
  ] as const) {
    app.post(path, {
      schema: { hide: true },
      handler: async (request, reply) => {
        if (!isInternalCaller(request, internalSecret)) {
          throw new ForbiddenError('FORBIDDEN', 'This route is for Zappyo services only.');
        }
        const result = await run(requestContextOf(request));
        return reply.header('cache-control', 'no-store').send({ data: result });
      },
    });
  }
}
