import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { NewCollectionScreen } from '@/features/collections';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'New collection' };

/** `/collections/new`. */
export default async function NewCollectionPage(): Promise<JSX.Element> {
  await requirePermission('collections.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'New collection' }]} />
      <NewCollectionScreen />
    </>
  );
}
