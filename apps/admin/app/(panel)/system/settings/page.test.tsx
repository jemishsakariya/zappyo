import { describe, expect, it, vi } from 'vitest';

import SettingsPage from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const navigation = vi.hoisted(() => ({
  redirect: vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT ${href}`);
  }),
}));
vi.mock('next/navigation', () => navigation);

describe('the /system/settings page', () => {
  it('is gated by settings.manage before it sends the admin on', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT /no-access'));
    await expect(SettingsPage()).rejects.toThrow('NEXT_REDIRECT /no-access');
    expect(permissions.requirePermission).toHaveBeenCalledWith('settings.manage');
    expect(navigation.redirect).not.toHaveBeenCalled();
  });

  it('opens the first group, Games', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    await expect(SettingsPage()).rejects.toThrow('NEXT_REDIRECT /system/settings/games');
  });
});
