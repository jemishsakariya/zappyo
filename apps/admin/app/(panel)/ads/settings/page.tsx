import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdRulesScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Ad rules' };

/** `/ads/settings`. */
export default async function AdRulesPage(): Promise<JSX.Element> {
  await requirePermission('ads.manage');
  return <AdRulesScreen />;
}
