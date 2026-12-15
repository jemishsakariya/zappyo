import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getSession } from '@/services/player-auth.service';

import { resetSessionForTests, signedIn, signedOut } from '../lib/session-store';
import { AccountButton } from './account-button';

vi.mock('@/services/player-auth.service', () => ({ getSession: vi.fn() }));

afterEach(() => {
  resetSessionForTests();
  vi.resetAllMocks();
});

describe('AccountButton', () => {
  it('keeps its corner while asking, then shows "Log in" or the player', async () => {
    let answer: (value: { player: null; csrfToken: null }) => void = () => undefined;
    vi.mocked(getSession).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    render(<AccountButton />);
    const corner = screen.getByTestId('account-corner');
    expect(corner.className).toContain('w-20');
    expect(screen.queryByRole('link')).toBeNull();

    await act(async () => {
      answer({ player: null, csrfToken: null });
      await Promise.resolve();
    });
    expect(screen.getByRole('link', { name: 'Log in' }).getAttribute('href')).toBe('/login');

    act(() => {
      signedIn(
        {
          id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
          email: 'ada@example.test',
          displayName: 'ada',
          isEmailVerified: true,
          preferences: { theme: 'dark' },
        },
        'token-1',
      );
    });
    const account = screen.getByRole('link', { name: 'Your account (ada)' });
    expect(account.getAttribute('href')).toBe('/account');
    expect(account.textContent).toBe('A');

    act(() => {
      signedOut();
    });
    expect(screen.getByRole('link', { name: 'Log in' })).toBeTruthy();
  });
});
