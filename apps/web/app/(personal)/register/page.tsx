import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, RegisterForm } from '@/features/account';
import { requireAccountsOpen } from '@/lib/accounts';
import { getConfig } from '@/lib/config';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Create an account',
    description:
      'Create a free player account to keep your favorites and progress on every device.',
    path: routes.register(),
    follow: false,
  });
}

/** `/register` (P3-FE-15). */
export default async function RegisterPage(): Promise<JSX.Element> {
  await requireAccountsOpen();
  return (
    <AccountCard
      title="Create an account"
      intro="Free. Save your favorite games and pick up where you left off on any device."
    >
      <RegisterForm botCheckSiteKey={getConfig().botCheckSiteKey} />
    </AccountCard>
  );
}
