import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, VerifyEmail } from '@/features/account';
import { requireAccountsOpen, singleParam } from '@/lib/accounts';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';

type VerifyEmailPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Confirm your email',
    description: 'Confirm the email address of your player account.',
    path: routes.verifyEmail(),
    follow: false,
  });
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
