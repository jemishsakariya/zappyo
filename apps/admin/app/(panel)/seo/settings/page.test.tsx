import { describe, expect, it, vi } from 'vitest';

import { SeoSettingsScreen } from '@/features/seo';

import SeoSettingsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /seo/settings page', () => {
  it('is gated by seo.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(SeoSettingsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('seo.manage');
  });

  it('draws the SEO settings screen for an admin who may manage SEO', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await SeoSettingsPage();
    expect(page.type).toBe(SeoSettingsScreen);
    expect(metadata.title).toBe('SEO settings');
  });
});
