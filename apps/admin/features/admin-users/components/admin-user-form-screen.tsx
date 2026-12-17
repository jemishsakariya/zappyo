'use client';

import type { JSX } from 'react';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { FormSkeleton, LoadingRegion, PageHeaderSkeleton } from '@/components/feedback/skeletons';
import { PageHeader } from '@/components/layout/page-header';
import { useAdminSession } from '@/components/providers/session-provider';
import { StatusBadge } from '@/components/status-badge';
import { isApiError } from '@/services/api-error';

import { useAdminUser } from '../api/admin-users.queries';
import { AdminUserActions } from './admin-user-actions';
import { AdminUserForm } from './admin-user-form';

/** `/system/admin-users/new`. */
export function NewAdminUserScreen(): JSX.Element {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Invite an admin"
        description="They get an email with a link to set their password, then sign in."
      />
      <AdminUserForm mode="create" />
    </div>
  );
}

/** `/system/admin-users/[adminUserId]`: the details form and the account actions. */
export function EditAdminUserScreen({ adminUserId }: { adminUserId: string }): JSX.Element {
  const query = useAdminUser(adminUserId);
  const { admin: me } = useAdminSession();

  if (query.isPending) {
    return (
      <LoadingRegion label="Loading the admin">
        <PageHeaderSkeleton />
        <FormSkeleton fields={3} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    // A malformed id in the address is refused as invalid: for the admin it is the same missing page.
    if (isApiError(query.error, 'NOT_FOUND') || isApiError(query.error, 'VALIDATION_ERROR')) {
      return (
        <PageHeader
          title="This admin does not exist"
          description="The account may have been removed. Go back to the admin users list."
        />
      );
    }
    return (
      <LoadErrorState
        subject="this admin"
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={1}
      />
    );
  }

  const admin = query.data;
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={admin.displayName}
        description={admin.email}
        status={<StatusBadge kind="adminUser" status={admin.status} />}
      />
      {/* A new key when someone else's save arrives through a refetch is not wanted: the form keeps
          the version it loaded and the stale-update dialog handles the rest. */}
      <AdminUserForm mode="edit" admin={admin} />
      <AdminUserActions admin={admin} isSelf={admin.id === me.id} />
    </div>
  );
}
