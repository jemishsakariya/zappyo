import { describe, expect, it, vi } from 'vitest';

import { TagsScreen } from '@/features/tags';

import TagsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /tags page', () => {
  it('is gated by tags.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(TagsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('tags.manage');
  });

  it('draws the tags screen for an admin who may manage them', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await TagsPage();
    expect(page.type).toBe(TagsScreen);
    expect(metadata.title).toBe('Tags');
  });
});
