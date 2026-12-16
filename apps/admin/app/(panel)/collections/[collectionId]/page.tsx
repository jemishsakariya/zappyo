import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { EditCollectionScreen } from '@/features/collections';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Collection' };

/** `/collections/[collectionId]`. */
export default async function CollectionPage({
  params,
}: {
  params: Promise<{ collectionId: string }>;
}): Promise<JSX.Element> {
  // An SEO Manager opens it read only, to change its SEO fields (decision 0025 point 3).
  await requirePermission({ anyOf: ['collections.manage', 'seo.manage'] });
  const { collectionId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Collection' }]} />
      <EditCollectionScreen collectionId={collectionId} />
    </>
  );
}
