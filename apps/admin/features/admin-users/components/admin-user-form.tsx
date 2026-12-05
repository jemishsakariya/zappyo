'use client';

import { CreateAdminUserBodySchema, type AdminUser } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import type { z } from 'zod';

import { Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { AppForm, FormSection, MultiSelectField, TextField, useAppForm } from '@/components/form';
import { routes } from '@/lib/routes';
import { ApiError, isApiError } from '@/services/api-error';

import {
  useCreateAdminUser,
  useFetchLatestAdminUser,
  useRoleOptions,
  useUpdateAdminUser,
} from '../api/admin-users.queries';

/** The fields of the form: the create body. Editing sends the name and roles of it (decision 0006). */
type AdminUserValues = z.input<typeof CreateAdminUserBodySchema>;

const FIELD_LABELS = { displayName: 'Name', email: 'Email', roleIds: 'Roles' };

function valuesOf(admin: AdminUser): AdminUserValues {
  return {
    displayName: admin.displayName,
    email: admin.email,
    roleIds: admin.roles.map((role) => role.id),
  };
}

const EMPTY: AdminUserValues = { displayName: '', email: '', roleIds: [] };

/**
 * The API answers a taken email with `409 ALREADY_EXISTS`. It belongs on the email field, so it is passed
 * on as a field error the form places there.
 */
function emailTakenAsFieldError(error: unknown): unknown {
  if (!isApiError(error, 'ALREADY_EXISTS')) {
    return error;
  }
  return new ApiError({
    status: error.status,
    code: 'VALIDATION_ERROR',
    message: error.message,
    requestId: error.requestId,
    details: [{ path: 'body.email', message: error.message }],
  });
}

/** The role checkboxes, once the roles are loaded. */
function RoleField(): JSX.Element {
  const roles = useRoleOptions();
  if (roles.isPending) {
    return (
      <div role="status" aria-label="Loading the roles" className="flex flex-col gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-6 w-48" />
      </div>
    );
  }
  if (roles.isError) {
    return (
      <LoadErrorState
        subject="the roles"
        error={roles.error}
        onRetry={() => void roles.refetch()}
      />
    );
  }
  return (
    <MultiSelectField<AdminUserValues>
      name="roleIds"
      label="Roles"
      required
      hint="What this admin may see and change. Roles are set up on the Roles screen."
      options={roles.data.map((role) => ({ value: role.id, label: role.name }))}
    />
  );
}

type AdminUserFormProps = { mode: 'create' } | { mode: 'edit'; admin: AdminUser };

/**
 * Invite an admin, or change an admin's name and roles (kyp/adminpanel/screens.md, admin users). The
 * email cannot change after the invite: it is how the admin signs in.
 */
export function AdminUserForm(props: AdminUserFormProps): JSX.Element {
  const router = useRouter();
  const loaded = props.mode === 'edit' ? props.admin : null;
  const form = useAppForm(CreateAdminUserBodySchema, loaded === null ? EMPTY : valuesOf(loaded));
  // The version this form started from: a newer one saved by someone else makes the save stale.
  const [loadedUpdatedAt, setLoadedUpdatedAt] = useState(loaded?.updatedAt ?? null);
  const create = useCreateAdminUser();
  const update = useUpdateAdminUser(loaded?.id ?? '');
  const fetchLatest = useFetchLatestAdminUser();

  async function save(values: z.output<typeof CreateAdminUserBodySchema>) {
    if (loaded === null || loadedUpdatedAt === null) {
      const created = await create.mutateAsync(values).catch((error: unknown) => {
        throw emailTakenAsFieldError(error);
      });
      router.push(routes.adminUser(created.id));
      return undefined;
    }
    const saved = await update.mutateAsync({
      displayName: values.displayName,
      roleIds: values.roleIds,
      updatedAt: loadedUpdatedAt,
    });
    setLoadedUpdatedAt(saved.updatedAt);
    return valuesOf(saved);
  }

  return (
    <AppForm
      form={form}
      label={loaded === null ? 'Invite an admin' : 'Admin details'}
      onSave={save}
      saveLabel={loaded === null ? 'Send invite' : 'Save'}
      savedMessage={loaded === null ? 'Invite sent' : 'Admin saved'}
      fieldLabels={FIELD_LABELS}
      onCancel={() => {
        router.push(routes.adminUsers());
      }}
      onReloadLatest={
        loaded === null
          ? undefined
          : async () => {
              const latest = await fetchLatest(loaded.id);
              setLoadedUpdatedAt(latest.updatedAt);
              form.reset(valuesOf(latest));
            }
      }
    >
      <FormSection
        title="Details"
        description={
          loaded === null
            ? 'We email them a link to set a password. The link works for 72 hours.'
            : undefined
        }
      >
        <TextField<AdminUserValues> name="displayName" label="Name" required autoComplete="off" />
        <TextField<AdminUserValues>
          name="email"
          label="Email"
          type="email"
          required
          autoComplete="off"
          readOnly={loaded !== null}
          hint={loaded === null ? undefined : 'The email they sign in with cannot change.'}
        />
      </FormSection>
      <FormSection title="Roles">
        <RoleField />
      </FormSection>
    </AppForm>
  );
}
