import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getBlogPostPreview } from '@/services/blog.service';
import { previewBlogPost } from '@/test/fixtures/blog-post';

import BlogPostPreviewRoute, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/services/blog.service', () => ({ getBlogPostPreview: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    allowIndexing: true,
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const POST_ID = '01900000-0000-7000-8000-000000000002';

function props(token?: string) {
  return {
    params: Promise.resolve({ postId: POST_ID }),
    searchParams: Promise.resolve(token === undefined ? {} : { token }),
  };
}

describe('the blog post preview route', () => {
  it('draws a draft under the Preview banner, with no publish date', async () => {
    vi.mocked(getBlogPostPreview).mockResolvedValue({ kind: 'item', item: previewBlogPost() });
    const { container } = render(await BlogPostPreviewRoute(props('tok')));
    expect(getBlogPostPreview).toHaveBeenCalledWith(POST_ID, 'tok');
    expect(screen.getByText(/this post is a draft\. Visitors cannot see it\./)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Speedrun tips' })).toBeTruthy();
    expect(container.querySelectorAll('header time')).toHaveLength(0);
  });

  it('shows the expired page for a refused token, and 404 for a deleted post', async () => {
    vi.mocked(getBlogPostPreview).mockResolvedValue({ kind: 'expired' });
    render(await BlogPostPreviewRoute(props()));
    expect(screen.getByRole('heading', { name: 'This preview link has expired' })).toBeTruthy();
    vi.mocked(getBlogPostPreview).mockResolvedValue({ kind: 'not-found' });
    await expect(BlogPostPreviewRoute(props('tok'))).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('is never indexed or followed and has no canonical', async () => {
    const metadata = await generateMetadata();
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
    expect(metadata.alternates?.canonical).toBeUndefined();
  });
});
