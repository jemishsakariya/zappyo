import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  BlogPostRevisionsScreen,
  BlogPostsScreen,
  EditBlogPostScreen,
  NewBlogPostScreen,
} from '@/features/blog';
import type { PermissionRule } from '@/lib/permissions';

import BlogPostPage, { metadata as postMetadata } from './[postId]/page';
import BlogPostRevisionsPage, { metadata as revisionsMetadata } from './[postId]/revisions/page';
import NewBlogPostPage, { metadata as newMetadata } from './new/page';
import BlogPostsPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: PermissionRule) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const params = Promise.resolve({ postId: 'post-1' });

/** The screen among a page's children (after its breadcrumbs). */
function screenOf(
  page: ReactElement<{ children?: ReactNode }>,
  type: unknown,
): ReactElement | undefined {
  return Children.toArray(page.props.children).find(
    (child): child is ReactElement => isValidElement(child) && child.type === type,
  );
}

describe('the blog post routes', () => {
  it('are gated by blog.manage before anything is drawn', async () => {
    for (const draw of [
      () => BlogPostsPage(),
      () => NewBlogPostPage(),
      () => BlogPostRevisionsPage({ params }),
    ]) {
      permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
      await expect(draw()).rejects.toThrow('NEXT_REDIRECT');
      expect(permissions.requirePermission).toHaveBeenCalledWith('blog.manage');
    }
  });

  it('open one post to an SEO Manager too, for its SEO fields (decision 0025 point 3)', async () => {
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(BlogPostPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith({
      anyOf: ['blog.manage', 'seo.manage'],
    });
  });

  it('draw the table, the empty editor, the editor and the revisions of the post in the address', async () => {
    permissions.requirePermission.mockReset().mockResolvedValue(undefined);
    expect((await BlogPostsPage()).type).toBe(BlogPostsScreen);
    expect(metadata.title).toBe('Blog posts');
    expect(screenOf(await NewBlogPostPage(), NewBlogPostScreen)).toBeDefined();
    expect(newMetadata.title).toBe('New post');
    const edit = screenOf(await BlogPostPage({ params }), EditBlogPostScreen);
    expect(edit?.props).toEqual({ postId: 'post-1' });
    expect(postMetadata.title).toBe('Post');
    const revisions = screenOf(await BlogPostRevisionsPage({ params }), BlogPostRevisionsScreen);
    expect(revisions?.props).toEqual({ postId: 'post-1' });
    expect(revisionsMetadata.title).toBe('Post revisions');
  });
});
