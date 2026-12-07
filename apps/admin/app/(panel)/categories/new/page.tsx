import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { NewCategoryScreen } from '@/features/categories';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'New category' };

/** `/categories/new`. */
export default async function NewCategoryPage(): Promise<JSX.Element> {
  await requirePermission('categories.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'New category' }]} />
      <NewCategoryScreen />
    </>
  );
}
