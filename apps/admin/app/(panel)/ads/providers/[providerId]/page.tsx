import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdProviderSettingsScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Ad provider settings' };

/** `/ads/providers/[providerId]`: one provider's ids and secrets, behind `ads.manage`. */
export default async function AdProviderSettingsPage({
  params,
}: {
  params: Promise<{ providerId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('ads.manage');
  const { providerId } = await params;
  return <AdProviderSettingsScreen providerId={providerId} />;
}
