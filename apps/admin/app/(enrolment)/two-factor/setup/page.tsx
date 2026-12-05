import type { Metadata } from 'next';
import type { JSX } from 'react';

import { TwoFactorSetupWizard, safeNextPath } from '@/features/auth';

export const metadata: Metadata = { title: 'Set up two-factor' };

type TwoFactorSetupPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** `/two-factor/setup`: first-time two-factor enrolment. `?next=` is checked like on `/login`. */
export default async function TwoFactorSetupPage({
  searchParams,
}: TwoFactorSetupPageProps): Promise<JSX.Element> {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="text-title-section">Set up two-factor</h1>
      <TwoFactorSetupWizard next={safeNextPath(next)} />
    </>
  );
}
