'use client';

import { useEffect, useState, type JSX } from 'react';

import { useAdminSession } from '@/components/providers/session-provider';
import { apiClient } from '@/services/api-client';

import { IdleWarningDialog } from './idle-warning-dialog';
import { SignInAgainDialog } from './sign-in-again-dialog';

/**
 * The end of a session, inside the panel: the idle warning before it, and the Sign in again dialog after
 * it. Every `401 UNAUTHENTICATED` from the API client opens the one dialog; several at once open it once.
 */
export function SessionExpiry(): JSX.Element {
  const session = useAdminSession();
  const [signInOpen, setSignInOpen] = useState(false);

  useEffect(
    () =>
      apiClient.onUnauthenticated(() => {
        setSignInOpen(true);
      }),
    [],
  );

  return (
    <>
      <IdleWarningDialog idleTimeoutSeconds={session.idleTimeoutSeconds} paused={signInOpen} />
      <SignInAgainDialog
        open={signInOpen}
        email={session.admin.email}
        onSignedIn={() => {
          setSignInOpen(false);
        }}
      />
    </>
  );
}
