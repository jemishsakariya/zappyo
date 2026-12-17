/** `GET /v1/admin/dashboard` (kyp/backend/api-design.md, analytics). HTTP only; the rules are in the service. */
import { AdminDashboardQuerySchema, AdminDashboardSchema, dataOf } from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { DashboardService } from './dashboard.service.js';

export function registerDashboardRoutes(
  app: ZappyoApp,
  { service }: { service: DashboardService },
): void {
  app.get('/v1/admin/dashboard', {
    config: { permission: 'dashboard.view' },
    schema: {
      summary:
        'Dashboard: games and builds, and for the range activity, pending submissions, queues, storage, recent activity and ads',
      tags: ['dashboard'],
      querystring: AdminDashboardQuerySchema,
      response: { 200: dataOf(AdminDashboardSchema) },
    },
    handler: async (request) => ({
      data: await service.get(requireAdminSession(request), request.query),
    }),
  });
}
