import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';

import LoginPage from '@/app/(auth)/login/page';

import { LoginForm } from './login-form';

const { push, replace, send, refreshCsrfToken } = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  send: vi.fn(),
  refreshCsrfToken: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));
vi.mock('@/services/api-client', () => ({ apiClient: { send, refreshCsrfToken } }));

function apiError(status: number, code: ApiError['code'], retryAfterSeconds?: number): ApiError {
  return new ApiError({
    status,
    code,
    message: 'internal words',
    requestId: 'r',
    retryAfterSeconds: retryAfterSeconds ?? null,
  });
}

async function signIn(email = 'ada@zappyo.games', password = 'correct horse'): Promise<void> {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  send.mockReset();
  refreshCsrfToken.mockResolvedValue(undefined);
});

describe('LoginForm', () => {
  it('goes to the two-factor step with the page to return to', async () => {
    send.mockResolvedValue({ next: 'VERIFY_TOTP' });
    render(<LoginForm next="/system/admin-users" />);
    await signIn();
    expect(send).toHaveBeenCalledWith('POST', '/auth/login', expect.anything(), {
      body: { email: 'ada@zappyo.games', password: 'correct horse' },
    });
    expect(refreshCsrfToken).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/login/two-factor?next=%2Fsystem%2Fadmin-users');
  });

  it('opens the page to return to at once when two-factor is off', async () => {
    send.mockResolvedValue({ next: 'SIGNED_IN' });
    render(<LoginForm next="/system/admin-users" />);
    await signIn();
    expect(refreshCsrfToken).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/system/admin-users');
    expect(push).not.toHaveBeenCalled();
  });

  it('opens the dashboard when two-factor is off and there is no page to return to', async () => {
    send.mockResolvedValue({ next: 'SIGNED_IN' });
    render(<LoginForm next={null} />);
    await signIn();
    expect(replace).toHaveBeenCalledWith('/');
  });

  it.each([
    [apiError(401, 'INVALID_CREDENTIALS'), 'Email or password is incorrect.'],
    [apiError(429, 'RATE_LIMITED', 900), 'Too many attempts. Try again in 15 minutes.'],
    [apiError(500, 'INTERNAL_ERROR'), 'We could not sign you in. Please try again.'],
  ])('shows the right message when sign-in fails (%s)', async (error, message) => {
    send.mockRejectedValue(error);
    render(<LoginForm next={null} />);
    await signIn();
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', message);
    expect(push).not.toHaveBeenCalled();
  });

  it('checks the fields before sending', async () => {
    render(<LoginForm next={null} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your password.')).toBeDefined();
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(send).not.toHaveBeenCalled();
  });

  it('disables the button while signing in, so it cannot be sent twice', async () => {
    let finish: (value: { next: 'VERIFY_TOTP' }) => void = () => undefined;
    send.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<LoginForm next={null} />);
    await signIn();
    const busy = screen.getByRole('button', { name: 'Signing in…' });
    expect(busy).toHaveProperty('disabled', true);
    finish({ next: 'VERIFY_TOTP' });
    expect(await screen.findByRole('button', { name: 'Sign in' })).toHaveProperty(
      'disabled',
      false,
    );
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('the /login page', () => {
  it('ignores a next parameter that points to another site', async () => {
    send.mockResolvedValue({ next: 'VERIFY_TOTP' });
    render(await LoginPage({ searchParams: Promise.resolve({ next: 'https://evil.example/' }) }));
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeDefined();
    await signIn();
    expect(push).toHaveBeenCalledWith('/login/two-factor');
  });
});
