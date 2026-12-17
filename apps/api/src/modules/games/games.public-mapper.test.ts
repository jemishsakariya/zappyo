import {
  DEFAULT_RUNTIME_CONFIG,
  PublicGameSchema,
  PublicGameSummarySchema,
  RuntimeConfigSchema,
  type RuntimeConfig,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  badgeOf,
  shareImageUrlOf,
  NEW_BADGE_DAYS,
  toGamePlay,
  toPublicGame,
  toPublicGameSummary,
} from './games.public-mapper.js';
import type { PublicGameRow, PublicGameSummaryRow } from './games.public-repository.js';

const BUILD_ID = '0190f0f0-0000-7000-8000-000000000001';
const DEFAULTS = RuntimeConfigSchema.parse({ ...DEFAULT_RUNTIME_CONFIG, updatedAt: null });
const publicUrls = { media: (key: string) => `https://assets.example.com/${key}` };
const PUBLISHED_AT = new Date('2026-12-01T10:00:00.000Z');
/** Twenty days after publication: past the NEW badge. */
const NOW = new Date('2026-12-21T10:00:00.000Z');
const RACING = {
  slug: 'racing',
  name: 'Racing',
  colorHue: 25,
  isVisible: true,
  deletedAt: null,
};

function variants(name: string) {
  return [
    { format: 'webp', width: 512, height: 512, sizeBytes: 100, key: `media/${name}-512.webp` },
    { format: 'webp', width: 256, height: 256, sizeBytes: 50, key: `media/${name}-256.webp` },
    { format: 'avif', width: 1024, height: 1024, sizeBytes: 900, key: `media/${name}-1024.avif` },
  ];
}

function row(change: Partial<PublicGameRow> = {}): PublicGameRow {
  return {
    id: '018f0000-0000-7000-8000-0000000000aa',
    isIndexable: true,
    slug: 'car-racing',
    title: 'Car Racing',
    shortDescription: 'Race cars.',
    gameKey: 'g7k2m9xq4',
    integrationMethod: 'ZIP_UPLOAD',
    gameType: 'PHASER',
    externalUrl: null,
    supportedDevices: ['DESKTOP', 'PHONE', 'WATCH'],
    longDescriptionHtml: '<p>Race.</p>',
    howToPlayHtml: '<p>Steer.</p>',
    featuresHtml: '',
    tipsHtml: '',
    additionalContentHtml: '',
    controls: [{ key: 'Arrow keys', action: 'Steer' }, { bad: true }],
    developerName: 'Zappyo Studio',
    developerWebsite: 'https://studio.example.com/',
    publisher: '',
    language: 'en',
    ageClassification: 'ALL_AGES',
    isAdsEnabled: false,
    releasedAt: new Date('2026-11-20T00:00:00.000Z'),
    publishedAt: PUBLISHED_AT,
    contentUpdatedAt: null,
    playsCount: 1234n,
    likesCount: 30n,
    dislikesCount: 10n,
    hasHotBadge: false,
    hasTopBadge: false,
    primaryCategory: RACING,
    categories: [
      { category: { ...RACING, slug: 'arcade', name: 'Arcade', colorHue: null } },
      { category: RACING },
      { category: { ...RACING, slug: 'hidden', name: 'Hidden', isVisible: false } },
    ],
    tags: [{ tag: { slug: '3d', name: '3D' } }],
    activeBuild: {
      id: BUILD_ID,
      entryPoint: 'game/index.html',
      status: 'READY',
      filesDeletedAt: null,
    },
    runtimeConfig: {
      aspectRatio: '4:3',
      orientation: 'LANDSCAPE',
      isFullscreenAllowed: false,
      isDesktopOnly: false,
      loadingTimeoutSeconds: 90,
      iframePermissions: ['CAMERA', 'GEOLOCATION'],
      sandboxFlags: ['allow-forms', 'allow-top-navigation'],
      isCrossOriginIsolated: true,
      runtimeParameters: { level: '3' },
      sdkCapabilities: ['LIFECYCLE', 'PROGRESS', 'SPY'],
      minMemoryMb: 256,
    },
    media: [
      { role: 'ICON', mediaAsset: { variants: variants('icon'), altText: '' } },
      { role: 'THUMBNAIL', mediaAsset: { variants: variants('thumbnail'), altText: '' } },
      { role: 'SCREENSHOT', mediaAsset: { variants: variants('shot'), altText: 'The track' } },
      { role: 'SCREENSHOT', mediaAsset: { variants: [], altText: 'Not processed yet' } },
    ],
    ...change,
  };
}

