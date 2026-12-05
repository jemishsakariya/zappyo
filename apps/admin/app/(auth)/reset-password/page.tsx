import type { Metadata } from 'next';
import type { JSX } from 'react';

import { ResetPasswordForm } from '@/features/auth';

export const metadata: Metadata = { title: 'Choose a password' };

type ResetPasswordPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** `/reset-password?token=…`: the link from a reset or invite email. */
export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps): Promise<JSX.Element> {
  const { token } = await searchParams;
  return (
    <>
      <h1 className="text-title-section">Choose a password</h1>
      <ResetPasswordForm token={typeof token === 'string' && token !== '' ? token : null} />
    </>
  );
}
