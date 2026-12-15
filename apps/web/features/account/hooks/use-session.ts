'use client';

import { useEffect, useSyncExternalStore } from 'react';

import {
  loadSession,
  serverSessionSnapshot,
  sessionSnapshot,
  subscribeToSession,
  type SessionState,
} from '../lib/session-store';

/** Who is signed in in this tab; asks the API the first time any component needs it. */
export function useSession(): SessionState {
  const session = useSyncExternalStore(subscribeToSession, sessionSnapshot, serverSessionSnapshot);
  useEffect(() => {
    void loadSession();
  }, []);
  return session;
}

/**
 * Who is signed in, without asking the API: `loading` until something else on the page (the header's
 * account corner) has asked. For places that must not cause a session request on their own, such as the
 * game player when accounts are closed.
 */
export function useKnownSession(): SessionState {
  return useSyncExternalStore(subscribeToSession, sessionSnapshot, serverSessionSnapshot);
}