function summaryRow(change: Partial<PublicGameSummaryRow> = {}): PublicGameSummaryRow {
  return {
    slug: 'car-racing',
    title: 'Car Racing',
    shortDescription: 'Race cars.',
    supportedDevices: ['DESKTOP', 'PHONE', 'WATCH'],
    playsCount: 0n,
    likesCount: 0n,
    dislikesCount: 0n,
    publishedAt: PUBLISHED_AT,
    hasHotBadge: false,
    hasTopBadge: false,
    primaryCategory: RACING,
    runtimeConfig: null,
    media: [{ role: 'THUMBNAIL', mediaAsset: { variants: variants('thumbnail') } }],
    ...change,
  };
}

/** Every key anywhere in a value. */
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(keysOf);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)]);
  }
  return [];
}

/** Internal fields that must never be public (P3-BE-02 keeps this list). */
const INTERNAL_FIELDS = [
  'id',
  'gameId',
  'storagePrefix',
  'storageKey',
  'key',
  'variants',
  'scanResult',
  'scanStatus',
  'uploadedByAdminId',
  'createdByAdminId',
  'reviewNotes',
  'notes',
  'status',
  'isDisabled',
  'disabledReason',
  'deletedAt',
  'filesDeletedAt',
  'isVisible',
  'networkAllowlist',
  'extraHeaders',
  'externalCheckStatus',
  'externalCheckReason',
  'likesCount',
  'dislikesCount',
  'favoritesCount',
  'trendingScore',
  'popularityScore',
  'hasHotBadge',
  'hasTopBadge',
  'sortOrder',
  'searchKeywords',
  'searchVector',
  'licenseInfo',
  'isLicenseConfirmed',
  'scheduledPublishAt',
];

