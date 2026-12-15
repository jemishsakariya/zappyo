import { describe, expect, it, vi } from 'vitest';

import type { PublicGame } from '@zappyo/validation';

import { getGame } from '@/services/games.service';

import { generateMetadata } from './page';

vi.mock('@/services/games.service', () => ({ getGame: vi.fn() }));
vi.mock('@/lib/config', () => ({ getConfig: () => ({ allowIndexing: true }) }));

const GAME: PublicGame = {
  slug: 'car-racing',
  title: 'Car Racing',
  shortDescription: 'Race cars.',
  iconUrl: null,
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
  play: {
    gameKey: 'g7k2m9xq4',
    engine: 'HTML5',
    aspectRatio: '16:9',
    orientation: 'ANY',
    supportedDevices: ['DESKTOP'],
    isFullscreenAllowed: true,
    requiresKeyboard: false,
    requiresWebGL: false,
    permissions: [],
    sandboxFlags: [],
    isCrossOriginIsolated: false,
    capabilities: [],
    loadingTimeoutSeconds: 60,
    minMemoryMb: null,
    integrationMethod: 'ZIP_UPLOAD',
    buildId: '0190f0f0-0000-7000-8000-000000000001',
    entryPoint: 'index.html',
    runtimeParameters: {},
  },
};

const params = Promise.resolve({ slug: 'car-racing' });

describe('the game page metadata', () => {
  it('names the game and stays out of search results until the full page (even where indexing is on)', async () => {
    vi.mocked(getGame).mockResolvedValue(GAME);
    expect(await generateMetadata({ params })).toEqual({
      title: 'Car Racing',
      description: 'Race cars.',
      robots: { index: false, follow: true },
    });
  });

  it('adds nothing for a game the public may not see (the page answers 404)', async () => {
    vi.mocked(getGame).mockResolvedValue(null);
    expect(await generateMetadata({ params })).toEqual({});
  });
});
