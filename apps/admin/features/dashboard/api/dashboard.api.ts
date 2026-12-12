import { AdminDashboardSchema, type AdminDashboard } from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

/**
 * `GET /dashboard` (`dashboard.view`): games by status, builds in progress and failed, and the newest
 * builds (`null` without `games.view`). No React here: the hook that caches it is in dashboard.queries.ts.
 */
export function getDashboard(signal?: AbortSignal): Promise<AdminDashboard> {
  return apiClient.get('/dashboard', AdminDashboardSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}
