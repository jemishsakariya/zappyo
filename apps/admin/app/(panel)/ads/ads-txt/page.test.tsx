import { describe, expect, it, vi } from 'vitest';

import { AdsTxtScreen } from '@/features/ads';

import AdsTxtPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads/ads-txt page', () => {
  it('is gated by ads.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdsTxtPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.manage');
  });

  it('draws the ads.txt editor', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdsTxtPage();
    expect(page.type).toBe(AdsTxtScreen);
    expect(metadata.title).toBe('ads.txt');
  });
});
