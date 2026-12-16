import { describe, expect, it, vi } from 'vitest';

import { BrokenLinksScreen } from '@/features/seo';

import BrokenLinksPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /seo/broken-links page', () => {
  it('is gated by seo.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(BrokenLinksPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('seo.manage');
  });

  it('draws the broken links report for an admin who may manage SEO', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await BrokenLinksPage();
    expect(page.type).toBe(BrokenLinksScreen);
    expect(metadata.title).toBe('Broken links');
  });
});
