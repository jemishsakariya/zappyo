import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, AccountPanel } from '@/features/account';
import { requireAccountsOpen } from '@/lib/accounts';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Your account',
    description: 'Your player account: your name, email and password.',
    path: routes.account(),
    follow: false,
  });
}

/** `/account` (P3-FE-15): the player is known only in the browser, which sends a visitor to log in. */
export default async function AccountPage(): Promise<JSX.Element> {
  await requireAccountsOpen();
  return (
    <AccountCard title="Your account">
      <AccountPanel />
    </AccountCard>
  );
}
