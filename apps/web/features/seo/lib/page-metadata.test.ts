import { describe, expect, it, vi } from 'vitest';

import type { PublicSeo } from '@zappyo/validation';

import {
  buildPageMetadata,
  canonicalUrl,
  DEFAULT_SOCIAL_IMAGE,
  type SiteSeo,
} from './page-metadata';

const indexing = vi.hoisted(() => ({ allowed: true }));
vi.mock('@/lib/config', () => ({ getConfig: () => ({ allowIndexing: indexing.allowed }) }));

const SITE: SiteSeo = {
  siteName: 'Zappyo',
  origin: 'https://zappyo.test',
  defaultSocialImage: DEFAULT_SOCIAL_IMAGE,
  locale: 'en_US',
};

const SEO: PublicSeo = {
  title: 'Racing Games to Play Free | Zappyo',
  description: 'The admin’s description of racing games.',
  canonicalPath: '/category/racing',
  isIndexable: true,
  ogTitle: 'Race now',
  ogDescription: 'Share text',
  ogImageUrl: 'https://assets.zappyo.test/media/racing.png',
  disabledStructuredData: [],
};

const FALLBACK = {
  title: 'Racing Games | Zappyo',
  description: 'Play free racing games online in your browser.',
  path: '/category/racing',
};

describe('canonicalUrl', () => {
  it('is the page’s own clean path on the canonical origin, page 2 and later keeping the page', () => {
    expect(canonicalUrl('https://zappyo.test', '/games', null)).toBe('https://zappyo.test/games');
    expect(canonicalUrl('https://zappyo.test', '/games', null, 1)).toBe(
      'https://zappyo.test/games',
    );
    expect(canonicalUrl('https://zappyo.test', '/games', null, 2)).toBe(
      'https://zappyo.test/games?page=2',
    );
  });

  it('follows an admin’s canonical path, without the page', () => {
    expect(canonicalUrl('https://zappyo.test', '/tag/cars', '/category/racing', 3)).toBe(
      'https://zappyo.test/category/racing',
    );
  });
});

describe('buildPageMetadata', () => {
  it('takes the API’s values over the page’s own', () => {
    const metadata = buildPageMetadata({ seo: SEO, fallback: FALLBACK }, SITE);
    expect(metadata.title).toEqual({ absolute: 'Racing Games to Play Free | Zappyo' });
    expect(metadata.description).toBe('The admin’s description of racing games.');
    expect(metadata.alternates).toEqual({ canonical: 'https://zappyo.test/category/racing' });
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.openGraph).toEqual({
      title: 'Race now',
      description: 'Share text',
      siteName: 'Zappyo',
      locale: 'en_US',
      images: [{ url: 'https://assets.zappyo.test/media/racing.png' }],
      url: 'https://zappyo.test/category/racing',
      type: 'website',
    });
    expect(metadata.twitter).toEqual({
      card: 'summary_large_image',
      title: 'Race now',
      description: 'Share text',
      images: ['https://assets.zappyo.test/media/racing.png'],
    });
  });

  it('falls back to the page’s own values without an seo block, and to the default image', () => {
    const metadata = buildPageMetadata({ seo: null, fallback: FALLBACK }, SITE);
    expect(metadata.title).toEqual({ absolute: 'Racing Games | Zappyo' });
    expect(metadata.description).toBe('Play free racing games online in your browser.');
    expect(metadata.openGraph?.title).toBe('Racing Games | Zappyo');
    expect(metadata.openGraph?.images).toEqual([
      { url: 'https://zappyo.test/social-default.png', width: 1200, height: 630 },
    ]);
  });

  it('shares the page’s own image before the default', () => {
    const metadata = buildPageMetadata(
      { seo: null, fallback: { ...FALLBACK, imageUrl: '/media/own.png' } },
      SITE,
    );
    expect(metadata.twitter?.images).toEqual(['https://zappyo.test/media/own.png']);
  });

  it('adds the page suffix to the titles and descriptions of page 2, with its own canonical', () => {
    const metadata = buildPageMetadata({ seo: SEO, fallback: FALLBACK, page: 2 }, SITE);
    expect(metadata.title).toEqual({ absolute: 'Racing Games to Play Free | Zappyo — Page 2' });
    expect(metadata.description).toBe('The admin’s description of racing games. — Page 2');
    expect(metadata.openGraph?.title).toBe('Race now — Page 2');
    expect(metadata.alternates?.canonical).toBe('https://zappyo.test/category/racing?page=2');
  });

  it('cuts a long description cleanly', () => {
    const long = `${'word '.repeat(60)}end`;
    const metadata = buildPageMetadata(
      { seo: null, fallback: { ...FALLBACK, description: long } },
      SITE,
    );
    expect(String(metadata.description).length).toBeLessThanOrEqual(155);
    expect(String(metadata.description).endsWith('word…')).toBe(true);
  });

  it('follows the API’s index switch and the page’s own rule, whichever says no', () => {
    expect(
      buildPageMetadata({ seo: { ...SEO, isIndexable: false }, fallback: FALLBACK }, SITE).robots,
    ).toEqual({ index: false, follow: true });
    expect(
      buildPageMetadata(
        { seo: null, fallback: FALLBACK, robots: { index: false, follow: false } },
        SITE,
      ).robots,
    ).toEqual({ index: false, follow: false });
    expect(
      buildPageMetadata({ seo: null, fallback: { ...FALLBACK, isIndexable: false } }, SITE).robots,
    ).toEqual({ index: false, follow: true });
  });

  it('is never indexed outside production', () => {
    indexing.allowed = false;
    try {
      expect(buildPageMetadata({ seo: SEO, fallback: FALLBACK }, SITE).robots).toEqual({
        index: false,
        follow: false,
      });
    } finally {
      indexing.allowed = true;
    }
  });

  it('leaves the canonical out when asked, and marks articles with their times', () => {
    const search = buildPageMetadata({ seo: null, fallback: FALLBACK, canonical: false }, SITE);
    expect(search.alternates).toBeUndefined();
    expect(search.openGraph).not.toHaveProperty('url');

    const post = buildPageMetadata(
      {
        seo: null,
        fallback: FALLBACK,
        article: {
          publishedTime: '2026-12-01T00:00:00.000Z',
          modifiedTime: '2026-12-02T00:00:00.000Z',
        },
      },
      SITE,
    );
    expect(post.openGraph).toMatchObject({
      type: 'article',
      publishedTime: '2026-12-01T00:00:00.000Z',
      modifiedTime: '2026-12-02T00:00:00.000Z',
    });
  });

  it('passes alternate-language links through', () => {
    const metadata = buildPageMetadata(
      { seo: null, fallback: FALLBACK, languages: { de: '/de/category/racing' } },
      SITE,
    );
    expect(metadata.alternates).toEqual({
      canonical: 'https://zappyo.test/category/racing',
      languages: { de: '/de/category/racing' },
    });
  });
});
