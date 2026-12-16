import { describe, expect, it, vi } from 'vitest';

import { AdReportsScreen } from '@/features/ads';

import AdReportsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads/reports page', () => {
  it('is gated by ads.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdReportsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.view');
  });

  it('draws the ad reports', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdReportsPage();
    expect(page.type).toBe(AdReportsScreen);
    expect(metadata.title).toBe('Ad reports');
  });
});
