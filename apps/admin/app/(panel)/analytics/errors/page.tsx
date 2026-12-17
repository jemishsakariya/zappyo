import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AnalyticsErrorsScreen } from '@/features/analytics';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Load errors' };

/** `/analytics/errors` (P7-AD-04). Needs `analytics.view`. */
export default async function AnalyticsErrorsPage(): Promise<JSX.Element> {
  await requirePermission('analytics.view');
  return <AnalyticsErrorsScreen />;
}
