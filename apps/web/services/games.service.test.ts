// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CACHE_LIFETIME_SECONDS } from '@/lib/cache-tags';

import { ApiServerError } from './api-errors';
import { getGame, listGames, listRelatedGames } from './games.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

const GAME = {
  id: '0190f0f0-0000-7000-8000-0000000000aa',
  slug: 'car-racing',
  seo: null,
  faqs: [],
  isAdsEnabled: true,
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
  it('reads the game on the server, cached under its tag, `seo` and `settings` for a day', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json({ data: GAME })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await getGame('car-racing')).toEqual(GAME);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.internal:4000/v1/games/car-racing',
      expect.objectContaining({
        cache: 'force-cache',
        // `settings`: the rating minimum (the `player` group) decides whether the page shows a rating.
        next: {
          tags: ['game:car-racing', 'seo', 'settings'],
          revalidate: CACHE_LIFETIME_SECONDS.item,
        },
      }),
    );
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

const META = { page: 1, pageSize: 24, total: 0, totalPages: 0 };

type FetchCall = [url: string, init: { next?: { tags: string[]; revalidate: number } }];

function answer(body: unknown) {
  const fetchMock = vi.fn<(...args: FetchCall) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body)),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function lastCall(fetchMock: ReturnType<typeof answer>): {
  url: string;
  tags: string[];
  revalidate: number;
} {
  const [url, init] = fetchMock.mock.calls.at(-1) ?? ['', {}];
  return { url, tags: init.next?.tags ?? [], revalidate: init.next?.revalidate ?? 0 };
}

describe('listGames', () => {
  it('asks for one page in an order, cached under games for an hour', async () => {
    const fetchMock = answer({ data: [], meta: META });
    await listGames({ page: 2, sort: 'new' });
    expect(lastCall(fetchMock)).toEqual({
      url: 'http://api.internal:4000/v1/games?page=2&sort=new',
      tags: ['games'],
      revalidate: CACHE_LIFETIME_SECONDS.list,
    });
  });

  it('adds the tag of the category or tag it filters by', async () => {
    const fetchMock = answer({ data: [], meta: META });
    await listGames({ category: 'racing' });
    expect(lastCall(fetchMock)).toMatchObject({
      url: 'http://api.internal:4000/v1/games?category=racing',
      tags: ['games', 'category:racing'],
    });
    await listGames({ tag: 'cars', sort: 'rated' });
    expect(lastCall(fetchMock)).toMatchObject({
      url: 'http://api.internal:4000/v1/games?sort=rated&tag=cars',
      tags: ['games', 'tag:cars'],
    });
  });
});

describe('listRelatedGames', () => {
  it('reads the related games under the game and games tags', async () => {
    const fetchMock = answer({ data: [] });
    expect(await listRelatedGames('car-racing', 8)).toEqual([]);
    expect(lastCall(fetchMock)).toMatchObject({
      url: 'http://api.internal:4000/v1/games/car-racing/related?limit=8',
      tags: ['game:car-racing', 'games'],
    });
  });

  it('gives an empty list for a game that is not public, or a value that is not a slug', async () => {
    answer({ error: { code: 'NOT_FOUND', message: 'No.', requestId: 'r' } });
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          Response.json(
            { error: { code: 'NOT_FOUND', message: 'No.', requestId: 'r' } },
            { status: 404 },
          ),
        ),
      ),
    );
    expect(await listRelatedGames('gone')).toEqual([]);
    expect(await listRelatedGames('Not A Slug')).toEqual([]);
  });
});
