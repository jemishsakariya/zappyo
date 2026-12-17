import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AnalyticsOverviewScreen } from '@/features/analytics';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Analytics' };

/** `/analytics` (P7-AD-03). Needs `analytics.view`. */
export default async function AnalyticsPage(): Promise<JSX.Element> {
  await requirePermission('analytics.view');
  return <AnalyticsOverviewScreen />;
}
