import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { EditPageScreen } from '@/features/pages';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Page' };

/** `/pages/[pageId]`. */
export default async function PagePage({
  params,
}: {
  params: Promise<{ pageId: string }>;
}): Promise<JSX.Element> {
  // An SEO Manager opens it read only, to change its SEO fields (decision 0025 point 3).
  await requirePermission({ anyOf: ['pages.manage', 'seo.manage'] });
  const { pageId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Page' }]} />
      <EditPageScreen pageId={pageId} />
    </>
  );
}
