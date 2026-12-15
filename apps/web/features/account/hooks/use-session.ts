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
