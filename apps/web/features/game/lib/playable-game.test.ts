import { describe, expect, it } from 'vitest';

import type { PublicGame } from '@zappyo/validation';

import { toPlayableGame } from './playable-game';

const COMMON = {
  gameKey: 'g7k2m9xq4',
  engine: 'PHASER',
  aspectRatio: '4:3',
  orientation: 'LANDSCAPE',
  supportedDevices: ['DESKTOP'],
  isFullscreenAllowed: true,
  requiresKeyboard: true,
  requiresWebGL: false,
  permissions: ['CAMERA'],
  sandboxFlags: ['allow-forms'],
  isCrossOriginIsolated: false,
  capabilities: ['LIFECYCLE'],
  loadingTimeoutSeconds: 90,
  minMemoryMb: null,
} as const;

function publicGame(play: PublicGame['play']): PublicGame {
  return {
    id: '0190f0f0-0000-7000-8000-0000000000aa',
    slug: 'car-racing',
    title: 'Car Racing',
    shortDescription: 'Race cars.',
    iconUrl: 'https://assets.example.com/icon.webp',
    artworkUrl: null,
    primaryCategory: null,
    categories: [],
    tags: [],
    longDescriptionHtml: '',
    howToPlayHtml: '',
    featuresHtml: '',
    tipsHtml: '',
    additionalContentHtml: '',
    controls: [],
    screenshots: [],
    developerName: '',
    developerWebsite: null,
    publisher: '',
    language: 'en',
    ageClassification: 'ALL_AGES',
    releasedAt: null,
    publishedAt: '2026-12-01T10:00:00.000Z',
    contentUpdatedAt: null,
    badge: null,
    playsCount: 0,
    rating: null,
    play,
    seo: null,
    faqs: [],
    isAdsEnabled: true,
  };
}

describe('toPlayableGame', () => {
  it('gives a hosted game its build, with the title and images', () => {
    const play = {
      ...COMMON,
      supportedDevices: [...COMMON.supportedDevices],
      permissions: [...COMMON.permissions],
      sandboxFlags: [...COMMON.sandboxFlags],
      capabilities: [...COMMON.capabilities],
      integrationMethod: 'ZIP_UPLOAD',
      buildId: '0190f0f0-0000-7000-8000-000000000001',
      entryPoint: 'index.html',
      runtimeParameters: { level: '1' },
    } as const satisfies PublicGame['play'];
    expect(toPlayableGame(publicGame(play))).toEqual({
      ...play,
      title: 'Car Racing',
      iconUrl: 'https://assets.example.com/icon.webp',
      artworkUrl: null,
    });
  });

  it('gives an external game its address', () => {
    const play = {
      ...COMMON,
      supportedDevices: [],
      permissions: [],
      sandboxFlags: [],
      capabilities: [],
      engine: 'EXTERNAL_IFRAME',
      integrationMethod: 'EXTERNAL_URL',
      externalUrl: 'https://games.example.com/play',
    } as const satisfies PublicGame['play'];
    const game = toPlayableGame(publicGame(play));
    expect(game).toMatchObject({
      externalUrl: 'https://games.example.com/play',
      title: 'Car Racing',
    });
    expect(game).not.toHaveProperty('buildId');
  });
});
