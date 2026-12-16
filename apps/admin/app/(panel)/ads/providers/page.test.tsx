import { describe, expect, it, vi } from 'vitest';

import { AdProvidersScreen } from '@/features/ads';

import AdProvidersPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads/providers page', () => {
  it('is gated by ads.view before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdProvidersPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.view');
  });

  it('draws the ad providers', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdProvidersPage();
    expect(page.type).toBe(AdProvidersScreen);
    expect(metadata.title).toBe('Ad providers');
  });
});
