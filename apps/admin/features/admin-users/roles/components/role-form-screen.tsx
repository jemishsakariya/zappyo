'use client';

import { PERMISSION_KEYS } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';

import { Button } from '@zappyo/ui';

import { ConfirmDialog } from '@/components/feedback/confirm-dialog';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { routes } from '@/lib/routes';

import { useDeleteRole, useRole } from '../api/roles.queries';
import { deleteRoleQuestion, isLockedRole } from '../lib/role-rules';
import { BuiltInTag } from './built-in-tag';
import { PermissionMatrix } from './permission-matrix';
import { RoleForm } from './role-form';

/** `/system/roles/new`. */
export function NewRoleScreen(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="New role" description="Choose a name and the permissions it gives." />
      <RoleForm mode="create" />
    </div>
  );
}

/** `/system/roles/[roleId]`: the role editor; the Super Admin role is shown, not edited. */
export function EditRoleScreen({ roleId }: { roleId: string }): JSX.Element {
  const router = useRouter();
  const query = useRole(roleId);
  const remove = useDeleteRole();

  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the role">
        <PageHeaderSkeleton />
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    return (
      <LoadErrorState
        subject="this role"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={1}
      />
    );
  }
  const role = query.data;
  if (role === null) {
    return (
      <PageHeader
        title="This role does not exist"
        description="It may have been deleted. Go back to the roles list."
      />
    );
  }

  const header = (
    <PageHeader
      title={role.name}
      description={role.description}
      status={role.isSystem ? <BuiltInTag /> : undefined}
      actions={
        role.isSystem ? undefined : (
          <ConfirmDialog
            trigger={
              <Button size="sm" className="text-danger">
                Delete role
              </Button>
            }
            {...deleteRoleQuestion(role)}
            tone="danger"
            onConfirm={async () => {
              await remove.mutateAsync(role.id);
              toast.success(`${role.name} deleted`);
              router.push(routes.roles());
            }}
          />
        )
      }
    />
  );

  if (isLockedRole(role)) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <p className="max-w-220 text-body-sm text-mute">
          The Super Admin role always holds every permission, including ones added later. It cannot
          be changed.
        </p>
        <div className="max-w-220">
          <PermissionMatrix value={PERMISSION_KEYS} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {header}
      <RoleForm mode="edit" role={role} />
    </div>
  );
}
