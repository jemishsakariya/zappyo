import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdsTxtScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'ads.txt' };

/** `/ads/ads-txt`. */
export default async function AdsTxtPage(): Promise<JSX.Element> {
  await requirePermission('ads.manage');
  return <AdsTxtScreen />;
}
