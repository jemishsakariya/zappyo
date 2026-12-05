import type { Metadata } from 'next';
import type { JSX } from 'react';

import { RolesScreen } from '@/features/admin-users';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Roles' };

/** `/system/roles`. */
export default async function RolesPage(): Promise<JSX.Element> {
  await requirePermission('admin-users.manage');
  return <RolesScreen />;
}
