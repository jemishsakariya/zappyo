import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, ForgotPasswordForm } from '@/features/account';
import { requireAccountsOpen } from '@/lib/accounts';
import { unindexedPageMetadata } from '@/features/seo';
import { routes } from '@/lib/routes';

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Promise<Metadata> {
  return unindexedPageMetadata({
    title: 'Forgot your password?',
    description: 'Ask for a link to set a new password for your player account.',
    path: routes.forgotPassword(),
    follow: false,
  });
}

/** `/forgot-password` (P3-FE-15). */
export default async function ForgotPasswordPage(): Promise<JSX.Element> {
  await requireAccountsOpen();
  return (
    <AccountCard
      title="Forgot your password?"
      intro="Enter your email and we will send you a link to set a new one."
    >
      <ForgotPasswordForm />
    </AccountCard>
  );
}
