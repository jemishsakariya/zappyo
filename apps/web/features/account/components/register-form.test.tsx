import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BotCheckControl } from '@/features/bot-check';
import { BOT_CHECK_PENDING_MESSAGE } from '@/lib/form-messages';
import { ApiError } from '@/services/api-errors';
import { register } from '@/services/player-auth.service';

import { RegisterForm } from './register-form';

vi.mock('@/services/player-auth.service', () => ({ register: vi.fn() }));

/** The bot check as the form sees it: a passed check by default, its widget left out. */
const botCheck = vi.hoisted(() => {
  const state: { token: string | null } = { token: 'XXXX.DUMMY.TOKEN.XXXX' };
  return { state, reset: vi.fn() };
});
vi.mock('@/features/bot-check', () => ({
  useBotCheck: (): BotCheckControl => ({
    token: botCheck.state.token,
    status: botCheck.state.token === null ? 'loading' : 'passed',
    reset: botCheck.reset,
    retry: () => undefined,
    placeWidget: () => undefined,
  }),
  BotCheck: () => null,
}));

const SITE_KEY = '1x00000000000000000000AA';

async function fillAndSend(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText('Name'), 'Ada');
  await user.type(screen.getByLabelText('Email'), 'ada@example.test');
  await user.type(screen.getByLabelText('Password'), 'a long password 7');
  await user.click(screen.getByRole('button', { name: 'Create account' }));
}

afterEach(() => {
  vi.resetAllMocks();
  botCheck.state.token = 'XXXX.DUMMY.TOKEN.XXXX';
});

describe('RegisterForm', () => {
  it('checks every field with the shared rules before sending', async () => {
    const user = userEvent.setup();
    render(<RegisterForm botCheckSiteKey={SITE_KEY} />);
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Enter a name.')).toBeTruthy();
    expect(screen.getByText('Must be a valid email address.')).toBeTruthy();
    expect(screen.getByText('Use at least 8 characters.')).toBeTruthy();
    expect(register).not.toHaveBeenCalled();
  });

  it('shows the API’s one message for every email, and does not log in', async () => {
    const user = userEvent.setup();
    vi.mocked(register).mockResolvedValue('Check your inbox to confirm your email.');
    render(<RegisterForm botCheckSiteKey={SITE_KEY} />);
    await fillAndSend(user);

    expect((await screen.findByRole('status')).textContent).toBe(
      'Check your inbox to confirm your email.',
    );
    expect(register).toHaveBeenCalledWith({
      displayName: 'Ada',
      email: 'ada@example.test',
      password: 'a long password 7',
      botCheckToken: 'XXXX.DUMMY.TOKEN.XXXX',
    });
    expect(screen.getByRole('link', { name: 'Go to log in' }).getAttribute('href')).toBe('/login');
  });

  it('waits for the security check before sending', async () => {
    const user = userEvent.setup();
    botCheck.state.token = null;
    render(<RegisterForm botCheckSiteKey={SITE_KEY} />);
    await fillAndSend(user);

    expect((await screen.findByRole('alert')).textContent).toContain(BOT_CHECK_PENDING_MESSAGE);
    expect(register).not.toHaveBeenCalled();
  });

  it('runs the security check again when the API refuses the token', async () => {
    const user = userEvent.setup();
    vi.mocked(register).mockRejectedValue(
      new ApiError({
        status: 403,
        code: 'BOT_CHECK_FAILED',
        message: 'refused',
        requestId: null,
        details: null,
        retryAfterSeconds: null,
      }),
    );
    render(<RegisterForm botCheckSiteKey={SITE_KEY} />);
    await fillAndSend(user);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'The security check did not pass',
    );
    expect(botCheck.reset).toHaveBeenCalledTimes(1);
  });
});
