import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, ResetPasswordForm } from '@/features/account';
import { requireAccountsOpen, singleParam } from '@/lib/accounts';
import { robotsFor } from '@/lib/robots';

type ResetPasswordPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Metadata {
  return { title: 'Set a new password', robots: robotsFor({ index: false, follow: false }) };
}

/** `/reset-password?token=…` (P3-FE-15), from the emailed link. */
export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps): Promise<JSX.Element> {
  await requireAccountsOpen();
  const { token } = await searchParams;
  return (
    <AccountCard title="Set a new password">
      <ResetPasswordForm token={singleParam(token)} />
    </AccountCard>
  );
}
