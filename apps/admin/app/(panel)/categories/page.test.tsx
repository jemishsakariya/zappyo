import { describe, expect, it, vi } from 'vitest';

import { CategoriesScreen } from '@/features/categories';

import CategoriesPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /categories page', () => {
  it('is gated by categories.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(CategoriesPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('categories.manage');
  });

  it('draws the categories screen for an admin who may manage them', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page = await CategoriesPage();
    expect(page.type).toBe(CategoriesScreen);
    expect(metadata.title).toBe('Categories');
  });
});
