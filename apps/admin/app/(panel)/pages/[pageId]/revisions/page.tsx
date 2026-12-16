import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PageRevisionsScreen } from '@/features/pages';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Page revisions' };

/** `/pages/[pageId]/revisions`. */
export default async function PageRevisionsPage({
  params,
}: {
  params: Promise<{ pageId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('pages.manage');
  const { pageId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Revisions' }]} />
      <PageRevisionsScreen pageId={pageId} />
    </>
  );
}
