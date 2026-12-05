import type { JSX, ReactNode } from 'react';

import { AuthCard } from '@/components/layout/auth-card';

type EnrolmentLayoutProps = {
  children: ReactNode;
};

/**
 * Two-factor setup, outside the panel shell: the panel layout sends an admin without two-factor here, so
 * this page cannot sit inside it (that would loop). P1-AD-08 adds this group's own session check.
 */
export default function EnrolmentLayout({ children }: EnrolmentLayoutProps): JSX.Element {
  return <AuthCard>{children}</AuthCard>;
}
