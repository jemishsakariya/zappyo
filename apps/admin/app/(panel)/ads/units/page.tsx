import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdUnitsScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Ad units' };

/** `/ads/units`. */
export default async function AdUnitsPage(): Promise<JSX.Element> {
  await requirePermission('ads.view');
  return <AdUnitsScreen />;
}
