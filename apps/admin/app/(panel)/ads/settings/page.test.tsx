import { describe, expect, it, vi } from 'vitest';

import { AdRulesScreen } from '@/features/ads';

import AdRulesPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /ads/settings page', () => {
  it('is gated by ads.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(AdRulesPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('ads.manage');
  });

  it('draws the ad rules', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await AdRulesPage();
    expect(page.type).toBe(AdRulesScreen);
    expect(metadata.title).toBe('Ad rules');
  });
});
