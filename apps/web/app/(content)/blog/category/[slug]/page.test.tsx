import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getBlogCategory, listBlogCategories, listBlogPosts } from '@/services/blog.service';
import { resolveRedirect } from '@/services/redirects.service';
import { blogCategory, blogPostListItem } from '@/test/fixtures/blog-post';

import BlogCategoryPage, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/blog.service', () => ({
  getBlogCategory: vi.fn(),
  listBlogPosts: vi.fn(),
  listBlogCategories: vi.fn(),
}));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({ allowIndexing: true, webOrigin: 'https://zappyo.test' }),
}));
vi.mock('@/services/redirects.service', () => ({
  resolveRedirect: vi.fn(() => Promise.resolve(null)),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  permanentRedirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT 308 ${path}`);
  },
}));

function props(slug: string) {
  return { params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) };
}

describe('the blog category route', () => {
  it('lists the category’s posts and marks it current', async () => {
    vi.mocked(getBlogCategory).mockResolvedValue(blogCategory());
    vi.mocked(listBlogPosts).mockResolvedValue({
      data: [blogPostListItem()],
      meta: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
    });
    vi.mocked(listBlogCategories).mockResolvedValue([blogCategory()]);
    const { container } = render(await BlogCategoryPage(props('guides')));
    expect(listBlogPosts).toHaveBeenCalledWith({ category: 'guides', page: 1 });
    expect(screen.getByRole('heading', { level: 1, name: 'Guides posts' })).toBeTruthy();
    expect(screen.getByText('How to play better.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Speedrun tips' })).toBeTruthy();
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script?.textContent).toContain('BreadcrumbList');
  });

  it('answers 404 for an unknown category after asking for a redirect', async () => {
    vi.mocked(getBlogCategory).mockResolvedValue(null);
    await expect(BlogCategoryPage(props('gone'))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(resolveRedirect).toHaveBeenCalledWith('/blog/category/gone');
    expect(await generateMetadata(props('gone'))).toEqual({});
  });

  it('takes its title and description from the category', async () => {
    vi.mocked(getBlogCategory).mockResolvedValue(blogCategory({ description: '' }));
    expect(await generateMetadata(props('guides'))).toMatchObject({
      title: { absolute: 'Guides posts | Zappyo' },
      description: 'Blog posts about guides.',
      alternates: { canonical: 'https://zappyo.test/blog/category/guides' },
      robots: { index: true },
    });
    vi.mocked(getBlogCategory).mockResolvedValue(blogCategory({ postsCount: 0 }));
    expect(await generateMetadata(props('guides'))).toMatchObject({ robots: { index: false } });
  });
});
