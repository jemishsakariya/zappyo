import type { Metadata } from 'next';
import type { JSX } from 'react';

import { SeoSettingsScreen } from '@/features/seo';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'SEO settings' };

/** `/seo/settings`. */
export default async function SeoSettingsPage(): Promise<JSX.Element> {
  await requirePermission('seo.manage');
  return <SeoSettingsScreen />;
}
