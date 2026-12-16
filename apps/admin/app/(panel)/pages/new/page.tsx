import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { NewPageScreen } from '@/features/pages';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'New page' };

/** `/pages/new`. */
export default async function NewPagePage(): Promise<JSX.Element> {
  await requirePermission('pages.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'New page' }]} />
      <NewPageScreen />
    </>
  );
}
