'use client';

import { PaginationQuerySchema, type Role } from '@zappyo/validation';
import { ShieldPlus } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { routes } from '@/lib/routes';

import { useDeleteRole, useRoles } from '../api/roles.queries';
import { deleteRoleQuestion } from '../lib/role-rules';
import { ROLE_COLUMNS } from './roles.columns';

/** Every role with its permission and admin counts; custom roles can be deleted from the row menu. */
export function RolesTable(): JSX.Element {
  const state = useUrlTableState(PaginationQuerySchema);
  const query = useRoles(state.params);
  const remove = useDeleteRole();

  function rowActions(role: Role): RowAction[] {
    const actions: RowAction[] = [{ label: 'Open', href: routes.role(role.id) }];
    if (!role.isSystem) {
      actions.push({
        label: 'Delete',
        destructive: true,
        confirm: deleteRoleQuestion(role),
        onSelect: async () => {
          await remove.mutateAsync(role.id);
          toast.success(`${role.name} deleted`);
        },
      });
    }
    return actions;
  }

  return (
    <DataTable
      label="Roles"
      subject="the roles"
      columns={ROLE_COLUMNS}
      query={query}
      state={state}
      getRowId={(role) => role.id}
      getRowLabel={(role) => role.name}
      rowActions={rowActions}
      emptyIcon={<ShieldPlus />}
      emptyTitle="No roles yet"
      emptyHint="Run the database seed to add the built-in roles, or create one."
      emptyAction={
        <Button asChild variant="accent">
          <Link href={routes.newRole()}>New role</Link>
        </Button>
      }
    />
  );
}
