import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@zappyo/ui';

import { getSession, logout } from '@/services/player-auth.service';

import { resetSessionForTests, sessionSnapshot } from '../lib/session-store';
import { AccountPanel } from './account-panel';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/services/player-auth.service', () => ({
  getSession: vi.fn(),
  logout: vi.fn(),
  resendVerification: vi.fn(),
  updateAccount: vi.fn(),
  deleteAccount: vi.fn(),
}));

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

function renderPanel(): void {
  render(
    <ToastProvider>
      <AccountPanel />
    </ToastProvider>,
  );
}

describe('AccountPanel', () => {
  it('sends a visitor to log in, coming back to the account page', async () => {
    vi.mocked(getSession).mockResolvedValue({ player: null, csrfToken: null });
    renderPanel();
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login?next=%2Faccount');
    });
  });

  it('shows the player, asks to confirm the email, and logs out to the homepage', async () => {
    vi.mocked(getSession).mockResolvedValue({ player: PLAYER, csrfToken: 'token' });
    vi.mocked(logout).mockResolvedValue(undefined);
    renderPanel();

    expect(await screen.findByText('Logged in as')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Email me a new link' })).toBeTruthy();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }));
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/');
    });
    expect(sessionSnapshot().status).toBe('visitor');
    // Leaving is not a visitor arriving: the page does not send them to log in.
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('logs out on this page even when the API cannot be reached', async () => {
    vi.mocked(getSession).mockResolvedValue({ player: PLAYER, csrfToken: 'token' });
    vi.mocked(logout).mockRejectedValue(new Error('offline'));
    renderPanel();

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Log out' }));
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/');
    });
    expect(sessionSnapshot().status).toBe('visitor');
  });
});
