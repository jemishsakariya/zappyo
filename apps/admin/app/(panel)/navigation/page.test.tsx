import { describe, expect, it, vi } from 'vitest';

import { NavigationScreen } from '@/features/navigation';
import type { PermissionRule } from '@/lib/permissions';

import NavigationPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /navigation route', () => {
  it('is gated by navigation.manage before anything is drawn', async () => {
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(NavigationPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('navigation.manage');
  });

  it('draws the navigation screen', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await NavigationPage()).type).toBe(NavigationScreen);
    expect(metadata.title).toBe('Navigation');
  });
});
