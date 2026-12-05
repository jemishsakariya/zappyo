import type { Metadata } from 'next';
import type { JSX } from 'react';

import { ForgotPasswordForm } from '@/features/auth';

export const metadata: Metadata = { title: 'Forgot your password' };

/** `/forgot-password`: ask for a reset link. */
export default function ForgotPasswordPage(): JSX.Element {
  return (
    <>
      <h1 className="text-title-section">Forgot your password?</h1>
      <ForgotPasswordForm />
    </>
  );
}
