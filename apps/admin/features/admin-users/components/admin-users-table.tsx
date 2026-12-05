'use client';

import { ListAdminUsersQuerySchema, type AdminUser } from '@zappyo/validation';
import { UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { useAdminSession } from '@/components/providers/session-provider';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { routes } from '@/lib/routes';

import { useAdminUserAction, useAdminUsers } from '../api/admin-users.queries';
import { adminUserActionsFor } from '../lib/admin-user-actions';
import { ADMIN_USER_COLUMNS } from './admin-users.columns';

/** Every admin account, searchable and filtered by status, with Open and Disable/Enable per row. */
export function AdminUsersTable(): JSX.Element {
  const state = useUrlTableState(ListAdminUsersQuerySchema);
  const query = useAdminUsers(state.params);
  const { admin: me } = useAdminSession();
  const runAction = useAdminUserAction();

  function rowActions(admin: AdminUser): RowAction[] {
    const quick = adminUserActionsFor(admin, admin.id === me.id).filter(
      (spec) => spec.action === 'disable' || spec.action === 'enable',
    );
    return [
      { label: 'Open', href: routes.adminUser(admin.id) },
      ...quick.map((spec) => ({
        label: spec.label,
        destructive: spec.destructive,
        confirm: spec.confirm,
        onSelect: async () => {
          await runAction.mutateAsync({ adminUserId: admin.id, action: spec.action });
          toast.success(spec.doneMessage);
        },
      })),
    ];
  }

  return (
    <DataTable
      label="Admin users"
      subject="the admin users"
      columns={ADMIN_USER_COLUMNS}
      query={query}
      state={state}
      getRowId={(admin) => admin.id}
      getRowLabel={(admin) => admin.displayName}
      searchLabel="Search by name or email"
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: [
            { value: 'active', label: 'Active' },
            { value: 'disabled', label: 'Disabled' },
          ],
        },
      ]}
      rowActions={rowActions}
      emptyIcon={<Users />}
      emptyTitle="No other admins yet"
      emptyHint="Invite the people who will run Zappyo with you."
      emptyAction={
        <Button asChild variant="accent">
          <Link href={routes.newAdminUser()}>
            <UserPlus aria-hidden="true" />
            Invite an admin
          </Link>
        </Button>
      }
    />
  );
}
