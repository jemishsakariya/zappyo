import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AnalyticsTrafficSourcesScreen } from '@/features/analytics';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Traffic sources report' };

/** `/analytics/traffic-sources` (P7-AD-04). Needs `analytics.view`. */
export default async function AnalyticsTrafficSourcesPage(): Promise<JSX.Element> {
  await requirePermission('analytics.view');
  return <AnalyticsTrafficSourcesScreen />;
}
