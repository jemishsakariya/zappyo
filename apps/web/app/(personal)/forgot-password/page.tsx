import type { Metadata } from 'next';
import type { JSX } from 'react';

import { AccountCard, ForgotPasswordForm } from '@/features/account';
import { requireAccountsOpen } from '@/lib/accounts';
import { robotsFor } from '@/lib/robots';

/** Never indexed. Read per request: `next build` runs without the environment. */
export function generateMetadata(): Metadata {
  return { title: 'Forgot your password?', robots: robotsFor({ index: false, follow: false }) };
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
