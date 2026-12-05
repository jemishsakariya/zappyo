'use client';

import { CreateRoleBodySchema, type Role } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type JSX } from 'react';
import type { z } from 'zod';

import {
  AppForm,
  conflictAsFieldError,
  FormSection,
  TextareaField,
  TextField,
  useAppForm,
} from '@/components/form';
import { useAdminSession } from '@/components/providers/session-provider';
import { routes } from '@/lib/routes';

import { useCreateRole, useFetchLatestRole, useUpdateRole } from '../api/roles.queries';
import { lockedPermissions } from '../lib/permission-groups';
import { PermissionMatrixField } from './permission-matrix';

type RoleValues = z.input<typeof CreateRoleBodySchema>;

const EMPTY: RoleValues = { name: '', description: '', permissions: [] };
const FIELD_LABELS = { name: 'Name', description: 'Description', permissions: 'Permissions' };

function valuesOf(role: Role): RoleValues {
  return { name: role.name, description: role.description, permissions: role.permissions };
}

type RoleFormProps = { mode: 'create' } | { mode: 'edit'; role: Role };

/**
 * Create a custom role, or change a role's name, description and permissions. Permissions the editor
 * does not hold are locked in the matrix (the API would refuse them).
 */
export function RoleForm(props: RoleFormProps): JSX.Element {
  const router = useRouter();
  const { permissions: held } = useAdminSession();
  const locked = useMemo(() => lockedPermissions(held), [held]);
  const loaded = props.mode === 'edit' ? props.role : null;
  const form = useAppForm(CreateRoleBodySchema, loaded === null ? EMPTY : valuesOf(loaded));
  const [loadedUpdatedAt, setLoadedUpdatedAt] = useState(loaded?.updatedAt ?? null);
  const create = useCreateRole();
  const update = useUpdateRole(loaded?.id ?? '');
  const fetchLatest = useFetchLatestRole();

  async function save(values: z.output<typeof CreateRoleBodySchema>) {
    try {
      if (loaded === null || loadedUpdatedAt === null) {
        const created = await create.mutateAsync(values);
        router.push(routes.role(created.id));
        return undefined;
      }
      const saved = await update.mutateAsync({ ...values, updatedAt: loadedUpdatedAt });
      setLoadedUpdatedAt(saved.updatedAt);
      return valuesOf(saved);
    } catch (error) {
      throw conflictAsFieldError(error, 'name');
    }
  }

  return (
    <AppForm
      form={form}
      label={loaded === null ? 'New role' : 'Role'}
      onSave={save}
      saveLabel={loaded === null ? 'Create role' : 'Save'}
      savedMessage={loaded === null ? 'Role created' : 'Role saved'}
      fieldLabels={FIELD_LABELS}
      onCancel={() => {
        router.push(routes.roles());
      }}
      onReloadLatest={
        loaded === null
          ? undefined
          : async () => {
              const latest = await fetchLatest(loaded.id);
              if (latest === null) {
                router.push(routes.roles());
                return;
              }
              setLoadedUpdatedAt(latest.updatedAt);
              form.reset(valuesOf(latest));
            }
      }
    >
      <FormSection title="Details">
        <TextField<RoleValues> name="name" label="Name" required autoComplete="off" />
        <TextareaField<RoleValues>
          name="description"
          label="Description"
          rows={2}
          hint="Who this role is for, in one sentence."
        />
      </FormSection>
      <FormSection
        title="Permissions"
        description="What admins with this role may see and change. Admins with several roles get every permission of each."
      >
        <PermissionMatrixField locked={locked} />
      </FormSection>
    </AppForm>
  );
}
