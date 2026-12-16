import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdsOverviewScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Advertising' };

/** `/ads`. */
export default async function AdsPage(): Promise<JSX.Element> {
  await requirePermission('ads.view');
  return <AdsOverviewScreen />;
}
