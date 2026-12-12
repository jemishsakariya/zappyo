'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { AdminDashboard } from '@zappyo/validation';

import { getDashboard } from './dashboard.api';

/** Cache keys of the dashboard (kyp/adminpanel/conventions.md section 1). */
export const dashboardKeys = {
  all: ['dashboard'] as const,
};

/** The dashboard's numbers, read again each time the dashboard opens. */
export function useDashboard(): UseQueryResult<AdminDashboard> {
  return useQuery({
    queryKey: dashboardKeys.all,
    queryFn: ({ signal }) => getDashboard(signal),
    refetchOnMount: 'always',
  });
}
