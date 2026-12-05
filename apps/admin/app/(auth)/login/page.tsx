import type { Metadata } from 'next';
import type { JSX } from 'react';

import { LoginForm, safeNextPath } from '@/features/auth';

export const metadata: Metadata = { title: 'Sign in' };

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** `/login`: email and password. `?next=` names the page to return to; only internal paths count. */
export default async function LoginPage({ searchParams }: LoginPageProps): Promise<JSX.Element> {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="text-title-section">Sign in</h1>
      <LoginForm next={safeNextPath(next)} />
    </>
  );
}
