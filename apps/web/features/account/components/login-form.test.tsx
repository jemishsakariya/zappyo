import { render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiUnauthenticatedError } from '@/services/api-errors';
import { csrfToken } from '@/services/csrf-token';
import { login } from '@/services/player-auth.service';

import { resetSessionForTests, sessionSnapshot } from '../lib/session-store';
import { LoginForm } from './login-form';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/services/player-auth.service', () => ({ login: vi.fn() }));

const PLAYER = {
  id: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
  email: 'ada@example.test',
  displayName: 'Ada',
  isEmailVerified: true,
  preferences: { theme: 'light' as const },
};

afterEach(() => {
  resetSessionForTests();
  vi.resetAllMocks();
  document.documentElement.dataset.theme = 'dark';
  window.localStorage.clear();
});

async function fillIn(email: string, password: string): Promise<void> {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Log in' }));
}

describe('LoginForm', () => {
  it('shows what is missing and sends nothing', async () => {
    render(<LoginForm next={null} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByText('Must be a valid email address.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(login).not.toHaveBeenCalled();
  });

  it('disables the button while sending, then signs in, takes the player’s theme and goes on', async () => {
    let finish: (value: { player: typeof PLAYER; csrfToken: string }) => void = () => undefined;
    vi.mocked(login).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<LoginForm next="/favorites" />);
    await fillIn('Ada@Example.test', 'correct horse');

    const sending = screen.getByRole('button', { name: 'Logging in…' });
    expect(sending.hasAttribute('disabled')).toBe(true);
    expect(login).toHaveBeenCalledWith({ email: 'ada@example.test', password: 'correct horse' });

    finish({ player: PLAYER, csrfToken: 'token-1' });
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/favorites');
    });
    expect(sessionSnapshot()).toEqual({ status: 'player', player: PLAYER });
    expect(csrfToken()).toBe('token-1');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('gives one message for a wrong email or password', async () => {
    vi.mocked(login).mockRejectedValue(
      new ApiUnauthenticatedError({
        status: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'x',
        requestId: null,
        details: null,
        retryAfterSeconds: null,
      }),
    );
    render(<LoginForm next={null} />);
    await fillIn('ada@example.test', 'wrong password');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The email or password is not right.',
    );
    expect(replace).not.toHaveBeenCalled();
  });
});
