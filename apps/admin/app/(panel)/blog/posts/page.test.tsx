import { describe, expect, it, vi } from 'vitest';

import { BlogPostsScreen } from '@/features/blog';
import type { PermissionRule } from '@/lib/permissions';

import BlogPostsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the blog posts route', () => {
  it('is gated by blog.manage before anything is drawn', async () => {
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(BlogPostsPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('blog.manage');
  });

  it('draws the posts table', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await BlogPostsPage()).type).toBe(BlogPostsScreen);
    expect(metadata.title).toBe('Blog posts');
  });
});
