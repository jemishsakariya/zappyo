import { describe, expect, it, vi } from 'vitest';

import { PagesScreen } from '@/features/pages';

import PagesPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /pages page', () => {
  it('is gated by pages.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(PagesPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('pages.manage');
  });

  it('draws the pages table for an admin who may manage pages', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await PagesPage();
    expect(page.type).toBe(PagesScreen);
    expect(metadata.title).toBe('Pages');
  });
});
