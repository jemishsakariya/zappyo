import { describe, expect, it, vi } from 'vitest';

import { AdUnitsScreen } from '@/features/ads';

import AdUnitsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads/units page', () => {
  it('is gated by ads.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdUnitsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.view');
  });

  it('draws the ad units', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdUnitsPage();
    expect(page.type).toBe(AdUnitsScreen);
    expect(metadata.title).toBe('Ad units');
  });
});
