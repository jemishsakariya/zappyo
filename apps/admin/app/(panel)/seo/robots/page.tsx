import type { Metadata } from 'next';
import type { JSX } from 'react';

import { RobotsScreen } from '@/features/seo';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Robots and sitemap' };

/** `/seo/robots`. */
export default async function RobotsPage(): Promise<JSX.Element> {
  await requirePermission('seo.manage');
  return <RobotsScreen />;
}
