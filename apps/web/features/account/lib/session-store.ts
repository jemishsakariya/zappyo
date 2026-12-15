import type { Player } from '@zappyo/validation';

import { setCsrfToken } from '@/services/csrf-token';
import { getSession } from '@/services/player-auth.service';

import { startLibrarySync, stopLibrarySync } from './library-sync';

/*
 * Who is signed in in this tab, kept in memory only (P3-FE-15). The session itself is the API's `HttpOnly`
 * cookie, which the page cannot read, so the page asks `GET /v1/auth/session` once and then follows
 * login, logout and account changes made here. The CSRF token goes to `services/csrf-token.ts`. Each
 * change also starts or stops keeping the device's favorites and recently played in step with the account
 * (`library-sync.ts`, FE-0026).
 */

export type SessionState =
  { status: 'loading' } | { status: 'visitor' } | { status: 'player'; player: Player };

const LOADING: SessionState = { status: 'loading' };
const VISITOR: SessionState = { status: 'visitor' };

let state: SessionState = LOADING;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setState(next: SessionState): void {
  state = next;
  for (const listener of listeners) {
    listener();
  }
}

export function sessionSnapshot(): SessionState {
  return state;
}

/** On the server nobody is known yet: the page asks in the browser. */
export function serverSessionSnapshot(): SessionState {
  return LOADING;
}

export function subscribeToSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Asks the API who is signed in, once per page load. When the API cannot answer, the tab treats the
 * visitor as signed out: every page still works, and logging in asks again.
 */
export function loadSession(): Promise<void> {
  loading ??= getSession().then(
    (session) => {
      setCsrfToken(session.csrfToken);
      if (session.player === null) {
        setState(VISITOR);
        return;
      }
      setState({ status: 'player', player: session.player });
      void startLibrarySync(session.player, { merge: false });
    },
    () => {
      setState(VISITOR);
    },
  );
  return loading;
}

/** After login: the player and the new session's CSRF token. */
export function signedIn(player: Player, csrfToken: string): void {
  setCsrfToken(csrfToken);
  setState({ status: 'player', player });
  // The device's lists join the account's.
  void startLibrarySync(player, { merge: true });
}

/** After logout or account deletion. */
export function signedOut(): void {
  setCsrfToken(null);
  setState(VISITOR);
  stopLibrarySync();
}

/** After the player changed their name or preferences. */
export function playerChanged(player: Player): void {
  const wasVerified = state.status === 'player' && state.player.isEmailVerified;
  setState({ status: 'player', player });
  // A confirmed email opens the account's favorites: the device's join them.
  if (player.isEmailVerified && !wasVerified) {
    void startLibrarySync(player, { merge: true });
  }
}

/** Forgets everything, as a new page load would. For tests. */
export function resetSessionForTests(): void {
  loading = null;
  setCsrfToken(null);
  state = LOADING;
}
