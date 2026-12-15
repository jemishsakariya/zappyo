import { afterEach, describe, expect, it, vi } from 'vitest';

import { csrfToken } from '@/services/csrf-token';
import { getSession } from '@/services/player-auth.service';

import {
  loadSession,
  playerChanged,
  resetSessionForTests,
  sessionSnapshot,
  signedIn,
  signedOut,
  subscribeToSession,
} from './session-store';

vi.mock('@/services/player-auth.service', () => ({ getSession: vi.fn() }));

const PLAYER = {
  id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
  email: 'ada@example.test',
  displayName: 'Ada',
  isEmailVerified: false,
  preferences: { theme: 'dark' as const },
};

afterEach(() => {
  resetSessionForTests();
  vi.resetAllMocks();
});

describe('session store', () => {
  it('asks the API once, keeps the player and the CSRF token in memory', async () => {
    vi.mocked(getSession).mockResolvedValue({ player: PLAYER, csrfToken: 'token-1' });
    expect(sessionSnapshot()).toEqual({ status: 'loading' });

    await Promise.all([loadSession(), loadSession()]);

    expect(getSession).toHaveBeenCalledTimes(1);
    expect(sessionSnapshot()).toEqual({ status: 'player', player: PLAYER });
    expect(csrfToken()).toBe('token-1');
  });

  it('treats a visitor, and an API that cannot answer, as signed out', async () => {
    vi.mocked(getSession).mockResolvedValue({ player: null, csrfToken: null });
    await loadSession();
    expect(sessionSnapshot()).toEqual({ status: 'visitor' });

    resetSessionForTests();
    vi.mocked(getSession).mockRejectedValue(new Error('offline'));
    await loadSession();
    expect(sessionSnapshot()).toEqual({ status: 'visitor' });
  });

  it('follows login, account changes and logout, and tells its listeners', () => {
    const listener = vi.fn();
    const stop = subscribeToSession(listener);

    signedIn(PLAYER, 'token-2');
    expect(csrfToken()).toBe('token-2');
    playerChanged({ ...PLAYER, displayName: 'Ada L.' });
    expect(sessionSnapshot()).toMatchObject({ player: { displayName: 'Ada L.' } });
    signedOut();
    expect(sessionSnapshot()).toEqual({ status: 'visitor' });
    expect(csrfToken()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
  });
});
