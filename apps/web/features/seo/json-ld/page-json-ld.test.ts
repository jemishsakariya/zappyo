import type { PublicBlogPost, PublicSeo, StructuredDataType } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { publicGame } from '@/test/fixtures/public-game';

import { blogPostingJsonLd } from './blog-posting-json-ld';
import { breadcrumbJsonLd, pageBreadcrumbJsonLd } from './breadcrumb-json-ld';
import { faqPageJsonLd } from './faq-page-json-ld';
import { videoGameJsonLd } from './video-game-json-ld';

const ORIGIN = 'https://zappyo.test';

function seoWithout(...types: StructuredDataType[]): PublicSeo {
  return {
    title: 'Title | Zappyo',
    description: 'Description.',
    canonicalPath: '/games/car-racing',
    isIndexable: true,
    ogTitle: 'Title',
    ogDescription: 'Description.',
    ogImageUrl: null,
    disabledStructuredData: types,
  };
}

describe('breadcrumbJsonLd', () => {
  it('lists the visible breadcrumb’s items, names and order, the page last', () => {
    const items = [
      { label: 'Home', href: '/' },
      { label: 'Racing', href: '/category/racing' },
      { label: 'Car Racing' },
    ];
    expect(breadcrumbJsonLd(items, ORIGIN, `${ORIGIN}/games/car-racing`)).toEqual({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: 'Racing', item: `${ORIGIN}/category/racing` },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Car Racing',
          item: `${ORIGIN}/games/car-racing`,
        },
      ],
    });
  });

  it('gives an unlinked middle item no address', () => {
    const list = breadcrumbJsonLd(
      [{ label: 'Home', href: '/' }, { label: 'Lists' }, { label: 'New' }],
      ORIGIN,
      `${ORIGIN}/new-games`,
    );
    expect(list.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Lists' },
      { '@type': 'ListItem', position: 3, name: 'New', item: `${ORIGIN}/new-games` },
    ]);
  });
});

describe('pageBreadcrumbJsonLd', () => {
  const items = [{ label: 'Home', href: '/' }, { label: 'Cars' }];

  it('points the last item at the page’s own address, keeping ?page= past page 1', () => {
    const list = pageBreadcrumbJsonLd({
      items,
      origin: ORIGIN,
      path: '/tag/cars',
      seo: null,
      page: 2,
    });
    expect(list?.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'Cars', item: `${ORIGIN}/tag/cars?page=2` },
    ]);
  });

  it('uses the admin’s canonical path, and is left out when the page turns it off', () => {
    const list = pageBreadcrumbJsonLd({
      items,
      origin: ORIGIN,
      path: '/tag/cars',
      seo: seoWithout(),
    });
    expect(list?.itemListElement).toContainEqual({
      '@type': 'ListItem',
      position: 2,
      name: 'Cars',
      item: `${ORIGIN}/games/car-racing`,
    });
    expect(
      pageBreadcrumbJsonLd({
        items,
        origin: ORIGIN,
        path: '/tag/cars',
        seo: seoWithout('BreadcrumbList'),
      }),
    ).toBeNull();
  });
});

