import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AdminUsersScreen } from '@/features/admin-users';
import { requirePermission } from '@/lib/permissions.server';

export const metadata: Metadata = { title: 'Admin users' };

/** `/system/admin-users`. */
export default async function AdminUsersPage(): Promise<JSX.Element> {
  await requirePermission('admin-users.manage');
  return <AdminUsersScreen />;
}
