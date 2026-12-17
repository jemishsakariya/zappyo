import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AnalyticsSearchScreen } from '@/features/analytics';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Search report' };

/** `/analytics/search` (P7-AD-04). Needs `analytics.view`. */
export default async function AnalyticsSearchPage(): Promise<JSX.Element> {
  await requirePermission('analytics.view');
  return <AnalyticsSearchScreen />;
}
