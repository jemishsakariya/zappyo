import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdProvidersScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Ad providers' };

/** `/ads/providers`. */
export default async function AdProvidersPage(): Promise<JSX.Element> {
  await requirePermission('ads.view');
  return <AdProvidersScreen />;
}
