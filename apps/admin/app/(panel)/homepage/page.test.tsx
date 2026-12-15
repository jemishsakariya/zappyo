import { describe, expect, it, vi } from 'vitest';

import { HomepageScreen } from '@/features/homepage';

import HomepagePage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /homepage page', () => {
  it('is gated by homepage.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(HomepagePage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('homepage.manage');
  });

  it('draws the homepage screen for an admin who may manage it', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await HomepagePage();
    expect(page.type).toBe(HomepageScreen);
    expect(metadata.title).toBe('Homepage');
  });
});
