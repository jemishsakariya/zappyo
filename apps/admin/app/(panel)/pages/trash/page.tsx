import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PagesBinScreen } from '@/features/pages';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Bin' };

/** `/pages/trash`: the pages in the bin, with Restore (P8-AD-11). `pages.manage` deletes pages too. */
export default async function PagesBinPage(): Promise<JSX.Element> {
  await requirePermission('pages.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Bin' }]} />
      <PagesBinScreen />
    </>
  );
}
