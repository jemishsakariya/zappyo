import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getBlogPost } from '@/services/blog.service';
import { resolveRedirect } from '@/services/redirects.service';
import { blogPost } from '@/test/fixtures/blog-post';

import BlogPostPage, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/blog.service', () => ({ getBlogPost: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    allowIndexing: true,
    webOrigin: 'https://zappyo.test',
    mediaOrigin: 'https://assets.zappyo.test',
  }),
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

function params(slug: string): Promise<{ slug: string }> {
  return Promise.resolve({ slug });
}

function jsonLdTypes(container: HTMLElement): string[] {
  const script = container.querySelector('script[type="application/ld+json"]');
  const parsed: unknown = JSON.parse(script?.textContent ?? '{}');
  const graph =
    typeof parsed === 'object' &&
    parsed !== null &&
    '@graph' in parsed &&
    Array.isArray(parsed['@graph'])
      ? parsed['@graph']
      : [];
  return graph.map((node: unknown) =>
    typeof node === 'object' && node !== null && '@type' in node ? String(node['@type']) : '',
  );
}

describe('the blog post route', () => {
  it('draws the post with BlogPosting and BreadcrumbList JSON-LD carrying the nonce', async () => {
    vi.mocked(getBlogPost).mockResolvedValue(blogPost());
    const { container } = render(await BlogPostPage({ params: params('speedrun-tips') }));
    expect(screen.getByRole('heading', { level: 1, name: 'Speedrun tips' })).toBeTruthy();
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script?.getAttribute('nonce')).toBe('test-nonce');
    expect(jsonLdTypes(container)).toEqual(['BlogPosting', 'BreadcrumbList']);
  });

  it('leaves out the structured data the post switched off', async () => {
    const post = blogPost();
    vi.mocked(getBlogPost).mockResolvedValue({
      ...post,
      seo: { ...post.seo, disabledStructuredData: ['BlogPosting'] },
    });
    const { container } = render(await BlogPostPage({ params: params('speedrun-tips') }));
    expect(jsonLdTypes(container)).toEqual(['BreadcrumbList']);
  });

  it('is shared as an article with its times', async () => {
    vi.mocked(getBlogPost).mockResolvedValue(blogPost());
    expect(await generateMetadata({ params: params('speedrun-tips') })).toMatchObject({
      title: { absolute: 'Speedrun tips | Zappyo' },
      alternates: { canonical: 'https://zappyo.test/blog/speedrun-tips' },
      openGraph: {
        type: 'article',
        publishedTime: '2026-12-01T09:00:00.000Z',
        modifiedTime: '2026-12-01T10:00:00.000Z',
      },
    });
  });

  it('answers 404 for a post the public cannot see, after asking for a redirect', async () => {
    vi.mocked(getBlogPost).mockResolvedValue(null);
    await expect(BlogPostPage({ params: params('a-draft') })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(resolveRedirect).toHaveBeenCalledWith('/blog/a-draft');
    expect(await generateMetadata({ params: params('a-draft') })).toEqual({});
  });

  it('sends an old address to the post’s new one', async () => {
    vi.mocked(getBlogPost).mockResolvedValue(null);
    vi.mocked(resolveRedirect).mockResolvedValueOnce({
      toPath: '/blog/speedrun-tips',
      statusCode: 301,
    });
    await expect(BlogPostPage({ params: params('old-tips') })).rejects.toThrow(
      'NEXT_REDIRECT 308 /blog/speedrun-tips',
    );
  });
});
