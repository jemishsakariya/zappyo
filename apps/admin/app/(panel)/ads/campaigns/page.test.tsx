import { describe, expect, it, vi } from 'vitest';

import { AdCampaignsScreen } from '@/features/ads';

import AdCampaignsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads/campaigns page', () => {
  it('is gated by ads.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdCampaignsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.view');
  });

  it('draws the campaigns', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdCampaignsPage();
    expect(page.type).toBe(AdCampaignsScreen);
    expect(metadata.title).toBe('Campaigns');
  });
});
