import { describe, expect, it, vi } from 'vitest';

import { RedirectsScreen } from '@/features/seo';

import RedirectsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /seo/redirects page', () => {
  it('is gated by redirects.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(RedirectsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('redirects.manage');
  });

  it('draws the redirects screen for an admin who may manage redirects', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await RedirectsPage();
    expect(page.type).toBe(RedirectsScreen);
    expect(metadata.title).toBe('Redirects');
  });
});
