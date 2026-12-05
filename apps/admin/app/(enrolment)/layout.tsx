import { redirect } from 'next/navigation';
import type { JSX, ReactNode } from 'react';

import { AuthCard } from '@/components/layout/auth-card';
import { safeNextPath } from '@/features/auth';
import { routes } from '@/lib/routes';
import { getAdminSession, requestedPath } from '@/services/session.server';

type EnrolmentLayoutProps = {
  children: ReactNode;
};

/** The checked `next` of `/two-factor/setup?next=…`. */
function nextOf(path: string): string | null {
  return safeNextPath(new URL(path, 'https://admin.invalid').searchParams.get('next'));
}

/**
 * Two-factor setup, outside the panel shell: the panel layout sends an admin without two-factor here, so
 * this page cannot sit inside it (that would loop). Only a session that is waiting for enrolment may stay;
 * an admin who already has two-factor is sent on (changing it is done from `/account`).
 */
export default async function EnrolmentLayout({
  children,
}: EnrolmentLayoutProps): Promise<JSX.Element> {
  const session = await getAdminSession();
  const next = nextOf(await requestedPath());
  if (session === null) {
    redirect(routes.login(next));
  }
  if (session.state === 'PENDING_TOTP') {
    redirect(routes.loginTwoFactor(next));
  }
  if (session.state === 'ACTIVE') {
    redirect(next ?? routes.dashboard());
  }
  return <AuthCard>{children}</AuthCard>;
}
