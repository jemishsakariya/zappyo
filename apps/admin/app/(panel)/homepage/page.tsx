import type { Metadata } from 'next';
import type { JSX } from 'react';

import { HomepageScreen } from '@/features/homepage';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Homepage' };

/** `/homepage`. */
export default async function HomepagePage(): Promise<JSX.Element> {
  await requirePermission('homepage.manage');
  return <HomepageScreen />;
}
