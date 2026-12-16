import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PublicPage } from '@zappyo/validation';

import { getPage } from '@/services/pages.service';
import { resolveRedirect } from '@/services/redirects.service';

import CmsPageRoute, { generateMetadata } from './page';

vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'));
vi.mock('@/lib/request-nonce', () => ({ requestNonce: () => Promise.resolve('test-nonce') }));
vi.mock('@/services/pages.service', () => ({ getPage: vi.fn() }));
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

const ABOUT: PublicPage = {
  slug: 'about-us',
  title: 'About us',
  contentHtml: '<h2>Who we are</h2><p>We make free games.</p>',
  templateKey: 'default',
  isIndexable: true,
  publishedAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
  seo: {
    title: 'About Zappyo | Zappyo',
    description: 'Who makes Zappyo.',
    canonicalPath: '/about-us',
    isIndexable: true,
    ogTitle: 'About us',
    ogDescription: 'Who makes Zappyo.',
    ogImageUrl: null,
    disabledStructuredData: [],
  },
};

function params(slug: string): Promise<{ slug: string }> {
  return Promise.resolve({ slug });
}

describe('the CMS page route', () => {
  it('draws the breadcrumb, the title, the last update and the text', async () => {
    vi.mocked(getPage).mockResolvedValue(ABOUT);
    const { container } = render(await CmsPageRoute({ params: params('about-us') }));
    expect(screen.getByRole('heading', { level: 1, name: 'About us' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toContain('Home');
    expect(container.querySelector('time')?.getAttribute('dateTime')).toBe(ABOUT.updatedAt);
    expect(screen.getByRole('heading', { level: 2, name: 'Who we are' }).id).toBe('who-we-are');
    const jsonLd = container.querySelector('script[type="application/ld+json"]');
    expect(jsonLd?.getAttribute('nonce')).toBe('test-nonce');
    expect(jsonLd?.textContent).toContain('BreadcrumbList');
  });

  it('takes its metadata from the page’s SEO values', async () => {
    vi.mocked(getPage).mockResolvedValue(ABOUT);
    expect(await generateMetadata({ params: params('about-us') })).toMatchObject({
      title: { absolute: 'About Zappyo | Zappyo' },
      description: 'Who makes Zappyo.',
      alternates: { canonical: 'https://zappyo.test/about-us' },
    });
  });

  it('never serves a reserved slug, and does not even ask the API', async () => {
    vi.mocked(getPage).mockClear();
    await expect(CmsPageRoute({ params: params('admin') })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(await generateMetadata({ params: params('admin') })).toEqual({});
    expect(getPage).not.toHaveBeenCalled();
  });

  it('answers 404 for a page the public cannot see, after asking for a redirect', async () => {
    vi.mocked(getPage).mockResolvedValue(null);
    await expect(CmsPageRoute({ params: params('draft-page') })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(resolveRedirect).toHaveBeenCalledWith('/draft-page');
  });

  it('sends an old page address to the new one', async () => {
    vi.mocked(getPage).mockResolvedValue(null);
    vi.mocked(resolveRedirect).mockResolvedValueOnce({ toPath: '/about-us', statusCode: 301 });
    await expect(CmsPageRoute({ params: params('about') })).rejects.toThrow(
      'NEXT_REDIRECT 308 /about-us',
    );
  });
});
