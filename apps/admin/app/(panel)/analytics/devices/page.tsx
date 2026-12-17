import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AnalyticsDevicesScreen } from '@/features/analytics';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Devices report' };

/** `/analytics/devices` (P7-AD-04). Needs `analytics.view`. */
export default async function AnalyticsDevicesPage(): Promise<JSX.Element> {
  await requirePermission('analytics.view');
  return <AnalyticsDevicesScreen />;
}
