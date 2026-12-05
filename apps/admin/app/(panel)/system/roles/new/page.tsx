import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { NewRoleScreen } from '@/features/admin-users';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'New role' };

/** `/system/roles/new`. */
export default async function NewRolePage(): Promise<JSX.Element> {
  await requirePermission('admin-users.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'New role' }]} />
      <NewRoleScreen />
    </>
  );
}
