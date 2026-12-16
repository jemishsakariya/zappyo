import { describe, expect, it, vi } from 'vitest';

import { BlogAuthorsScreen, BlogCategoriesScreen, BlogTagsScreen } from '@/features/blog';
import type { PermissionRule } from '@/lib/permissions';

import BlogAuthorsPage, { metadata as authorsMetadata } from './authors/page';
import BlogCategoriesPage, { metadata as categoriesMetadata } from './categories/page';
import BlogTagsPage, { metadata as tagsMetadata } from './tags/page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the blog categories, tags and authors routes', () => {
  it('are gated by blog.manage before anything is drawn', async () => {
    for (const draw of [BlogCategoriesPage, BlogTagsPage, BlogAuthorsPage]) {
      permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
      await expect(draw()).rejects.toThrow('NEXT_REDIRECT');
      expect(permissions.requirePermission).toHaveBeenCalledWith('blog.manage');
    }
  });

  it('draw their tables', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await BlogCategoriesPage()).type).toBe(BlogCategoriesScreen);
    expect((await BlogTagsPage()).type).toBe(BlogTagsScreen);
    expect((await BlogAuthorsPage()).type).toBe(BlogAuthorsScreen);
    expect([categoriesMetadata.title, tagsMetadata.title, authorsMetadata.title]).toEqual([
      'Blog categories',
      'Blog tags',
      'Blog authors',
    ]);
  });
});
