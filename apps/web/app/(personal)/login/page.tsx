import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, LoginForm, safeNextPath } from '@/features/account';
import { requireAccountsOpen } from '@/lib/accounts';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Log in',
    description: 'Log in to keep your favorites and game progress on every device.',
    path: routes.login(),
    follow: false,
  });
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
