/**
 * The analytics module. Phase 2 has only the admin dashboard numbers (P2-BE-25); event collection, daily
 * summaries and the analytics screens arrive in Phase 7 (kyp/backend/analytics.md).
 */
import type { DatabaseClient } from '@zappyo/database';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { registerDashboardRoutes } from './dashboard.admin-routes.js';
import { createDashboardRepository } from './dashboard.repository.js';
import { createDashboardService } from './dashboard.service.js';

export function analyticsModule(app: ZappyoApp, { database }: { database: DatabaseClient }): void {
  registerDashboardRoutes(app, {
    service: createDashboardService({ repository: createDashboardRepository(database) }),
  });
}
