import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PageHeader } from '@/components/layout/page-header';
import { TwoFactorSettings } from '@/features/auth';
import { requireAdminSession } from '@/services/session.server';

export const metadata: Metadata = { title: 'My account' };

/**
 * `/account`: the signed-in admin's own settings. Two-factor is here now (decision 0019); name, password
 * and sessions come with P1-AD-19.
 */
export default async function AccountPage(): Promise<JSX.Element> {
  const session = await requireAdminSession();
  return (
    <div className="flex flex-col gap-6">
      <PageBreadcrumbs items={[{ label: 'My account' }]} />
      <PageHeader title="My account" description={session.admin.email} />
      <TwoFactorSettings />
    </div>
  );
}
