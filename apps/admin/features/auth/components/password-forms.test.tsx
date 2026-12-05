import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';

import ResetPasswordPage from '@/app/(auth)/reset-password/page';

import { ForgotPasswordForm, RESET_LINK_SENT_MESSAGE } from './forgot-password-form';
import { INVALID_LINK_MESSAGE, ResetPasswordForm } from './reset-password-form';

const { requestPasswordReset, resetPassword } = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock('../api/auth.api', () => ({ requestPasswordReset, resetPassword }));

const TOKEN = 'a'.repeat(43);
const GOOD_PASSWORD = 'violet harbour lantern';

function apiError(status: number, code: ApiError['code'], retryAfterSeconds?: number): ApiError {
  return new ApiError({
    status,
    code,
    message: 'internal words',
    requestId: 'r',
    retryAfterSeconds: retryAfterSeconds ?? null,
  });
}

beforeEach(() => {
  requestPasswordReset.mockReset().mockResolvedValue(undefined);
  resetPassword.mockReset().mockResolvedValue(undefined);
});

describe('ForgotPasswordForm', () => {
  it.each(['ada@zappyo.games', 'nobody@zappyo.games'])(
    'gives the same neutral answer for %s',
    async (email) => {
      render(<ForgotPasswordForm />);
      const user = userEvent.setup();
      await user.type(screen.getByLabelText('Email'), email);
      await user.click(screen.getByRole('button', { name: 'Send the link' }));
      expect(requestPasswordReset).toHaveBeenCalledWith({ email });
      expect((await screen.findByRole('status')).textContent).toBe(RESET_LINK_SENT_MESSAGE);
    },
  );

  it('checks the email before sending', async () => {
    render(<ForgotPasswordForm />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Send the link' }));
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(requestPasswordReset).not.toHaveBeenCalled();
  });

  it('shows the rate-limit message', async () => {
    requestPasswordReset.mockRejectedValue(apiError(429, 'RATE_LIMITED', 3600));
    render(<ForgotPasswordForm />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email'), 'ada@zappyo.games');
    await user.click(screen.getByRole('button', { name: 'Send the link' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many attempts. Try again in 60 minutes.',
    );
  });
});

describe('ResetPasswordForm', () => {
  async function choose(password: string, again = password): Promise<void> {
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('New password'), password);
    await user.type(screen.getByLabelText('Type it again'), again);
    await user.click(screen.getByRole('button', { name: 'Save the password' }));
  }

  it('saves the new password with the token and says to sign in', async () => {
    render(<ResetPasswordForm token={TOKEN} />);
    await choose(GOOD_PASSWORD);
    expect(resetPassword).toHaveBeenCalledWith({ token: TOKEN, password: GOOD_PASSWORD });
    expect((await screen.findByRole('status')).textContent).toContain('Your password is saved.');
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login');
  });

  it.each([
    ['short1', 'Use at least 12 characters.'],
    ['password1234', 'This password is too common. Choose another one.'],
  ])('shows the password rule error for %s', async (password, message) => {
    render(<ResetPasswordForm token={TOKEN} />);
    await choose(password);
    expect(await screen.findByText(message)).toBeDefined();
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('asks for the same password twice', async () => {
    render(<ResetPasswordForm token={TOKEN} />);
    await choose(GOOD_PASSWORD, `${GOOD_PASSWORD}!`);
    expect(await screen.findByText('The two passwords are not the same.')).toBeDefined();
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('says an expired or used link has to be asked for again', async () => {
    resetPassword.mockRejectedValue(apiError(400, 'INVALID_TOKEN'));
    render(<ResetPasswordForm token={TOKEN} />);
    await choose(GOOD_PASSWORD);
    expect((await screen.findByRole('alert')).textContent).toBe(INVALID_LINK_MESSAGE);
    expect(screen.getByRole('link', { name: 'Ask for a new link' }).getAttribute('href')).toBe(
      '/forgot-password',
    );
  });

  it('says the link is not valid when it has no token at all', async () => {
    render(await ResetPasswordPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { level: 1, name: 'Choose a password' })).toBeDefined();
    expect(screen.getByRole('alert').textContent).toBe(INVALID_LINK_MESSAGE);
  });
});
