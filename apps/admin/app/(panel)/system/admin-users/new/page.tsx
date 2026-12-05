import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { NewAdminUserScreen } from '@/features/admin-users';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Invite an admin' };

/** `/system/admin-users/new`. */
export default async function NewAdminUserPage(): Promise<JSX.Element> {
  await requirePermission('admin-users.manage');
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Invite an admin' }]} />
      <NewAdminUserScreen />
    </>
  );
}
