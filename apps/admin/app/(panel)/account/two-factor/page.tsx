import type { Metadata } from 'next';
import type { JSX } from 'react';

import { PageBreadcrumbs } from '@/components/layout/breadcrumbs';
import { PageHeader } from '@/components/layout/page-header';
import { TwoFactorSetupWizard } from '@/features/auth';
import { routes } from '@/lib/routes';
import { requireAdminSession } from '@/services/session.server';

export const metadata: Metadata = { title: 'Set up two-factor' };

/** `/account/two-factor`: turn two-factor on, or move it to a new phone (decision 0019). */
export default async function AccountTwoFactorPage(): Promise<JSX.Element> {
  await requireAdminSession();
  return (
    <div className="flex flex-col gap-6">
      <PageBreadcrumbs
        items={[{ label: 'My account', href: routes.account() }, { label: 'Set up two-factor' }]}
      />
      <PageHeader
        title="Set up two-factor"
        description="Each sign-in will also ask for a six-digit code from an authenticator app on your phone."
      />
      <div className="max-w-110 rounded-lg border border-line bg-surf p-5">
        <TwoFactorSetupWizard />
      </div>
    </div>
  );
}
