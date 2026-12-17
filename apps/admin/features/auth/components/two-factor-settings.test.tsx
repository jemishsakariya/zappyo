import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TwoFactorStatus } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Toaster } from '@/components/feedback/toaster';
import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';

import { TwoFactorSettings } from './two-factor-settings';

const { getTwoFactorStatus, disableTwoFactor, regenerateRecoveryCodes } = vi.hoisted(() => ({
  getTwoFactorStatus: vi.fn<() => Promise<TwoFactorStatus>>(),
  disableTwoFactor: vi.fn<(body: { password: string }) => Promise<void>>(),
  regenerateRecoveryCodes:
    vi.fn<(body: { password: string }) => Promise<{ recoveryCodes: string[] }>>(),
}));
vi.mock('../api/auth.api', () => ({
  getTwoFactorStatus,
  disableTwoFactor,
  regenerateRecoveryCodes,
}));

const OFF: TwoFactorStatus = { isEnabled: false, enabledAt: null, recoveryCodesLeft: 0 };
const ON: TwoFactorStatus = {
  isEnabled: true,
  enabledAt: '2026-12-05T10:00:00.000Z',
  recoveryCodesLeft: 7,
};

function renderSettings(): ReturnType<typeof userEvent.setup> {
  const client = createQueryClient();
  client.setDefaultOptions({ queries: { retry: false } });
  render(
    <QueryClientProvider client={client}>
      <TwoFactorSettings />
      <Toaster />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

function section(): HTMLElement {
  return screen.getByRole('region', { name: /Two-factor sign-in/ });
}

beforeEach(() => {
  getTwoFactorStatus.mockReset();
  disableTwoFactor.mockReset();
  regenerateRecoveryCodes.mockReset();
});

describe('TwoFactorSettings', () => {
  it('shows two-factor as off for a new admin, with a way to turn it on', async () => {
    getTwoFactorStatus.mockResolvedValue(OFF);
    renderSettings();
    expect(await screen.findByText('Off')).toBeDefined();
    expect(section().textContent).toContain('You sign in with your email and password only.');
    expect(screen.getByRole('link', { name: 'Turn on two-factor' }).getAttribute('href')).toBe(
      '/account/two-factor',
    );
    expect(screen.queryByRole('button', { name: 'Turn off two-factor' })).toBeNull();
  });

  it('shows since when it is on, the recovery codes left, a new phone and turning it off', async () => {
    getTwoFactorStatus.mockResolvedValue(ON);
    renderSettings();
    expect(await screen.findByText('On')).toBeDefined();
    expect(section().textContent).toContain('On since 5 December 2026.');
    expect(section().textContent).toContain('Recovery codes left: 7 of 10.');
    expect(screen.getByRole('link', { name: 'Set up on a new phone' }).getAttribute('href')).toBe(
      '/account/two-factor',
    );
    expect(screen.getByRole('button', { name: 'Turn off two-factor' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Make new recovery codes' })).toBeDefined();
  });

  it('says so when no recovery codes are left', async () => {
    getTwoFactorStatus.mockResolvedValue({ ...ON, recoveryCodesLeft: 0 });
    renderSettings();
    expect(
      await screen.findByText(
        'You have no recovery codes left. Make new ones so you can still sign in without your phone.',
      ),
    ).toBeDefined();
  });

  it('offers to load again when the status cannot be read', async () => {
    getTwoFactorStatus.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'x', requestId: 'req-9' }),
    );
    const user = renderSettings();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(section().textContent).toContain('req-9');
    getTwoFactorStatus.mockResolvedValue(OFF);
    await user.click(retry);
    expect(await screen.findByText('Off')).toBeDefined();
  });
});

describe('Turn off two-factor', () => {
  async function openDialog(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
    await user.click(await screen.findByRole('button', { name: 'Turn off two-factor' }));
    return screen.getByRole('dialog', { name: 'Turn off two-factor?' });
  }

  it('needs the password: an empty one is not sent, a wrong one keeps the dialog open', async () => {
    getTwoFactorStatus.mockResolvedValue(ON);
    const user = renderSettings();
    const dialog = await openDialog(user);

    await user.click(within(dialog).getByRole('button', { name: 'Turn off two-factor' }));
    expect(await within(dialog).findByText('Enter your password.')).toBeDefined();
    expect(disableTwoFactor).not.toHaveBeenCalled();

    disableTwoFactor.mockRejectedValueOnce(
      new ApiError({ status: 401, code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r' }),
    );
    await user.type(within(dialog).getByLabelText('Your password'), 'wrong one');
    await user.click(within(dialog).getByRole('button', { name: 'Turn off two-factor' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'That password is not correct.',
    );
    expect(screen.getByRole('dialog', { name: 'Turn off two-factor?' })).toBeDefined();
  });

  it('turns two-factor off with the right password, closes and shows it as off', async () => {
    getTwoFactorStatus.mockResolvedValueOnce(ON).mockResolvedValue(OFF);
    disableTwoFactor.mockResolvedValue(undefined);
    const user = renderSettings();
    const dialog = await openDialog(user);

    await user.type(within(dialog).getByLabelText('Your password'), 'correct horse');
    await user.click(within(dialog).getByRole('button', { name: 'Turn off two-factor' }));

    expect(disableTwoFactor.mock.calls[0]?.[0]).toEqual({ password: 'correct horse' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Turn off two-factor?' })).toBeNull();
    });
    expect(await screen.findByText('Two-factor is off.')).toBeDefined();
    expect(await screen.findByRole('link', { name: 'Turn on two-factor' })).toBeDefined();
  });

  it('Cancel closes without turning anything off', async () => {
    getTwoFactorStatus.mockResolvedValue(ON);
    const user = renderSettings();
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Turn off two-factor?' })).toBeNull();
    expect(disableTwoFactor).not.toHaveBeenCalled();
  });
});

describe('Make new recovery codes', () => {
  const NEW_CODES = Array.from({ length: 10 }, (_, index) => `abcd-efg${String(index)}`);

  async function openDialog(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
    await user.click(await screen.findByRole('button', { name: 'Make new recovery codes' }));
    return screen.getByRole('dialog', { name: 'Make new recovery codes?' });
  }

  it('is not offered while two-factor is off', async () => {
    getTwoFactorStatus.mockResolvedValue(OFF);
    renderSettings();
    expect(await screen.findByText('Off')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Make new recovery codes' })).toBeNull();
  });

  it('needs the right password and keeps the dialog open after a wrong one', async () => {
    getTwoFactorStatus.mockResolvedValue(ON);
    const user = renderSettings();
    const dialog = await openDialog(user);

    await user.click(within(dialog).getByRole('button', { name: 'Make new codes' }));
    expect(await within(dialog).findByText('Enter your password.')).toBeDefined();
    expect(regenerateRecoveryCodes).not.toHaveBeenCalled();

    regenerateRecoveryCodes.mockRejectedValueOnce(
      new ApiError({ status: 401, code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r' }),
    );
    await user.type(within(dialog).getByLabelText('Your password'), 'wrong one');
    await user.click(within(dialog).getByRole('button', { name: 'Make new codes' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'That password is not correct.',
    );
  });

  it('shows the ten new codes once, then reloads the codes left', async () => {
    getTwoFactorStatus
      .mockResolvedValueOnce({ ...ON, recoveryCodesLeft: 1 })
      .mockResolvedValue({ ...ON, recoveryCodesLeft: 10 });
    regenerateRecoveryCodes.mockResolvedValue({ recoveryCodes: NEW_CODES });
    const user = renderSettings();
    const dialog = await openDialog(user);

    await user.type(within(dialog).getByLabelText('Your password'), 'correct horse');
    await user.click(within(dialog).getByRole('button', { name: 'Make new codes' }));

    expect(regenerateRecoveryCodes.mock.calls[0]?.[0]).toEqual({ password: 'correct horse' });
    const codes = await screen.findByRole('dialog', { name: 'Your new recovery codes' });
    expect(within(codes).getAllByRole('listitem')).toHaveLength(10);
    expect(await screen.findByText('Recovery codes left: 10 of 10.')).toBeDefined();

    await user.click(within(codes).getByRole('button', { name: 'I have saved them' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    // Opening it again starts from the password, not the old codes.
    expect(await openDialog(user)).toBeDefined();
  });
});
