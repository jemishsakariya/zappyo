import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { EditRoleScreen } from '@/features/admin-users';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Role' };

/** `/system/roles/[roleId]`. */
export default async function RolePage({
  params,
}: {
  params: Promise<{ roleId: string }>;
}): Promise<JSX.Element> {
  await requirePermission('admin-users.manage');
  const { roleId } = await params;
  return (
    <>
      <PageBreadcrumbs items={[{ label: 'Role' }]} />
      <EditRoleScreen roleId={roleId} />
    </>
  );
}
