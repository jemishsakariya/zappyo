import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdReportsScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Ad reports' };

/** `/ads/reports`. */
export default async function AdReportsPage(): Promise<JSX.Element> {
  await requirePermission('ads.view');
  return <AdReportsScreen />;
}
