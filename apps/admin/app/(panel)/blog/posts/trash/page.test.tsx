import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { BlogPostsBinScreen } from '@/features/blog';

import BlogPostsBinPage, { metadata } from './page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: string) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

describe('the /blog/posts/trash page', () => {
  it('is gated by blog.manage before anything is drawn', async () => {
    permissions.requirePermission.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(BlogPostsBinPage()).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith('blog.manage');
  });

  it('draws the bin under its breadcrumb for an admin who may delete blog posts', async () => {
    permissions.requirePermission.mockResolvedValueOnce(undefined);
    const page: ReactElement<{ children?: ReactNode }> = await BlogPostsBinPage();
    const types = Children.toArray(page.props.children)
      .filter((child) => isValidElement(child))
      .map((child) => child.type);
    expect(types).toContain(BlogPostsBinScreen);
    expect(metadata.title).toBe('Bin');
  });
});
