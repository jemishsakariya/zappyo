import { describe, expect, it, vi } from 'vitest';

import { AdsOverviewScreen } from '@/features/ads';

import AdsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads page', () => {
  it('is gated by ads.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.view');
  });

  it('draws the advertising overview', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdsPage();
    expect(page.type).toBe(AdsOverviewScreen);
    expect(metadata.title).toBe('Advertising');
  });
});
