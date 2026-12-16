import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PagesScreen } from '@/features/pages';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Pages' };

/** `/pages`. */
export default async function PagesPage(): Promise<JSX.Element> {
  await requirePermission('pages.manage');
  return <PagesScreen />;
}
