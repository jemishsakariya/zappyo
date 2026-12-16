import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { listBlogCategories, listBlogPosts } from '@/services/blog.service';
import { blogCategory, blogPostListItem } from '@/test/fixtures/blog-post';

import BlogPage, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/blog.service', () => ({ listBlogPosts: vi.fn(), listBlogCategories: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({ allowIndexing: true, webOrigin: 'https://zappyo.test' }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

function searchParams(page?: string): Promise<{ page?: string }> {
  return Promise.resolve(page === undefined ? {} : { page });
}

function posts(totalPages: number) {
  return {
    data: [blogPostListItem()],
    meta: { page: 1, pageSize: 12, total: totalPages * 12, totalPages },
  };
}

describe('the blog list route', () => {
  it('lists the page of posts the address asks for, with the category links', async () => {
    vi.mocked(listBlogPosts).mockResolvedValue(posts(3));
    vi.mocked(listBlogCategories).mockResolvedValue([blogCategory()]);
    render(await BlogPage({ searchParams: searchParams('2') }));
    expect(listBlogPosts).toHaveBeenCalledWith({ page: 2 });
    expect(screen.getByRole('heading', { level: 1, name: 'Blog' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Speedrun tips' }).getAttribute('href')).toBe(
      '/blog/speedrun-tips',
    );
    expect(screen.getByRole('link', { name: /previous/i }).getAttribute('href')).toBe('/blog');
    expect(screen.getByRole('link', { name: /next/i }).getAttribute('href')).toBe('/blog?page=3');
  });

  it('describes its breadcrumb as structured data', async () => {
    vi.mocked(listBlogPosts).mockResolvedValue(posts(1));
    vi.mocked(listBlogCategories).mockResolvedValue([]);
    const { container } = render(await BlogPage({ searchParams: searchParams() }));
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script?.getAttribute('nonce')).toBe('test-nonce');
    expect(script?.textContent).toContain('"name":"Blog","item":"https://zappyo.test/blog"');
  });

  it('answers 404 for a page past the last', async () => {
    vi.mocked(listBlogPosts).mockResolvedValue(posts(1));
    vi.mocked(listBlogCategories).mockResolvedValue([]);
    const page = await BlogPage({ searchParams: searchParams('5') });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(page)).toThrow('NEXT_NOT_FOUND');
  });

  it('gives page 2 its own canonical and the page suffix', async () => {
    expect(await generateMetadata({ searchParams: searchParams('2') })).toMatchObject({
      alternates: { canonical: 'https://zappyo.test/blog?page=2' },
    });
  });
});
