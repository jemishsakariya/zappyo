/**
 * The page route the worker calls (decision BE-0010): `POST /internal/pages/publish-scheduled`, every minute
 * (`publish-scheduled-content`), runs the same publication as the admin button for each due page (P4-BE-09).
 * Not public API: outside `/v1/`, hidden from the OpenAPI document, and answered only for a caller that sends
 * `API_INTERNAL_SECRET`.
 */
import { INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH } from '@zappyo/validation';

import { ForbiddenError } from '../../common/errors/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import { isInternalCaller } from '../../common/http/internal-caller.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { PagesService } from './pages.service.js';

export function registerPagesInternalRoutes(
  app: ZappyoApp,
  {
    service,
    internalSecret,
  }: { service: Pick<PagesService, 'publishScheduled'>; internalSecret: string },
): void {
  app.post(INTERNAL_PUBLISH_SCHEDULED_PAGES_PATH, {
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
