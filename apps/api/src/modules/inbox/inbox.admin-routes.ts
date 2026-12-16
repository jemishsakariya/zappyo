/** `GET /v1/admin/inbox-counts` (kyp/backend/api-design.md, submissions): any signed-in admin. */
import { dataOf, InboxCountsSchema } from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { InboxService } from './inbox.service.js';

export function registerInboxAdminRoutes(
  app: ZappyoApp,
  { service }: { service: InboxService },
): void {
  app.get('/v1/admin/inbox-counts', {
    config: { permission: 'authenticated' },
    schema: {
      summary: 'What waits for staff: a count per inbox, null for an inbox the caller may not open',
      tags: ['inbox'],
      response: { 200: dataOf(InboxCountsSchema) },
    },
    handler: async (request, reply) => {
      const counts = await service.counts(requireAdminSession(request));
      return reply.header('cache-control', 'private, no-store').send({ data: counts });
    },
  });
}
