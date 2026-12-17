import type { Metadata } from 'next';
import type { JSX } from 'react';

import { FeatureFlagsScreen } from '@/features/settings';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Feature flags' };

/** `/system/feature-flags` (P7-AD-08). */
export default async function FeatureFlagsPage(): Promise<JSX.Element> {
  await requirePermission('settings.manage');
  return <FeatureFlagsScreen />;
}
