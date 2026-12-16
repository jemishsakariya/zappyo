import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdConsentScreen } from '@/features/ads';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Consent' };

/** `/ads/consent`. */
export default async function AdConsentPage(): Promise<JSX.Element> {
  await requirePermission('ads.manage');
  return <AdConsentScreen />;
}
