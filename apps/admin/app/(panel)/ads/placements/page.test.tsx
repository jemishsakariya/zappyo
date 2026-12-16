import { describe, expect, it, vi } from 'vitest';

import { AdPlacementsScreen } from '@/features/ads';

import AdPlacementsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads/placements page', () => {
  it('is gated by ads.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdPlacementsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.view');
  });

  it('draws the placements', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdPlacementsPage();
    expect(page.type).toBe(AdPlacementsScreen);
    expect(metadata.title).toBe('Placements');
  });
});
