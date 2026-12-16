import { describe, expect, it, vi } from 'vitest';

import { RobotsScreen } from '@/features/seo';

import RobotsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /seo/robots page', () => {
  it('is gated by seo.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(RobotsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('seo.manage');
  });

  it('draws the robots screen for an admin who may manage SEO', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await RobotsPage();
    expect(page.type).toBe(RobotsScreen);
    expect(metadata.title).toBe('Robots and sitemap');
  });
});
