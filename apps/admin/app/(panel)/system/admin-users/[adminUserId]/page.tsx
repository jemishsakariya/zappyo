import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { EditAdminUserScreen } from '@/features/admin-users';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Admin user' };

/** `/system/admin-users/[adminUserId]`. */
export default async function AdminUserPage({
  params,
}: {
  params: Promise<{ adminUserId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('admin-users.manage');
  const { adminUserId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Admin user' }]} />
      <EditAdminUserScreen adminUserId={adminUserId} />
    </>
  );
}
