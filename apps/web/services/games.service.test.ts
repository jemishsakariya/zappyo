// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiServerError } from './api-errors';
import { GAME_LIFETIME_SECONDS, getGame } from './games.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

const GAME = {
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

function errorResponse(status: number, code: string): Response {
  return Response.json({ error: { code, message: 'No.', requestId: 'req_1' } }, { status });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getGame', () => {
  it('reads the game on the server, cached under its tag for a minute', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ data: GAME })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await getGame('car-racing')).toEqual(GAME);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.internal:4000/v1/games/car-racing',
      expect.objectContaining({
        cache: 'force-cache',
        next: { tags: ['game:car-racing'], revalidate: GAME_LIFETIME_SECONDS },
      }),
    );
    expect(GAME_LIFETIME_SECONDS).toBe(60);
  });

  it('gives null for a game the public may not see', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(errorResponse(404, 'NOT_FOUND'))),
    );
    expect(await getGame('car-racing')).toBeNull();
  });

  it('gives null without asking the API for a value that is not a slug', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await getGame('Car Racing')).toBeNull();
    expect(await getGame('../admin')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lets other errors reach the error page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(errorResponse(500, 'INTERNAL_ERROR'))),
    );
    await expect(getGame('car-racing')).rejects.toBeInstanceOf(ApiServerError);
  });
});
