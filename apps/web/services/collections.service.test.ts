// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getCollectionPage } from './collections.service';

vi.mock('@/lib/config', () => ({
  getConfig: () => ({ apiInternalUrl: 'http://api.internal:4000' }),
}));
vi.mock('#api-base-url', () => import('./api-base-url.server'));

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getCollectionPage', () => {
  it('reads the collection and one page of its games', async () => {
    const page = {
      data: {
        slug: 'best-of-2026',
        title: 'Best of 2026',
        coverUrl: null,
        coverAltText: '',
        isIndexable: true,
        gamesCount: 0,
        publishedAt: '2026-12-01T00:00:00.000Z',
        descriptionHtml: '',
        games: [],
        seo: null,
      },
      meta: META,
    };
    const fetchMock = answer(page);
    expect(await getCollectionPage('best-of-2026', 2)).toEqual(page);
    expect(lastCall(fetchMock)).toMatchObject({
      url: 'http://api.internal:4000/v1/collections/best-of-2026?page=2',
      tags: ['collection:best-of-2026', 'games', 'seo'],
    });
  });
});
