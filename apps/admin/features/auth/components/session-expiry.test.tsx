import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionProvider } from '@/components/providers/session-provider';
import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';
import { sampleSession } from '@/test/sample-session';

import { IDLE_WARNING_LEAD_MS } from './idle-warning-dialog';
import { SessionExpiry } from './session-expiry';

/** A stand-in for the API client that lets the test fire its signals. */
const api = vi.hoisted(() => {
  const unauthenticated = new Set<(error: unknown) => void>();
  const activity = new Set<() => void>();
  return {
    unauthenticated,
    activity,
    client: {
      send: vi.fn(),
      get: vi.fn(),
      sendWithoutData: vi.fn(),
      refreshCsrfToken: vi.fn(),
      setCsrfToken: vi.fn(),
      resumeSession: vi.fn(),
      onUnauthenticated: (listener: (error: unknown) => void) => {
        unauthenticated.add(listener);
        return () => unauthenticated.delete(listener);
      },
      onActivity: (listener: () => void) => {
        activity.add(listener);
        return () => activity.delete(listener);
      },
    },
  };
});
vi.mock('@/services/api-client', () => ({ apiClient: api.client }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const SESSION_ENDED = new ApiError({
  status: 401,
  code: 'UNAUTHENTICATED',
  message: 'Please sign in again.',
  requestId: null,
});

function sessionEnds(): void {
  act(() => {
    for (const listener of api.unauthenticated) {
      listener(SESSION_ENDED);
    }
  });
}

function apiAnswered(): void {
  act(() => {
    for (const listener of api.activity) {
      listener();
    }
  });
}

/** The panel with a half-filled form, as an admin would leave it. */
function renderPanel(): void {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SessionProvider session={sampleSession({ idleTimeoutSeconds: 600 })}>
        <label>
          Game title
          <input defaultValue="" />
        </label>
        <SessionExpiry />
      </SessionProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  for (const mock of Object.values(api.client)) {
    if (vi.isMockFunction(mock)) {
      mock.mockReset();
    }
  }
  api.client.refreshCsrfToken.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Sign in again', () => {
  it('opens once even when several requests fail together, and cannot be dismissed', async () => {
    renderPanel();
    expect(screen.queryByRole('dialog')).toBeNull();
    sessionEnds();
    sessionEnds();
    sessionEnds();
    expect(screen.getAllByRole('dialog', { name: 'Sign in again' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();

    await userEvent.setup().keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Sign in again' })).toBeDefined();
  });

  it('signs the same admin in again, closes and leaves the form as it was', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.type(screen.getByLabelText('Game title'), 'Block Drop Deluxe');
    sessionEnds();

    const dialog = screen.getByRole('dialog', { name: 'Sign in again' });
    const email = screen.getByLabelText<HTMLInputElement>('Email');
    expect(email.value).toBe('ada@zappyo.games');
    expect(email.readOnly).toBe(true);
    expect(dialog.textContent).not.toContain('Forgot your password?');

    api.client.send.mockResolvedValueOnce({ next: 'VERIFY_TOTP' });
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(api.client.send).toHaveBeenLastCalledWith('POST', '/auth/login', expect.anything(), {
      body: { email: 'ada@zappyo.games', password: 'correct horse' },
    });

    api.client.send.mockResolvedValueOnce({ method: 'TOTP', recoveryCodesLeft: 10 });
    await user.type(await screen.findByLabelText('Six-digit code'), '123456');

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Sign in again' })).toBeNull();
    });
    expect(api.client.resumeSession).toHaveBeenCalled();
    expect(screen.getByLabelText<HTMLInputElement>('Game title').value).toBe('Block Drop Deluxe');
  });

  it('goes back to the password when the two-factor step has expired', async () => {
    const user = userEvent.setup();
    renderPanel();
    sessionEnds();
    api.client.send.mockResolvedValueOnce({ next: 'VERIFY_TOTP' });
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    api.client.send.mockRejectedValueOnce(SESSION_ENDED);
    await user.type(await screen.findByLabelText('Six-digit code'), '123456');
    expect(await screen.findByLabelText('Password')).toBeDefined();
  });

  it('closes after the password alone when two-factor is off, keeping the form', async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.type(screen.getByLabelText('Game title'), 'Block Drop');
    sessionEnds();
    api.client.send.mockResolvedValueOnce({ next: 'SIGNED_IN' });
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Sign in again' })).toBeNull();
    });
    expect(screen.queryByLabelText('Six-digit code')).toBeNull();
    expect(api.client.resumeSession).toHaveBeenCalled();
    expect(screen.getByLabelText<HTMLInputElement>('Game title').value).toBe('Block Drop');
  });
});

describe('the idle warning', () => {
  const IDLE_MS = 600_000;

  it('opens two minutes before the idle limit and "Stay signed in" keeps the session', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    renderPanel();

    act(() => {
      vi.advanceTimersByTime(IDLE_MS - IDLE_WARNING_LEAD_MS - 1_000);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    const dialog = screen.getByRole('dialog', { name: 'Are you still there?' });
    expect(dialog.textContent).toContain('You will be signed out in 2 minutes. Stay signed in?');

    api.client.get.mockImplementation(() => {
      // The answer from the API is activity: the client signals it.
      for (const listener of api.activity) {
        listener();
      }
      return Promise.resolve(sampleSession());
    });
    await user.click(screen.getByRole('button', { name: 'Stay signed in' }));
    expect(api.client.get).toHaveBeenCalledWith('/auth/session', expect.anything());
    expect(screen.queryByRole('dialog', { name: 'Are you still there?' })).toBeNull();
  });

  it('starts the count again after every answer from the API', () => {
    vi.useFakeTimers();
    renderPanel();
    act(() => {
      vi.advanceTimersByTime(IDLE_MS - IDLE_WARNING_LEAD_MS - 1_000);
    });
    apiAnswered();
    act(() => {
      vi.advanceTimersByTime(IDLE_WARNING_LEAD_MS);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(IDLE_MS - 2 * IDLE_WARNING_LEAD_MS);
    });
    expect(screen.getByRole('dialog', { name: 'Are you still there?' })).toBeDefined();
  });

  it('checks the session when it should have ended, which opens Sign in again on a 401', async () => {
    vi.useFakeTimers();
    renderPanel();
    api.client.get.mockImplementation(() => {
      for (const listener of api.unauthenticated) {
        listener(SESSION_ENDED);
      }
      return Promise.reject(SESSION_ENDED);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(IDLE_MS + 5_000);
    });
    expect(api.client.get).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Sign in again' })).toBeDefined();
    expect(screen.queryByRole('dialog', { name: 'Are you still there?' })).toBeNull();
  });
});