describe('videoGameJsonLd', () => {
  const PAGE = `${ORIGIN}/games/car-racing`;

  it('says only what the page shows: a free game for any browser', () => {
    expect(videoGameJsonLd(publicGame(), PAGE)).toEqual({
      '@type': 'VideoGame',
      name: 'Car Racing',
      description: 'Race cars.',
      url: PAGE,
      gamePlatform: 'Web browser',
      operatingSystem: 'Any',
      applicationCategory: 'GameApplication',
      inLanguage: 'en',
      datePublished: '2026-12-01T10:00:00.000Z',
      dateModified: '2026-12-01T10:00:00.000Z',
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    });
  });

  it('adds the images, genres, credits and dates the game has', () => {
    const node = videoGameJsonLd(
      publicGame({
        artworkUrl: 'https://assets.test/art.webp',
        screenshots: [
          { url: 'https://assets.test/shot.webp', width: 1280, height: 720, altText: '' },
        ],
        categories: [{ slug: 'racing', name: 'Racing', colorHue: null }],
        developerName: 'Kite & Co.',
        developerWebsite: 'https://kite.test',
        publisher: 'Big Pub',
        releasedAt: '2026-07-01',
        contentUpdatedAt: '2026-12-10T08:00:00.000Z',
      }),
      PAGE,
    );
    expect(node).toMatchObject({
      image: ['https://assets.test/art.webp', 'https://assets.test/shot.webp'],
      genre: ['Racing'],
      author: { '@type': 'Organization', name: 'Kite & Co.', url: 'https://kite.test' },
      publisher: { '@type': 'Organization', name: 'Big Pub' },
      datePublished: '2026-07-01',
      dateModified: '2026-12-10T08:00:00.000Z',
    });
  });

  it('rates the game with the shown like share, and never without a shown rating', () => {
    const rated = publicGame({ rating: { likes: 45, dislikes: 5, likePercent: 90 } });
    expect(videoGameJsonLd(rated, PAGE)?.aggregateRating).toEqual({
      '@type': 'AggregateRating',
      ratingValue: 90,
      bestRating: 100,
      worstRating: 0,
      ratingCount: 50,
    });
    // Below the vote minimum the API sends no rating, and the page shows none.
    expect(videoGameJsonLd(publicGame(), PAGE)).not.toHaveProperty('aggregateRating');
    expect(
      videoGameJsonLd({ ...rated, seo: seoWithout('AggregateRating') }, PAGE),
    ).not.toHaveProperty('aggregateRating');
  });

  it('is left out when an admin turned the type off', () => {
    expect(videoGameJsonLd(publicGame({ seo: seoWithout('VideoGame') }), PAGE)).toBeNull();
  });
});

describe('blogPostingJsonLd', () => {
  const post: PublicBlogPost = {
    slug: 'tips',
    title: 'Ten racing tips',
    excerpt: 'Drive faster.',
    featuredImageUrl: 'https://assets.test/tips.webp',
    featuredImageAltText: '',
    author: { slug: 'ana', name: 'Ana', bio: '', avatarUrl: null },
    category: { slug: 'guides', name: 'Guides' },
    readingTimeMinutes: 4,
    publishedAt: '2026-12-01T10:00:00.000Z',
    contentHtml: '<p>Drive faster.</p>',
    tableOfContents: [],
    tags: [],
    relatedPosts: [],
    isIndexable: true,
    updatedAt: '2026-12-05T10:00:00.000Z',
    seo: seoWithout(),
  };
  const PAGE = `${ORIGIN}/blog/tips`;

  it('has the headline, image, author, dates and the site as publisher', () => {
    expect(blogPostingJsonLd(post, PAGE, ORIGIN)).toEqual({
      '@type': 'BlogPosting',
      headline: 'Ten racing tips',
      description: 'Drive faster.',
      url: PAGE,
      mainEntityOfPage: PAGE,
      image: ['https://assets.test/tips.webp'],
      author: { '@type': 'Person', name: 'Ana' },
      articleSection: 'Guides',
      datePublished: '2026-12-01T10:00:00.000Z',
      dateModified: '2026-12-05T10:00:00.000Z',
      publisher: { '@id': `${ORIGIN}/#organization` },
    });
  });

  it('is left out when an admin turned the type off', () => {
    expect(blogPostingJsonLd({ ...post, seo: seoWithout('BlogPosting') }, PAGE, ORIGIN)).toBeNull();
  });
});

describe('faqPageJsonLd', () => {
  const groups = [
    {
      title: 'Playing',
      faqs: [{ question: 'Is it free?', answerHtml: '<p>Yes, <em>always</em>.</p>' }],
    },
    {
      title: 'Saving',
      faqs: [
        {
          question: 'Is progress saved?',
          answerHtml: '<p>In <a href="/account" class="x">your account</a>.</p><img src="x.png">',
        },
      ],
    },
  ];

  it('holds exactly the shown questions, in order, with the markup search engines read', () => {
    expect(faqPageJsonLd(groups, null)).toEqual({
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Is it free?',
          acceptedAnswer: { '@type': 'Answer', text: '<p>Yes, <em>always</em>.</p>' },
        },
        {
          '@type': 'Question',
          name: 'Is progress saved?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: '<p>In <a href="/account">your account</a>.</p>',
          },
        },
      ],
    });
  });

  it('is left out with no question, or when an admin turned the type off', () => {
    expect(faqPageJsonLd([], null)).toBeNull();
    expect(faqPageJsonLd(groups, seoWithout('FAQPage'))).toBeNull();
  });
});
