import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdCampaignsScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Campaigns' };

/** `/ads/campaigns`. */
export default async function AdCampaignsPage(): Promise<JSX.Element> {
  await requirePermission('ads.view');
  return <AdCampaignsScreen />;
}
