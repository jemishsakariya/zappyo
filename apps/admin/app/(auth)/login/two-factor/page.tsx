import type { Metadata } from 'next';
import type { JSX } from 'react';

import { TwoFactorChallengeForm, safeNextPath } from '@/features/auth';

export const metadata: Metadata = { title: 'Two-factor check' };

type TwoFactorPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** `/login/two-factor`: the second sign-in step. `?next=` is checked like on `/login`. */
export default async function TwoFactorPage({
  searchParams,
}: TwoFactorPageProps): Promise<JSX.Element> {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="text-title-section">Two-factor check</h1>
      <TwoFactorChallengeForm next={safeNextPath(next)} />
    </>
  );
}
