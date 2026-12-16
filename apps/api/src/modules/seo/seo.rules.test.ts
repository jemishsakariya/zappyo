import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  buildPublicSeo,
  cutDescription,
  isCategoryIndexable,
  isTagIndexable,
  plainTextOf,
  seoWarnings,
  type SeoOverrides,
  type SeoSite,
  type SeoSubject,
} from './seo.rules.js';

const SITE: SeoSite = {
  siteName: 'Zappyo',
  tagline: 'Free online games you can play in your browser.',
  settings: SETTINGS_DEFAULTS.seo,
  defaultSocialImageUrl: 'https://assets.example.com/default.webp',
};

const GAME: SeoSubject = {
  template: 'game',
  title: 'Car Racing',
  description: 'Race cars around twisting tracks against the clock and beat your best lap time.',
  path: '/games/car-racing',
  isIndexable: true,
  imageUrl: 'https://assets.example.com/social.webp',
};

const NO_OVERRIDES: SeoOverrides = {
  metaTitle: null,
  metaDescription: null,
  canonicalPath: null,
  ogTitle: null,
  ogDescription: null,
  ogImageUrl: null,
  disabledStructuredData: [],
};

describe('buildPublicSeo', () => {
  it('fills the page type template and uses the page’s own text and image', () => {
    expect(buildPublicSeo(GAME, null, SITE)).toEqual({
      title: 'Car Racing | Zappyo',
      description: GAME.description,
      canonicalPath: '/games/car-racing',
      isIndexable: true,
      ogTitle: 'Car Racing | Zappyo',
      ogDescription: GAME.description,
      ogImageUrl: 'https://assets.example.com/social.webp',
      disabledStructuredData: [],
    });
  });

  it('puts every override over the defaults', () => {
    const seo = buildPublicSeo(
      GAME,
      {
        metaTitle: 'Race now',
        metaDescription: 'Our fastest racing game.',
        canonicalPath: '/games/racing',
        ogTitle: 'Share title',
        ogDescription: 'Share text',
        ogImageUrl: 'https://assets.example.com/og.webp',
        disabledStructuredData: ['AggregateRating'],
      },
      SITE,
    );
    expect(seo).toEqual({
      title: 'Race now',
      description: 'Our fastest racing game.',
      canonicalPath: '/games/racing',
      isIndexable: true,
      ogTitle: 'Share title',
      ogDescription: 'Share text',
      ogImageUrl: 'https://assets.example.com/og.webp',
      disabledStructuredData: ['AggregateRating'],
    });
  });

  it('treats blank overrides as no override', () => {
    const seo = buildPublicSeo(
      GAME,
      { ...NO_OVERRIDES, metaTitle: '   ', canonicalPath: '' },
      SITE,
    );
    expect(seo.title).toBe('Car Racing | Zappyo');
    expect(seo.canonicalPath).toBe('/games/car-racing');
  });

  it('falls back to the default description, then the tagline, and to the default image', () => {
    const bare = { ...GAME, description: '', imageUrl: null };
    expect(buildPublicSeo(bare, null, SITE)).toMatchObject({
      description: SITE.tagline,
      ogImageUrl: SITE.defaultSocialImageUrl,
    });
    const withDefault = {
      ...SITE,
      settings: { ...SITE.settings, defaultDescription: 'Hundreds of free games.' },
    };
    expect(buildPublicSeo(bare, null, withDefault).description).toBe('Hundreds of free games.');
  });

  it('fills the site name and tagline in the home template', () => {
    const home: SeoSubject = { ...GAME, template: 'home', title: 'Home', path: '/' };
    expect(buildPublicSeo(home, null, SITE).title).toBe(
      'Zappyo: Free online games you can play in your browser.',
    );
  });

  it('uses the admin’s own templates', () => {
    const site = {
      ...SITE,
      settings: {
        ...SITE.settings,
        titleTemplates: {
          ...SITE.settings.titleTemplates,
          game: 'Play {title} free on {siteName}',
        },
      },
    };
    expect(buildPublicSeo(GAME, null, site).title).toBe('Play Car Racing free on Zappyo');
  });

  it('cuts a long description and passes the index flag through', () => {
    const long = { ...GAME, description: 'word '.repeat(60), isIndexable: false };
    const seo = buildPublicSeo(long, null, SITE);
    expect(seo.description.length).toBeLessThanOrEqual(155);
    expect(seo.description.endsWith('…')).toBe(true);
    expect(seo.isIndexable).toBe(false);
  });
});

describe('cutDescription and plainTextOf', () => {
  it('keeps short text and cuts at a word', () => {
    expect(cutDescription('  Short   text ')).toBe('Short text');
    expect(cutDescription('alpha beta gamma delta', 15)).toBe('alpha beta…');
  });

  it('reads the visible text of HTML', () => {
    expect(plainTextOf('<p>Fast &amp; fun</p><p>Two&nbsp;players</p>')).toBe(
      'Fast & fun Two players',
    );
  });
});

describe('seoWarnings', () => {
  it('warns about a long title and a short description, without blocking', () => {
    const subject = { ...GAME, title: 'A'.repeat(60), description: 'Too short.' };
    expect(seoWarnings(subject, null, SITE).map((warning) => warning.code)).toEqual([
      'TITLE_TOO_LONG',
      'DESCRIPTION_TOO_SHORT',
    ]);
  });

  it('warns about a description that will be cut', () => {
    const overrides = { ...NO_OVERRIDES, metaDescription: 'x'.repeat(200) };
    expect(seoWarnings(GAME, overrides, SITE).map((warning) => warning.code)).toEqual([
      'DESCRIPTION_TOO_LONG',
    ]);
  });

  it('gives no warning for good values', () => {
    expect(seoWarnings(GAME, null, SITE)).toEqual([]);
  });
});

describe('index rules for categories and tags', () => {
  const page = { isVisible: true, isIndexable: true, gamesCount: 3 };

  it('needs visible, switched on and enough games', () => {
    expect(isCategoryIndexable(page, { categoryMinGamesToIndex: 3 })).toBe(true);
    expect(isCategoryIndexable(page, { categoryMinGamesToIndex: 4 })).toBe(false);
    expect(
      isCategoryIndexable({ ...page, isIndexable: false }, { categoryMinGamesToIndex: 1 }),
    ).toBe(false);
    expect(isTagIndexable({ ...page, isVisible: false }, { tagMinGamesToIndex: 1 })).toBe(false);
    expect(isTagIndexable({ ...page, gamesCount: 0 }, { tagMinGamesToIndex: 1 })).toBe(false);
    expect(isTagIndexable(page, { tagMinGamesToIndex: 1 })).toBe(true);
  });
});