describe('the public game mapper', () => {
  it('gives a hosted game with its images, category and everything the player needs', () => {
    const game = toPublicGame(row(), publicUrls, NOW, 10, DEFAULTS);
    expect(game).toEqual({
      id: row().id,
      slug: 'car-racing',
      title: 'Car Racing',
      shortDescription: 'Race cars.',
      iconUrl: 'https://assets.example.com/media/icon-512.webp',
      artworkUrl: 'https://assets.example.com/media/thumbnail-512.webp',
      primaryCategory: { slug: 'racing', name: 'Racing', colorHue: 25 },
      categories: [
        { slug: 'racing', name: 'Racing', colorHue: 25 },
        { slug: 'arcade', name: 'Arcade', colorHue: null },
      ],
      tags: [{ slug: '3d', name: '3D' }],
      longDescriptionHtml: '<p>Race.</p>',
      howToPlayHtml: '<p>Steer.</p>',
      featuresHtml: '',
      tipsHtml: '',
      additionalContentHtml: '',
      controls: [],
      screenshots: [
        {
          url: 'https://assets.example.com/media/shot-512.webp',
          width: 512,
          height: 512,
          altText: 'The track',
        },
      ],
      developerName: 'Zappyo Studio',
      developerWebsite: 'https://studio.example.com/',
      publisher: '',
      language: 'en',
      ageClassification: 'ALL_AGES',
      releasedAt: '2026-11-20',
      publishedAt: '2026-12-01T10:00:00.000Z',
      contentUpdatedAt: null,
      badge: null,
      playsCount: 1234,
      rating: { likes: 30, dislikes: 10, likePercent: 75 },
      play: {
        gameKey: 'g7k2m9xq4',
        engine: 'PHASER',
        aspectRatio: '4:3',
        orientation: 'LANDSCAPE',
        supportedDevices: ['DESKTOP', 'PHONE'],
        isFullscreenAllowed: false,
        requiresKeyboard: false,
        requiresWebGL: false,
        permissions: ['CAMERA'],
        sandboxFlags: ['allow-forms'],
        isCrossOriginIsolated: true,
        capabilities: ['LIFECYCLE', 'PROGRESS'],
        loadingTimeoutSeconds: 90,
        minMemoryMb: 256,
        integrationMethod: 'ZIP_UPLOAD',
        buildId: BUILD_ID,
        entryPoint: 'game/index.html',
        runtimeParameters: { level: '3' },
      },
      seo: null,
      faqs: [],
      isAdsEnabled: false,
    });
    expect(PublicGameSchema.parse(game)).toEqual(game);
  });

  it('never gives an internal field', () => {
    // The game's own id is public since Phase 7 (the analytics events name it, decision 0030); no other.
    const { id: ownId, ...page } = toPublicGame(row(), publicUrls, NOW, 10, DEFAULTS) ?? {};
    expect(ownId).toBe(row().id);
    const keys = new Set([
      ...keysOf(page),
      ...keysOf(toPublicGameSummary(summaryRow(), publicUrls, NOW, 10)),
    ]);
    expect(INTERNAL_FIELDS.filter((field) => keys.has(field))).toEqual([]);
  });

  it('gives the controls when every line is valid, and none otherwise', () => {
    const controls = [{ key: 'Space', action: 'Jump' }];
    expect(toPublicGame(row({ controls }), publicUrls, NOW, 10, DEFAULTS)?.controls).toEqual(
      controls,
    );
  });

  it('gives an external game its address and no build', () => {
    const play = toGamePlay(
      row({
        integrationMethod: 'EXTERNAL_URL',
        gameType: null,
        externalUrl: 'https://games.example.com/play',
        activeBuild: null,
      }),
      DEFAULTS,
    );
    expect(play).toMatchObject({
      integrationMethod: 'EXTERNAL_URL',
      engine: 'EXTERNAL_IFRAME',
      externalUrl: 'https://games.example.com/play',
    });
    expect(play).not.toHaveProperty('buildId');
  });

  it('makes a desktop-only game need a keyboard and run only on a desktop', () => {
    const base = row();
    const runtimeConfig = base.runtimeConfig === null ? null : { ...base.runtimeConfig };
    if (runtimeConfig !== null) {
      runtimeConfig.isDesktopOnly = true;
    }
    expect(toGamePlay({ ...base, runtimeConfig }, DEFAULTS)).toMatchObject({
      requiresKeyboard: true,
      supportedDevices: ['DESKTOP'],
    });
  });

  it.each([
    ['UNITY_WEBGL', true],
    ['GODOT', true],
    ['PLAYCANVAS', true],
    ['THREEJS', true],
    ['HTML5', false],
    ['PHASER', false],
    ['CONSTRUCT', false],
    ['CUSTOM', false],
  ] as const)('%s needs WebGL: %s', (gameType, needsWebGL) => {
    expect(toGamePlay(row({ gameType }), DEFAULTS)?.requiresWebGL).toBe(needsWebGL);
  });

  it('plays a game whose type was never detected as its method usually is', () => {
    expect(toGamePlay(row({ gameType: null }), DEFAULTS)?.engine).toBe('HTML5');
  });

  it('uses the default configuration for a game that never saved one', () => {
    expect(toGamePlay(row({ runtimeConfig: null }), DEFAULTS)).toMatchObject({
      aspectRatio: '16:9',
      orientation: 'ANY',
      loadingTimeoutSeconds: 60,
      capabilities: [],
      runtimeParameters: {},
    });
  });

  it('uses the site’s player defaults for a game that never saved a configuration (P7-BE-10)', () => {
    const defaults: RuntimeConfig = { ...DEFAULTS, aspectRatio: '4:3', loadingTimeoutSeconds: 90 };
    expect(toGamePlay(row({ runtimeConfig: null }), defaults)).toMatchObject({
      aspectRatio: '4:3',
      loadingTimeoutSeconds: 90,
    });
  });

  it('gives no runtime parameters when the stored value is not valid', () => {
    const base = row();
    const runtimeConfig =
      base.runtimeConfig === null ? null : { ...base.runtimeConfig, runtimeParameters: ['x'] };
    expect(toGamePlay({ ...base, runtimeConfig }, DEFAULTS)).toMatchObject({
      runtimeParameters: {},
    });
  });

  it.each([
    ['no active build', { activeBuild: null }],
    [
      'a build that is not ready',
      {
        activeBuild: {
          id: BUILD_ID,
          entryPoint: 'index.html',
          status: 'FAILED',
          filesDeletedAt: null,
        },
      },
    ],
    [
      'a build whose files were deleted',
      {
        activeBuild: {
          id: BUILD_ID,
          entryPoint: 'index.html',
          status: 'READY',
          filesDeletedAt: new Date(),
        },
      },
    ],
    [
      'a build without an entry point',
      { activeBuild: { id: BUILD_ID, entryPoint: null, status: 'READY', filesDeletedAt: null } },
    ],
    [
      'an external game without an address',
      { integrationMethod: 'EXTERNAL_URL', externalUrl: null },
    ],
  ] as const)('has nothing to play with %s', (_name, change) => {
    expect(toPublicGame(row(change), publicUrls, NOW, 10, DEFAULTS)).toBeNull();
  });

  it('leaves out a hidden or deleted category and missing images', () => {
    const game = toPublicGame(
      row({ primaryCategory: { ...RACING, isVisible: false }, categories: [], media: [] }),
      publicUrls,
      NOW,
      10,
      DEFAULTS,
    );
    expect(game).toMatchObject({
      primaryCategory: null,
      categories: [],
      iconUrl: null,
      artworkUrl: null,
      screenshots: [],
    });
    const deleted = toPublicGame(
      row({ primaryCategory: { ...RACING, deletedAt: new Date() } }),
      publicUrls,
      NOW,
      10,
      DEFAULTS,
    );
    expect(deleted?.primaryCategory).toBeNull();
    expect(
      toPublicGame(row({ primaryCategory: null }), publicUrls, NOW, 10, DEFAULTS)?.primaryCategory,
    ).toBeNull();
  });
});

