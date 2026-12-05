'use client';

import type { AdminCurrentSession } from '@zappyo/validation';
import { createContext, use, useEffect, type JSX, type ReactNode } from 'react';

import { apiClient } from '@/services/api-client';

const SessionContext = createContext<AdminCurrentSession | null>(null);

type SessionProviderProps = {
  /** The session the panel layout loaded from the API on the server. */
  session: AdminCurrentSession;
  children: ReactNode;
};

/**
 * Gives client components the signed-in admin: name, roles, permissions and the CSRF token
 * (kyp/adminpanel/roles-and-permissions.md section 2). Roles changed while signed in apply on the next
 * page load, when the layout loads the session again.
 */
export function SessionProvider({ session, children }: SessionProviderProps): JSX.Element {
  useEffect(() => {
    apiClient.setCsrfToken(session.csrfToken);
  }, [session.csrfToken]);

  // A page the browser restores from its back-forward cache would show panel data without asking the
  // server, for example after sign-out and Back. Load it again so the guards run.
  useEffect(() => {
    function onPageShow(event: PageTransitionEvent): void {
      if (event.persisted) {
        window.location.reload();
      }
    }
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  return <SessionContext value={session}>{children}</SessionContext>;
}

/** The signed-in admin. Only inside the panel, under `SessionProvider`. */
export function useAdminSession(): AdminCurrentSession {
  const session = use(SessionContext);
  if (session === null) {
    throw new Error('useAdminSession must be used inside the SessionProvider of the panel layout.');
  }
  return session;
}
