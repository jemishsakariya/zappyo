'use client';

import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AdminDashboard } from '@zappyo/validation';

import { getDashboard, type DashboardRange } from './dashboard.api';

/** Cache keys of the dashboard (kyp/adminpanel/conventions.md section 1). */
export const dashboardKeys = {
  all: ['dashboard'] as const,
  range: (range: DashboardRange) => ['dashboard', range] as const,
};

/**
 * The dashboard for a range, read again each time the dashboard opens. While another range loads, the last
 * answer stays on screen (`isPlaceholderData`), so the games and builds do not flash.
 */
export function useDashboard(range: DashboardRange): UseQueryResult<AdminDashboard> {
  return useQuery({
    queryKey: dashboardKeys.range(range),
    queryFn: ({ signal }) => getDashboard(range, signal),
    refetchOnMount: 'always',
    placeholderData: keepPreviousData,
  });
}
