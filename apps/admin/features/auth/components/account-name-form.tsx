'use client';

import { UpdateMyProfileBodySchema, type UpdateMyProfileBody } from '@zappyo/validation';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';

import { AppForm, TextField, useAppForm } from '@/components/form';
import { useAdminSession } from '@/components/providers/session-provider';

import { useUpdateMyProfile } from '../api/auth.queries';

import { AccountSection } from './account-section';

/**
 * The admin's own name on My account. Others see it in the admin list and the audit log. After saving,
 * the panel reads the session again so the user menu shows the new name.
 */
export function AccountNameForm(): JSX.Element {
  const { admin } = useAdminSession();
  const router = useRouter();
  const update = useUpdateMyProfile();
  const form = useAppForm(UpdateMyProfileBodySchema, { displayName: admin.displayName });

  return (
    <AccountSection title="Your name">
      <AppForm
        form={form}
        label="Your name"
        saveLabel="Save name"
        savedMessage="Name saved"
        className="max-w-none gap-4"
        onSave={async (values) => {
          const saved = await update.mutateAsync(values);
          router.refresh();
          return saved;
        }}
      >
        <TextField<UpdateMyProfileBody>
          name="displayName"
          label="Name"
          required
          autoComplete="name"
          hint="Other admins see it in the admin list and the audit log."
        />
        <p className="text-body-sm text-mute">
          Email: <span className="text-ink">{admin.email}</span>. Ask an admin who manages accounts
          to change it.
        </p>
      </AppForm>
    </AccountSection>
  );
}
