import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, VerifyEmail } from '@/features/account';
import { requireAccountsOpen, singleParam } from '@/lib/accounts';
import { robotsFor } from '@/lib/robots';

type VerifyEmailPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Metadata {
  return { title: 'Confirm your email', robots: robotsFor({ index: false, follow: false }) };
}

/** `/verify-email?token=…` (P3-FE-15), from the emailed link. */
export default async function VerifyEmailPage({
  searchParams,
}: VerifyEmailPageProps): Promise<JSX.Element> {
  await requireAccountsOpen();
  const { token } = await searchParams;
  return (
    <AccountCard title="Confirm your email">
      <VerifyEmail token={singleParam(token)} />
    </AccountCard>
  );
}
