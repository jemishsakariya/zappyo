import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AnalyticsGamesScreen } from '@/features/analytics';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Games report' };

/** `/analytics/games` (P7-AD-04). Needs `analytics.view`. */
export default async function AnalyticsGamesPage(): Promise<JSX.Element> {
  await requirePermission('analytics.view');
  return <AnalyticsGamesScreen />;
}
