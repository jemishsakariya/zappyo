import type { JSX, ReactNode } from 'react';

import { AuthCard } from '@/components/layout/auth-card';

type AuthLayoutProps = {
  children: ReactNode;
};

/** The screens for people who are not signed in yet. */
export default function AuthLayout({ children }: AuthLayoutProps): JSX.Element {
  return <AuthCard>{children}</AuthCard>;
}
