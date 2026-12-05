import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';

import TwoFactorPage from '@/app/(auth)/login/two-factor/page';

import {
  TwoFactorChallengeForm,
  onlyDigits,
  recoveryCodesLeftText,
} from './two-factor-challenge-form';

const { replace, send, refreshCsrfToken } = vi.hoisted(() => ({
  replace: vi.fn(),
  send: vi.fn(),
  refreshCsrfToken: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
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

function codeField(): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>('Six-digit code');
}

beforeEach(() => {
  replace.mockReset();
  send.mockReset();
  refreshCsrfToken.mockResolvedValue(undefined);
});

describe('TwoFactorChallengeForm', () => {
  it('sends itself as soon as six digits are typed, then goes to the next page', async () => {
    send.mockResolvedValue({ method: 'TOTP', recoveryCodesLeft: 10 });
    render(<TwoFactorChallengeForm next="/system/admin-users" />);
    const user = userEvent.setup();
    await user.type(codeField(), '12345');
    expect(send).not.toHaveBeenCalled();
    await user.type(codeField(), '6');
    expect(send).toHaveBeenCalledWith('POST', '/auth/totp/verify', expect.anything(), {
      body: { code: '123456' },
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(refreshCsrfToken).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/system/admin-users');
  });

  it('accepts a pasted code with a space in it and goes to the dashboard without next', async () => {
    send.mockResolvedValue({ method: 'TOTP', recoveryCodesLeft: 10 });
    render(<TwoFactorChallengeForm next={null} />);
    const user = userEvent.setup();
    await user.click(codeField());
    await user.paste('123 456');
    expect(codeField().value).toBe('123456');
    expect(send).toHaveBeenCalledWith('POST', '/auth/totp/verify', expect.anything(), {
      body: { code: '123456' },
    });
    expect(replace).toHaveBeenCalledWith('/');
  });

  it('shows the wrong-code message, empties the field and keeps the admin on the page', async () => {
    send.mockRejectedValue(apiError(401, 'INVALID_CREDENTIALS'));
    render(<TwoFactorChallengeForm next={null} />);
    await userEvent.setup().type(codeField(), '000000');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'That code is not correct. Check the time on your phone and try again.',
    );
    expect(codeField().value).toBe('');
    expect(document.activeElement).toBe(codeField());
    expect(replace).not.toHaveBeenCalled();
  });

  it('shows the rate-limit message with the minutes to wait', async () => {
    send.mockRejectedValue(apiError(429, 'RATE_LIMITED', 540));
    render(<TwoFactorChallengeForm next={null} />);
    await userEvent.setup().type(codeField(), '111111');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many attempts. Try again in 9 minutes.',
    );
  });

  it('sends a recovery code and says how many are left before going on', async () => {
    send.mockResolvedValue({ method: 'RECOVERY_CODE', recoveryCodesLeft: 3 });
    render(<TwoFactorChallengeForm next="/games" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Use a recovery code' }));
    const field = screen.getByLabelText('Recovery code');
    expect(document.activeElement).toBe(field);
    await user.type(field, 'k7m2q-9xw4p');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(send).toHaveBeenCalledWith('POST', '/auth/totp/verify', expect.anything(), {
      body: { code: 'k7m2q-9xw4p' },
    });
    expect((await screen.findByRole('status')).textContent).toContain(
      'You have 3 recovery codes left.',
    );
    expect(replace).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(replace).toHaveBeenCalledWith('/games');
  });

  it('switches back from a recovery code to the code from the app', async () => {
    render(<TwoFactorChallengeForm next={null} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Use a recovery code' }));
    await user.click(screen.getByRole('button', { name: 'Use the code from your app' }));
    expect(codeField().value).toBe('');
  });

  it('sends the admin back to sign in when the password step has expired', async () => {
    send.mockRejectedValue(apiError(401, 'UNAUTHENTICATED'));
    render(<TwoFactorChallengeForm next="/games" />);
    await userEvent.setup().type(codeField(), '123456');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Your sign-in has expired. Please sign in again.',
    );
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe(
      '/login?next=%2Fgames',
    );
  });
});

describe('helpers', () => {
  it('keeps only the first six digits', () => {
    expect(onlyDigits('12a 3-45678')).toBe('123456');
  });

  it.each([
    [0, 'You have no recovery codes left.'],
    [1, 'You have 1 recovery code left.'],
    [7, 'You have 7 recovery codes left.'],
  ])('words %i codes left', (count, text) => {
    expect(recoveryCodesLeftText(count)).toBe(text);
  });
});

describe('the /login/two-factor page', () => {
  it('ignores a next parameter that points to another site', async () => {
    send.mockResolvedValue({ method: 'TOTP', recoveryCodesLeft: 10 });
    render(await TwoFactorPage({ searchParams: Promise.resolve({ next: '//evil.example/path' }) }));
    expect(screen.getByRole('heading', { level: 1, name: 'Two-factor check' })).toBeDefined();
    await userEvent.setup().type(codeField(), '123456');
    expect(replace).toHaveBeenCalledWith('/');
  });
});
