import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, AccountPanel } from '@/features/account';
import { requireAccountsOpen } from '@/lib/accounts';
import { robotsFor } from '@/lib/robots';

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Metadata {
  return { title: 'Your account', robots: robotsFor({ index: false, follow: false }) };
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