describe('the public game summary mapper', () => {
  it('gives what a tile shows', () => {
    const summary = toPublicGameSummary(summaryRow(), publicUrls, NOW, 10);
    expect(summary).toEqual({
      slug: 'car-racing',
      title: 'Car Racing',
      shortDescription: 'Race cars.',
      iconUrl: null,
      thumbnailUrl: 'https://assets.example.com/media/thumbnail-512.webp',
      primaryCategory: { slug: 'racing', name: 'Racing', colorHue: 25 },
      badge: null,
      playsCount: 0,
      rating: null,
      supportedDevices: ['DESKTOP', 'PHONE'],
      publishedAt: '2026-12-01T10:00:00.000Z',
    });
    expect(PublicGameSummarySchema.parse(summary)).toEqual(summary);
  });

  it('runs a desktop-only game on a desktop alone', () => {
    const summary = toPublicGameSummary(
      summaryRow({ runtimeConfig: { isDesktopOnly: true } }),
      publicUrls,
      NOW,
      10,
    );
    expect(summary?.supportedDevices).toEqual(['DESKTOP']);
  });

  it('shows the rating only from the minimum number of votes (decision BE-0022)', () => {
    const votes = { likesCount: 7n, dislikesCount: 2n };
    expect(toPublicGameSummary(summaryRow(votes), publicUrls, NOW, 10)?.rating).toBeNull();
    expect(toPublicGameSummary(summaryRow(votes), publicUrls, NOW, 9)?.rating).toEqual({
      likes: 7,
      dislikes: 2,
      likePercent: 78,
    });
    expect(toPublicGameSummary(summaryRow(), publicUrls, NOW, 0)?.rating).toBeNull();
  });
});

describe('the badge rule', () => {
  const day = 86_400_000;
  const game = { publishedAt: PUBLISHED_AT, hasHotBadge: false, hasTopBadge: false };
  const afterNew = new Date(PUBLISHED_AT.getTime() + NEW_BADGE_DAYS * day + 1);

  it(`gives NEW for ${NEW_BADGE_DAYS} days after publication, then nothing`, () => {
    expect(badgeOf(game, PUBLISHED_AT)).toBe('NEW');
    expect(badgeOf(game, new Date(PUBLISHED_AT.getTime() + NEW_BADGE_DAYS * day))).toBe('NEW');
    expect(badgeOf(game, afterNew)).toBeNull();
  });

  it('puts HOT before NEW, and NEW before TOP: one badge per card', () => {
    const both = { ...game, hasHotBadge: true, hasTopBadge: true };
    expect(badgeOf(both, PUBLISHED_AT)).toBe('HOT');
    expect(badgeOf(both, afterNew)).toBe('HOT');
    expect(badgeOf({ ...game, hasTopBadge: true }, PUBLISHED_AT)).toBe('NEW');
    expect(badgeOf({ ...game, hasTopBadge: true }, afterNew)).toBe('TOP');
    expect(badgeOf({ ...game, hasHotBadge: true }, afterNew)).toBe('HOT');
  });

  it('puts the badge on the page and the tile alike', () => {
    const soon = new Date(PUBLISHED_AT.getTime() + day);
    expect(toPublicGame(row(), publicUrls, soon, 10, DEFAULTS)?.badge).toBe('NEW');
    expect(toPublicGameSummary(summaryRow(), publicUrls, soon, 10)?.badge).toBe('NEW');
    expect(toPublicGame(row({ hasTopBadge: true }), publicUrls, NOW, 10, DEFAULTS)?.badge).toBe(
      'TOP',
    );
    expect(
      toPublicGameSummary(summaryRow({ hasHotBadge: true }), publicUrls, soon, 10)?.badge,
    ).toBe('HOT');
  });
});

describe('shareImageUrlOf', () => {
  const image = (role: 'THUMBNAIL' | 'FEATURED' | 'SOCIAL', name: string) => ({
    role,
    mediaAsset: { variants: variants(name), altText: '' },
  });

  it('shares the social image, else the featured image, else the thumbnail', () => {
    const all = [image('THUMBNAIL', 'thumb'), image('FEATURED', 'feat'), image('SOCIAL', 'social')];
    expect(shareImageUrlOf({ media: all }, publicUrls)).toBe(
      'https://assets.example.com/media/social-512.webp',
    );
    expect(shareImageUrlOf({ media: all.slice(0, 2) }, publicUrls)).toBe(
      'https://assets.example.com/media/feat-512.webp',
    );
    expect(shareImageUrlOf({ media: all.slice(0, 1) }, publicUrls)).toBe(
      'https://assets.example.com/media/thumb-512.webp',
    );
    expect(shareImageUrlOf({ media: [] }, publicUrls)).toBeNull();
  });
});
