import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, LoginForm, safeNextPath } from '@/features/account';
import { requireAccountsOpen } from '@/lib/accounts';
import { robotsFor } from '@/lib/robots';

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Metadata {
  return { title: 'Log in', robots: robotsFor({ index: false, follow: false }) };
}

/**
 * `/login` (P3-FE-15). `next` is the page to return to: only a path on this site is kept, so a link from
 * elsewhere cannot use the form to send a player to another site.
 */
export default async function LoginPage({ searchParams }: LoginPageProps): Promise<JSX.Element> {
  await requireAccountsOpen();
  const { next } = await searchParams;
  return (
    <AccountCard title="Log in" intro="Keep your favorites and progress on every device.">
      <LoginForm next={safeNextPath(next)} />
    </AccountCard>
  );
}
