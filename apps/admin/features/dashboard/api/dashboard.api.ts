import { AdminDashboardSchema, type AdminDashboard } from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

/** The dates of the dashboard's range, both counted (`AdminDashboardQuerySchema`). */
export type DashboardRange = { from: string; to: string };

/**
 * `GET /dashboard?from&to` (`dashboard.view`): games by status, builds in progress and failed, the newest
 * builds, and the Phase 7 parts the admin may see for the range (P7-AD-02). No React here: the hook that
 * caches it is in dashboard.queries.ts.
 */
export function getDashboard(range: DashboardRange, signal?: AbortSignal): Promise<AdminDashboard> {
  return apiClient.get('/dashboard', AdminDashboardSchema, {
    query: { from: range.from, to: range.to },
    ...(signal === undefined ? {} : { signal }),
  });
}
