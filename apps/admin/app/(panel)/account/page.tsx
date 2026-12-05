import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PageHeader } from '@/components/layout/page-header';
import {
  AccountNameForm,
  ChangePasswordForm,
  MySessionsList,
  TwoFactorSettings,
} from '@/features/auth';
import { requireAdminSession } from '@/services/session.server';

export const metadata: Metadata = { title: 'My account' };

/**
 * `/account`: the signed-in admin's own settings: name, password, two-factor (decision 0019) and where
 * they are signed in. Every signed-in admin may open it.
 */
export default async function AccountPage(): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return (
    <div className="flex flex-col gap-6">
      <PageBreadcrumbs items={[{ label: 'My account' }]} />
      <PageHeader title="My account" description={session.admin.email} />
      <AccountNameForm />
      <ChangePasswordForm />
      <TwoFactorSettings />
      <MySessionsList />
    </div>
  );
}
