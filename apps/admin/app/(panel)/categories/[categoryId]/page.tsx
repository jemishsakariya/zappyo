import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { EditCategoryScreen } from '@/features/categories';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Category' };

/** `/categories/[categoryId]`. */
export default async function CategoryPage({
  params,
}: {
  params: Promise<{ categoryId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('categories.manage');
  const { categoryId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Category' }]} />
      <EditCategoryScreen categoryId={categoryId} />
    </>
  );
}
