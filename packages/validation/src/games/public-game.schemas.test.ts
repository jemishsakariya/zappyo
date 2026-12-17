import { describe, expect, it } from 'vitest';

import {
  GamePlaySchema,
  ListPublicGamesQuerySchema,
  PublicGameParamsSchema,
  PublicGameSchema,
  PublicGameSummarySchema,
  RelatedGamesQuerySchema,
} from './public-game.schemas.js';

const COMMON = {
  gameKey: 'g7k2m9xq4',
  engine: 'HTML5',
  aspectRatio: '16:9',
  orientation: 'ANY',
  supportedDevices: ['DESKTOP', 'PHONE'],
  isFullscreenAllowed: true,
  requiresKeyboard: false,
  requiresWebGL: false,
  permissions: [],
  sandboxFlags: [],
  isCrossOriginIsolated: false,
  capabilities: ['LIFECYCLE'],
  loadingTimeoutSeconds: 60,
  minMemoryMb: null,
};

const HOSTED = {
  ...COMMON,
  integrationMethod: 'ZIP_UPLOAD',
  buildId: '0190f0f0-0000-7000-8000-000000000001',
  entryPoint: 'index.html',
  runtimeParameters: { level: '1' },
};

const EXTERNAL = {
  ...COMMON,
  engine: 'EXTERNAL_IFRAME',
  integrationMethod: 'EXTERNAL_URL',
  externalUrl: 'https://games.example.com/play',
};

const RACING = { slug: 'racing', name: 'Racing', colorHue: 25 };

describe('the public game contract', () => {
  it('accepts a hosted and an external game', () => {
    const game = {
      id: '01936f5e-8c2a-7b3c-9d4e-5f6a7b8c9d0e',
      slug: 'car-racing',
      title: 'Car Racing',
      shortDescription: 'Race cars.',
      iconUrl: 'https://assets.example.com/icon.webp',
      artworkUrl: null,
      primaryCategory: RACING,
      categories: [RACING],
      tags: [{ slug: '3d', name: '3D' }],
      longDescriptionHtml: '<p>Race.</p>',
      howToPlayHtml: '',
      featuresHtml: '',
      tipsHtml: '',
      additionalContentHtml: '',
      controls: [{ key: 'Arrow keys', action: 'Steer' }],
      screenshots: [
        { url: 'https://assets.example.com/shot.webp', width: 1280, height: 720, altText: '' },
      ],
      developerName: 'Zappyo',
      developerWebsite: null,
      publisher: '',
      language: 'en',
      ageClassification: 'ALL_AGES',
      releasedAt: '2026-12-01',
      publishedAt: '2026-12-10T10:00:00.000Z',
      contentUpdatedAt: null,
      badge: 'NEW',
      playsCount: 0,
      rating: { likes: 12, dislikes: 3, likePercent: 80 },
      play: HOSTED,
      seo: {
        title: 'Car Racing | Zappyo',
        description: 'Race cars.',
        canonicalPath: '/games/car-racing',
        isIndexable: true,
        ogTitle: 'Car Racing | Zappyo',
        ogDescription: 'Race cars.',
        ogImageUrl: null,
        disabledStructuredData: [],
      },
      faqs: [{ title: 'Help', faqs: [{ question: 'Free?', answerHtml: '<p>Yes.</p>' }] }],
      isAdsEnabled: false,
    };
    expect(PublicGameSchema.parse(game)).toEqual(game);
    expect(PublicGameSchema.parse({ ...game, play: EXTERNAL }).play).toEqual(EXTERNAL);
    // An answer the website cached before the SEO values existed reads as having none.
    const { seo: _seo, faqs: _faqs, ...withoutSeo } = game;
    expect(PublicGameSchema.parse(withoutSeo).seo).toBeNull();
    // …and as having no FAQs before they existed (P4-BE-10).
    expect(PublicGameSchema.parse(withoutSeo).faqs).toEqual([]);
    // …and as allowing ads before the per-game switch was public (P5-BE-09).
    const { isAdsEnabled: _isAdsEnabled, ...withoutAdsSwitch } = game;
    expect(PublicGameSchema.parse(withoutAdsSwitch).isAdsEnabled).toBe(true);
    // …and as having no id before analytics needed it (P7-FE-01): the page then sends no game events.
    const { id: _id, ...withoutId } = game;
    expect(PublicGameSchema.parse(withoutId).id).toBeNull();
  });

  it('needs the build for a hosted game and the URL for an external one', () => {
    const { buildId: _buildId, ...noBuild } = HOSTED;
    expect(GamePlaySchema.safeParse(noBuild).success).toBe(false);
    const { externalUrl: _externalUrl, ...noUrl } = EXTERNAL;
    expect(GamePlaySchema.safeParse(noUrl).success).toBe(false);
    expect(GamePlaySchema.safeParse({ ...HOSTED, integrationMethod: 'EXTERNAL_URL' }).success).toBe(
      false,
    );
  });

  it('refuses an external address that is not HTTPS and a game key that is not a host name', () => {
    expect(
      GamePlaySchema.safeParse({ ...EXTERNAL, externalUrl: 'http://games.example.com/' }).success,
    ).toBe(false);
    expect(GamePlaySchema.safeParse({ ...HOSTED, gameKey: 'Bad.Key' }).success).toBe(false);
  });

  it('leaves out fields it does not know', () => {
    const parsed = GamePlaySchema.parse({ ...HOSTED, storagePrefix: 'games/x/' });
    expect(parsed).not.toHaveProperty('storagePrefix');
  });

  it('takes a slug as its only parameter', () => {
    expect(PublicGameParamsSchema.safeParse({ slug: 'car-racing' }).success).toBe(true);
    expect(PublicGameParamsSchema.safeParse({ slug: 'Car Racing' }).success).toBe(false);
  });
});

describe('the public game lists', () => {
  it('reads the list query, with the popular order and the first page by default', () => {
    expect(ListPublicGamesQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 24,
      sort: 'popular',
    });
    expect(
      ListPublicGamesQuerySchema.parse({
        category: 'racing',
        tag: '3d',
        device: 'PHONE',
        sort: 'new',
        page: '2',
      }),
    ).toEqual({
      category: 'racing',
      tag: '3d',
      device: 'PHONE',
      sort: 'new',
      page: 2,
      pageSize: 24,
    });
  });

  it.each([
    ['an unknown order', { sort: '-publishedAt' }],
    ['an unknown device', { device: 'WATCH' }],
    ['a category that is not a slug', { category: 'Racing Games' }],
    ['a page size over the maximum', { pageSize: '101' }],
  ])('refuses %s', (_name, query) => {
    expect(ListPublicGamesQuerySchema.safeParse(query).success).toBe(false);
  });

  it('gives related games a limit of 12 by default and at most 24', () => {
    expect(RelatedGamesQuerySchema.parse({})).toEqual({ limit: 12 });
    expect(RelatedGamesQuerySchema.safeParse({ limit: '25' }).success).toBe(false);
  });

  it('accepts a tile with no images and no badge, and refuses an unknown badge', () => {
    const tile = {
      slug: 'car-racing',
      title: 'Car Racing',
      shortDescription: '',
      iconUrl: null,
      thumbnailUrl: null,
      primaryCategory: null,
      badge: null,
      playsCount: 0,
      rating: null,
      supportedDevices: ['DESKTOP'],
      publishedAt: '2026-12-10T10:00:00.000Z',
    };
    expect(PublicGameSummarySchema.parse(tile)).toEqual(tile);
    expect(PublicGameSummarySchema.safeParse({ ...tile, badge: 'HOTTEST' }).success).toBe(false);
  });
});
