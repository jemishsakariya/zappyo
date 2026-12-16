import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdPlacementsScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Placements' };

/** `/ads/placements`. */
export default async function AdPlacementsPage(): Promise<JSX.Element> {
  await requirePermission('ads.view');
  return <AdPlacementsScreen />;
}
